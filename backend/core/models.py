import secrets
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from .categories import category_choices
from .splits import SPLIT_TYPES

User = settings.AUTH_USER_MODEL

CATEGORIES = category_choices()


def new_invite_token():
    return secrets.token_urlsafe(32)


def avatar_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"avatars/{uuid.uuid4().hex}.{ext}"


class Profile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    default_currency = models.CharField(max_length=3, default="INR")
    avatar = models.FileField(upload_to=avatar_path, null=True, blank=True)
    avatar_version = models.PositiveIntegerField(default=0)  # bumps on change so old image links stop working
    email_notifications = models.BooleanField(default=True)
    activity_seen_at = models.DateTimeField(null=True, blank=True)  # for the unread badge
    google_sub = models.CharField(max_length=64, blank=True, default="", db_index=True)  # linked Google account
    # UPI ID (e.g. name@okbank) so friends can pay with a UPI app. Shown only to friends and group members.
    upi_id = models.CharField(max_length=60, blank=True, default="")

    @classmethod
    def for_user(cls, user):
        return cls.objects.get_or_create(user=user)[0]


class ExchangeRate(models.Model):
    """Cached rate: 1 EUR = `rate` of `currency` (ECB reference rates are EUR-based)."""

    currency = models.CharField(max_length=3, primary_key=True)
    rate = models.DecimalField(max_digits=18, decimal_places=8)
    as_of = models.DateField()
    fetched_at = models.DateTimeField(auto_now=True)


class Group(models.Model):
    TYPES = [("trip", "Trip"), ("home", "Home"), ("couple", "Couple"), ("other", "Other")]

    name = models.CharField(max_length=100)
    group_type = models.CharField(max_length=20, choices=TYPES, default="other")
    simplify_debts = models.BooleanField(default=True)
    created_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    members = models.ManyToManyField(User, through="GroupMember", related_name="split_groups")
    created_at = models.DateTimeField(auto_now_add=True)
    # Default split for new expenses: "equal", "percent" or "shares"; per-person values live on GroupMember.
    default_split_type = models.CharField(max_length=20, default="equal")
    # Anyone with this token can join. Reset it to invalidate old links.
    invite_token = models.CharField(max_length=43, unique=True, default=new_invite_token)
    # Shared notes. whiteboard_version guards against two people overwriting each other.
    whiteboard = models.TextField(blank=True, default="")
    whiteboard_version = models.PositiveIntegerField(default=0)
    whiteboard_updated_at = models.DateTimeField(null=True, blank=True)
    whiteboard_updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    def __str__(self):
        return self.name


class GroupMember(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE)
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    joined_at = models.DateTimeField(auto_now_add=True)
    default_split_value = models.DecimalField(max_digits=9, decimal_places=4, null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["group", "user"], name="uniq_group_member")]


class Friendship(models.Model):
    """Symmetric friendship stored once, with user_a.id < user_b.id."""

    user_a = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    user_b = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user_a", "user_b"], name="uniq_friendship"),
            models.CheckConstraint(condition=Q(user_a__lt=models.F("user_b")), name="friendship_ordered"),
        ]

    @classmethod
    def ensure(cls, u1, u2):
        if u1.pk == u2.pk:
            return None
        a, b = sorted([u1, u2], key=lambda u: u.pk)
        obj, _ = cls.objects.get_or_create(user_a=a, user_b=b)
        return obj

    @classmethod
    def friend_ids(cls, user):
        rows = cls.objects.filter(Q(user_a=user) | Q(user_b=user)).values_list("user_a_id", "user_b_id")
        return {b if a == user.pk else a for a, b in rows}


REPEAT_CHOICES = [("never", "Never"), ("weekly", "Weekly"), ("monthly", "Monthly"), ("yearly", "Yearly")]


def receipt_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"receipts/{uuid.uuid4().hex}.{ext}"


class Expense(models.Model):
    group = models.ForeignKey(Group, null=True, blank=True, on_delete=models.CASCADE, related_name="expenses")
    description = models.CharField(max_length=200)
    cost = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    date = models.DateField()
    category = models.CharField(max_length=40, choices=CATEGORIES, default="general")
    notes = models.TextField(blank=True)
    is_payment = models.BooleanField(default=False)
    split_type = models.CharField(max_length=20, choices=[(t, t) for t in SPLIT_TYPES], default="equal")
    created_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    # Recurring: only the newest copy in a series carries next_repeat_date.
    repeat_interval = models.CharField(max_length=10, choices=REPEAT_CHOICES, default="never")
    next_repeat_date = models.DateField(null=True, blank=True, db_index=True)
    # Day of month the series started on, so 31 Jan -> 28 Feb -> 31 Mar (no drift).
    repeat_day = models.PositiveSmallIntegerField(null=True, blank=True)
    # Bills: email everyone this many days before the next copy is due (null = no reminder).
    bill_reminder_days = models.PositiveSmallIntegerField(null=True, blank=True)
    bill_reminded_for = models.DateField(null=True, blank=True)  # the due date we last reminded about
    series_key = models.CharField(max_length=32, blank=True, default="", db_index=True)  # same for every copy of a repeating bill
    # Splitly Money: a private spend that only involves its owner (never a group, never affects balances).
    is_personal = models.BooleanField(default=False, db_index=True)
    # Tags stored as ",office,goa-trip," so one icontains query finds a tag on SQLite and Postgres alike.
    tags = models.CharField(max_length=400, blank=True, default="")
    receipt = models.FileField(upload_to=receipt_path, null=True, blank=True)
    receipt_name = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["-date", "-created_at"]


