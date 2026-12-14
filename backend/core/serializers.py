from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import CATEGORIES, Comment, Expense, Group, GroupMember
from .services import display_name
from .splits import SPLIT_TYPES, SplitError, compute_itemized, compute_owed_shares, to_money

User = get_user_model()


def tags_to_text(tags):
    """["Office", " goa trip "] -> ",office,goa-trip," (deduplicated, at most 10)."""
    import re

    clean = []
    for t in tags:
        t = re.sub(r"[^a-z0-9\-]+", "-", t.strip().lower()).strip("-")[:30]
        if t and t not in clean:
            clean.append(t)
    return f",{','.join(clean[:10])}," if clean else ""


def tags_from_text(text):
    return [t for t in (text or "").split(",") if t]


def money_map(d):
    """{currency: Decimal} -> {currency: "12.34"}"""
    return {k: str(v) for k, v in d.items()}


class UserSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    registered = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "name", "email", "registered", "avatar_url", "upi_id"]

    upi_id = serializers.SerializerMethodField()

    def get_upi_id(self, obj):
        from .models import Profile

        p = Profile.objects.filter(user=obj).only("upi_id").first()
        return p.upi_id if p and p.upi_id else None

    def get_avatar_url(self, obj):
        from .views_extra import avatar_url

        return avatar_url(obj)

    def get_name(self, obj):
        return display_name(obj)

    def get_registered(self, obj):
        from .services import is_registered

        return is_registered(obj)


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(min_length=8, write_only=True)

    def validate_email(self, value):
        value = value.strip().lower()
        user = User.objects.filter(username=value).first()
        from .services import is_registered

        if user and is_registered(user):
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def create(self, data):
        # Claim a placeholder created when someone added this email. The view only gets here for a
        # placeholder when the person proved they own the inbox (valid emailed invite link).
        user = User.objects.filter(username=data["email"]).first() or User(username=data["email"], email=data["email"])
        user.first_name = data["name"][:150]
        user.set_password(data["password"])
        user.save()
        return user


class PersonInputSerializer(serializers.Serializer):
    email = serializers.EmailField()
    name = serializers.CharField(max_length=150, required=False, allow_blank=True)


class GroupSerializer(serializers.ModelSerializer):
    members = UserSerializer(many=True, read_only=True)
    my_balance = serializers.SerializerMethodField()
    new_members = PersonInputSerializer(many=True, write_only=True, required=False)

    default_split = serializers.SerializerMethodField()

    class Meta:
        model = Group
        fields = ["id", "name", "group_type", "simplify_debts", "members", "my_balance", "new_members", "created_at",
                  "default_split_type", "default_split", "invite_token"]
        read_only_fields = ["default_split_type", "invite_token"]

    def get_default_split(self, obj):
        """{user_id: value} for percent/shares defaults; empty for equal."""
        if obj.default_split_type == "equal":
            return {}
        return {str(m.user_id): f"{m.default_split_value.normalize():f}" if m.default_split_value is not None else None
                for m in GroupMember.objects.filter(group=obj)}

    def get_my_balance(self, obj):
        from .services import user_net_in_group

        return money_map(user_net_in_group(obj, self.context["request"].user))


class ShareSerializer(serializers.Serializer):
    user = UserSerializer()
    paid_share = serializers.DecimalField(max_digits=12, decimal_places=2)
    owed_share = serializers.DecimalField(max_digits=12, decimal_places=2)
    split_value = serializers.DecimalField(max_digits=12, decimal_places=4, allow_null=True)


class ExpenseReadSerializer(serializers.ModelSerializer):
    shares = ShareSerializer(many=True, read_only=True)
    created_by = UserSerializer(read_only=True)
    group_name = serializers.CharField(source="group.name", default=None, read_only=True)
    my_net = serializers.SerializerMethodField()
    comment_count = serializers.IntegerField(source="comments.count", read_only=True)
    has_receipt = serializers.SerializerMethodField()
    items = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = [
            "id", "group", "group_name", "description", "cost", "currency", "date", "category", "notes",
            "is_payment", "split_type", "created_by", "created_at", "updated_at", "deleted_at",
            "shares", "my_net", "comment_count", "repeat_interval", "next_repeat_date", "has_receipt", "receipt_name",
            "items", "bill_reminder_days", "is_personal", "tags",
        ]

    def get_items(self, obj):
        if obj.split_type != "itemized":
            return []
        return [{"name": i.name, "price": str(i.price), "users": [u.pk for u in i.users.all()]} for i in obj.items.all()]

    tags = serializers.SerializerMethodField()

    def get_tags(self, obj):
        return tags_from_text(obj.tags)

    def get_has_receipt(self, obj):
        return bool(obj.receipt)

    def get_my_net(self, obj):
        uid = self.context["request"].user.pk
        for s in obj.shares.all():
            if s.user_id == uid:
                return str(s.paid_share - s.owed_share)
        return "0.00"


class SplitRowSerializer(serializers.Serializer):
    user = serializers.IntegerField()
    value = serializers.DecimalField(max_digits=12, decimal_places=4, required=False, allow_null=True)


class PayerRowSerializer(serializers.Serializer):
    user = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)


class ItemRowSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    price = serializers.DecimalField(max_digits=12, decimal_places=2)
    users = serializers.ListField(child=serializers.IntegerField(), allow_empty=True)


class ExpenseWriteSerializer(serializers.Serializer):
    """Input for creating/updating an expense. Shares are computed on the server."""

    group = serializers.PrimaryKeyRelatedField(queryset=Group.objects.all(), allow_null=True, required=False)
    description = serializers.CharField(max_length=200)
    cost = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.CharField(max_length=3, default="INR")
    date = serializers.DateField()
    # A built-in category, or (personal spends only) one of your own: "my/<id>". Checked in validate().
    category = serializers.CharField(max_length=40, default="general")
    notes = serializers.CharField(allow_blank=True, required=False, default="")
    split_type = serializers.ChoiceField(choices=SPLIT_TYPES, default="equal")
    repeat_interval = serializers.ChoiceField(choices=["never", "weekly", "monthly", "yearly"], default="never")
    bill_reminder_days = serializers.IntegerField(min_value=0, max_value=14, required=False, allow_null=True)
    is_personal = serializers.BooleanField(default=False)
    tags = serializers.ListField(child=serializers.CharField(max_length=30, allow_blank=True), required=False, default=list, max_length=10)
    splits = SplitRowSerializer(many=True, required=False, default=list)
    items = ItemRowSerializer(many=True, required=False, default=list)
    paid_by = serializers.IntegerField(required=False, allow_null=True)
    payers = PayerRowSerializer(many=True, required=False)

    def validate(self, data):
        me = self.context["request"].user
        from .categories import is_custom, owns_custom

        cat = data.get("category") or "general"
        if is_custom(cat):
            if not owns_custom(me, cat):
                raise serializers.ValidationError({"category": "That category doesn't exist."})
            if not data.get("is_personal"):
                # Everyone in a shared expense sees its category, and your own categories are private.
                raise serializers.ValidationError({"category": "Your own categories are for personal spends. Pick a standard category for shared expenses."})
        elif cat not in {c[0] for c in CATEGORIES}:
            raise serializers.ValidationError({"category": "Choose a category from the list."})
        group = data.get("group")
        cost = to_money(data["cost"])
        data["currency"] = data["currency"].upper()
        data["tags"] = tags_to_text(data.get("tags") or [])

        if data.get("is_personal"):
            # A private spend: only you, you paid it all and owe it all, so it never touches anyone's balance.
            if group:
                raise serializers.ValidationError({"group": "Personal expenses can't be in a group."})
            data["cost"] = cost
            data["split_type"] = "equal"
            data["items"] = []
            data["_owed"], data["_paid"], data["_values"] = {me.pk: cost}, {me.pk: cost}, {}
            return data

        split_values = {row["user"]: row.get("value") for row in data["splits"]}
        if len(split_values) != len(data["splits"]):
            raise serializers.ValidationError({"splits": "A person can only appear once."})

        if data.get("payers"):
            paid = {}
            for row in data["payers"]:
                if row["user"] in paid:
                    raise serializers.ValidationError({"payers": "A person can only appear once."})
                if row["amount"] > 0:
                    paid[row["user"]] = to_money(row["amount"])
            if sum(paid.values(), Decimal(0)) != cost:
                raise serializers.ValidationError({"payers": f"Paid amounts must add up to {cost}."})
        else:
            payer = data.get("paid_by") or me.pk
            paid = {payer: cost}

        try:
            if data["split_type"] == "itemized":
                if len(data["items"]) > 100:
                    raise SplitError("An expense can have at most 100 items.")
                owed = compute_itemized(cost, [(i["price"], list(dict.fromkeys(i["users"]))) for i in data["items"]])
                split_values = {}
            else:
                data["items"] = []
                owed = compute_owed_shares(data["split_type"], cost, split_values)
        except SplitError as e:
            raise serializers.ValidationError({"items" if data["split_type"] == "itemized" else "splits": str(e)})

        people = set(owed) | set(paid)
        found = set(User.objects.filter(pk__in=people).values_list("pk", flat=True))
        if people - found:
            raise serializers.ValidationError({"splits": "Unknown person in the split."})

        if group:
            if not GroupMember.objects.filter(group=group, user=me).exists():
                raise serializers.ValidationError({"group": "You are not in this group."})
            members = set(GroupMember.objects.filter(group=group).values_list("user_id", flat=True))
            if people - members:
                raise serializers.ValidationError({"splits": "Everyone in the expense must be in the group."})
        else:
            from .models import Friendship

            allowed = Friendship.friend_ids(me) | {me.pk}
            if people - allowed:
                raise serializers.ValidationError({"splits": "You can only split with your friends."})
            if len(people) < 2:
                raise serializers.ValidationError({"splits": "Add at least one other person."})

        if me.pk not in people:
            raise serializers.ValidationError({"splits": "You must be involved in the expense."})

        data["cost"] = cost
        data["_owed"], data["_paid"], data["_values"] = owed, paid, split_values
        return data