class ExpenseShare(models.Model):
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="shares")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="expense_shares")
    paid_share = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    owed_share = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    # The raw input for this person (percent, share count, exact amount...), kept for editing.
    split_value = models.DecimalField(max_digits=12, decimal_places=4, null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["expense", "user"], name="uniq_expense_user")]

    @property
    def net(self):
        return self.paid_share - self.owed_share


class Comment(models.Model):
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="comments")
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class Activity(models.Model):
    """One line in the activity feed. `involved` = who sees it."""

    VERBS = [
        ("expense_added", "added"), ("expense_updated", "updated"), ("expense_deleted", "deleted"),
        ("expense_restored", "restored"), ("payment_added", "recorded a payment"), ("comment_added", "commented on"),
        ("group_created", "created group"), ("group_updated", "updated group"), ("member_added", "added a member"),
        ("member_removed", "removed a member"), ("member_left", "left group"), ("expense_repeated", "repeated"),
        ("payment_reminder", "sent a reminder"), ("whiteboard_updated", "updated the whiteboard"),
        ("friend_removed", "removed a friend"), ("bill_reminder", "bill reminder"),
    ]

    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    verb = models.CharField(max_length=30, choices=VERBS)
    text = models.CharField(max_length=300)
    group = models.ForeignKey(Group, null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    expense = models.ForeignKey(Expense, null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    involved = models.ManyToManyField(User, related_name="activities")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class ExpenseItem(models.Model):
    """One line of an itemized bill; its price is shared by `users`."""

    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="items")
    name = models.CharField(max_length=120)
    price = models.DecimalField(max_digits=12, decimal_places=2)
    users = models.ManyToManyField(User, related_name="+")
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]


class Reminder(models.Model):
    """A "please pay me" nudge. Kept so people can't be reminded more than once a day."""

    sender = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    recipient = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)


class ExpenseRevision(models.Model):
    """One entry in an expense's history: who did what, and which fields changed."""

    ACTIONS = [("created", "added"), ("updated", "changed"), ("deleted", "deleted"), ("restored", "restored")]

    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="revisions")
    user = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    action = models.CharField(max_length=10, choices=ACTIONS)
    changes = models.JSONField(default=list)  # [{"field": "Amount", "old": "800.00", "new": "850.00"}]
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class Budget(models.Model):
    """A monthly spending limit for one category (parent key, e.g. "food") or for everything ("all")."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="budgets")
    category = models.CharField(max_length=40, default="all")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "category"], name="uniq_budget_per_category")]
        ordering = ["category"]


class UserCategory(models.Model):
    """A category someone made for their own personal spends (e.g. "Pets"). Private to them.
    Expenses and budgets refer to it as "my/<id>" (see categories.custom_key)."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="own_categories")
    name = models.CharField(max_length=40)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["user", "name"], name="uniq_own_category_name")]

    @property
    def key(self):
        return f"my/{self.pk}"


INCOME_CATEGORIES = [("salary", "Salary"), ("freelance", "Freelance & business"), ("refund", "Refunds & cashback"),
                     ("interest", "Interest & dividends"), ("gift", "Gifts"), ("transfer", "From friends & family"),
                     ("other", "Other")]


class Income(models.Model):
    """Money coming in (Splitly Money). Private to its owner."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="incomes")
    description = models.CharField(max_length=200)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    date = models.DateField()
    category = models.CharField(max_length=20, choices=INCOME_CATEGORIES, default="other")
    notes = models.TextField(blank=True)
    tags = models.CharField(max_length=400, blank=True, default="")  # same ",a,b," format as Expense.tags
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-created_at"]


class StatementImport(models.Model):
    """One uploaded bank/card statement, waiting for review or done."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="statement_imports")
    filename = models.CharField(max_length=200)
    currency = models.CharField(max_length=3, default="INR")
    created_at = models.DateTimeField(auto_now_add=True)
    skipped_lines = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]


class ImportedRow(models.Model):
    """A transaction from a statement. Nothing is added to Money until the person reviews it."""

    STATUSES = [("pending", "Waiting for review"), ("personal", "Added as personal"), ("income", "Added as income"),
                ("shared", "Added as shared"), ("skipped", "Skipped")]

    statement = models.ForeignKey(StatementImport, on_delete=models.CASCADE, related_name="rows")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    position = models.PositiveIntegerField()
    date = models.DateField()
    description = models.CharField(max_length=300)  # as the bank wrote it
    merchant = models.CharField(max_length=120)      # cleaned up
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    direction = models.CharField(max_length=6, choices=[("debit", "Money out"), ("credit", "Money in")])
    fingerprint = models.CharField(max_length=40, db_index=True)
    suggested_category = models.CharField(max_length=40, blank=True, default="")
    duplicate_of = models.CharField(max_length=200, blank=True, default="")  # why we think it's already recorded
    status = models.CharField(max_length=10, choices=STATUSES, default="pending")
    expense = models.ForeignKey(Expense, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    income = models.ForeignKey(Income, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["position"]


class AuthToken(models.Model):
    """One login on one device (phone app, a browser). Logging out deletes only this one,
    so the website and the phone stay independent. Changing or resetting the password deletes all."""

    key = models.CharField(max_length=40, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="auth_tokens")
    created = models.DateTimeField(auto_now_add=True)
    last_used = models.DateTimeField(null=True, blank=True)

    @classmethod
    def issue(cls, user):
        import secrets

        return cls.objects.create(user=user, key=secrets.token_hex(20))

    def __str__(self):
        return f"{self.user} ({self.created:%Y-%m-%d})"