class PaymentSerializer(serializers.Serializer):
    group = serializers.PrimaryKeyRelatedField(queryset=Group.objects.all(), allow_null=True, required=False)
    from_user = serializers.IntegerField()
    to_user = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.CharField(max_length=3, default="INR")
    date = serializers.DateField()
    notes = serializers.CharField(allow_blank=True, required=False, default="")

    def validate(self, data):
        me = self.context["request"].user
        if data["from_user"] == data["to_user"]:
            raise serializers.ValidationError("Payer and receiver must be different people.")
        if me.pk not in (data["from_user"], data["to_user"]):
            raise serializers.ValidationError("You must be the payer or the receiver.")
        group = data.get("group")
        if group:
            members = set(GroupMember.objects.filter(group=group).values_list("user_id", flat=True))
            if not {data["from_user"], data["to_user"]} <= members:
                raise serializers.ValidationError("Both people must be in the group.")
        data["currency"] = data["currency"].upper()
        return data


class CommentSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = Comment
        fields = ["id", "user", "text", "created_at"]


class ActivitySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    verb = serializers.CharField()
    text = serializers.CharField()
    actor = UserSerializer(allow_null=True)
    group = serializers.IntegerField(source="group_id", allow_null=True)
    group_name = serializers.CharField(source="group.name", default=None)
    expense = serializers.IntegerField(source="expense_id", allow_null=True)
    created_at = serializers.DateTimeField()


RECEIPT_MAX_BYTES = 5 * 1024 * 1024
# File signatures, so a renamed file can't pass as an image.
RECEIPT_MAGIC = {
    "jpg": [b"\xff\xd8\xff"], "jpeg": [b"\xff\xd8\xff"], "png": [b"\x89PNG\r\n\x1a\n"],
    "webp": [b"RIFF"], "pdf": [b"%PDF-"],
}


def validate_receipt(f):
    ext = f.name.rsplit(".", 1)[-1].lower() if "." in f.name else ""
    if ext not in RECEIPT_MAGIC:
        raise serializers.ValidationError("Receipt must be a JPG, PNG, WEBP or PDF file.")
    if f.size > RECEIPT_MAX_BYTES:
        raise serializers.ValidationError("Receipt must be 5 MB or smaller.")
    head = f.read(16)
    f.seek(0)
    if not any(head.startswith(m) for m in RECEIPT_MAGIC[ext]) or (ext == "webp" and head[8:12] != b"WEBP"):
        raise serializers.ValidationError("That file doesn't look like a real image or PDF.")
    return f


class MeSerializer(UserSerializer):
    default_currency = serializers.SerializerMethodField()

    class Meta(UserSerializer.Meta):
        fields = UserSerializer.Meta.fields + ["default_currency", "email_notifications", "has_password", "google_linked"]

    email_notifications = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()
    google_linked = serializers.SerializerMethodField()

    def get_default_currency(self, obj):
        from .models import Profile

        return Profile.for_user(obj).default_currency

    def get_email_notifications(self, obj):
        from .models import Profile

        return Profile.for_user(obj).email_notifications

    def get_has_password(self, obj):
        return obj.has_usable_password()

    def get_google_linked(self, obj):
        from .models import Profile

        return bool(Profile.for_user(obj).google_sub)


class ProfileUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    default_currency = serializers.RegexField(r"^[A-Za-z]{3}$", required=False)
    # UPI IDs look like name@bank; empty clears it.
    upi_id = serializers.RegexField(r"^$|^[A-Za-z0-9.\-_]{2,40}@[A-Za-z][A-Za-z0-9]{1,30}$", required=False, allow_blank=True,
                                    error_messages={"invalid": "That doesn't look like a UPI ID. It should look like name@bank."})


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField()
    new_password = serializers.CharField(min_length=8)


class DefaultSplitSerializer(serializers.Serializer):
    split_type = serializers.ChoiceField(choices=["equal", "percent", "shares"])
    values = SplitRowSerializer(many=True, required=False, default=list)

    def validate(self, data):
        if data["split_type"] == "equal":
            return data
        vals = [Decimal(str(r.get("value") or 0)) for r in data["values"]]
        if any(v < 0 for v in vals):
            raise serializers.ValidationError("Values can't be negative.")
        if data["split_type"] == "percent" and abs(sum(vals, Decimal(0)) - 100) > Decimal("0.001"):
            raise serializers.ValidationError("Percentages must add up to 100.")
        if sum(vals, Decimal(0)) <= 0:
            raise serializers.ValidationError("Give at least one person a share.")
        return data


class BudgetSerializer(serializers.Serializer):
    category = serializers.CharField(max_length=40)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("1"))
    currency = serializers.RegexField(r"^[A-Za-z]{3}$", required=False)

    def validate_category(self, value):
        from .categories import CATEGORY_TREE, is_custom, owns_custom

        if is_custom(value):
            if not owns_custom(self.context["request"].user, value):
                raise serializers.ValidationError("That category doesn't exist.")
        elif value != "all" and value not in CATEGORY_TREE:
            raise serializers.ValidationError("Choose a main category, or 'all' for an overall budget.")
        return value
