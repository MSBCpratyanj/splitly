import csv
import mimetypes
from collections import defaultdict

from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.exceptions import MethodNotAllowed, NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle

import logging

from django.contrib.auth.models import update_last_login

from . import emails, history, rates, services
from .models import AuthToken, Activity, Comment, Expense, ExpenseItem, Friendship, Group, GroupMember, Profile
from .serializers import (
    ActivitySerializer,
    ChangePasswordSerializer,
    DefaultSplitSerializer,
    MeSerializer,
    ProfileUpdateSerializer,
    CommentSerializer,
    ExpenseReadSerializer,
    ExpenseWriteSerializer,
    GroupSerializer,
    PaymentSerializer,
    PersonInputSerializer,
    RegisterSerializer,
    UserSerializer,
    money_map,
    validate_receipt,
)
from .splits import ZERO

User = get_user_model()
name_of = services.display_name


# ---------- auth ----------

log = logging.getLogger(__name__)


def _auth_response(user, code=status.HTTP_200_OK):
    update_last_login(None, user)  # also makes old magic links / reset links stop working
    # A new login for this device; other devices keep their own.
    token = AuthToken.issue(user)
    return Response({"token": token.key, "user": MeSerializer(user).data}, status=code)


def _safe_send(fn, *args):
    """Email problems must not break the request (or reveal whether an account exists)."""
    try:
        fn(*args)
    except Exception:
        log.exception("Sending email failed")


def _scoped(scope):
    """A per-IP throttle for function views, using DEFAULT_THROTTLE_RATES[scope]."""

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}

    return type(f"{scope.title()}Throttle", (SimpleRateThrottle,), {"scope": scope, "get_cache_key": get_cache_key})


AUTH_THROTTLE = [_scoped("auth")]
EMAIL_THROTTLE = [_scoped("auth"), _scoped("email")]


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(AUTH_THROTTLE)
def register(request):
    s = RegisterSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    email = s.validated_data["email"]
    existing = User.objects.filter(username=email).first()
    if existing is not None:
        # An invited person who hasn't signed up yet. Their balances are already there, so whoever
        # claims the account must prove they own the inbox: the emailed invite link does that.
        if emails.read_invite_token(request.data.get("invite") or "") != email:
            from django.core.cache import cache

            # At most one "finish setting up" email per address every 10 minutes.
            if cache.add(f"claim-mail:{email}", 1, timeout=600):
                _safe_send(emails.send_claim_link, existing)
            return Response(
                {"detail": "Friends already added this email. We've sent a link to it: open it to finish creating your account.",
                 "verify_email": True},
                status=status.HTTP_202_ACCEPTED,
            )
    return _auth_response(s.save(), status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(AUTH_THROTTLE)
def login(request):
    email = (request.data.get("email") or "").strip().lower()
    user = authenticate(username=email, password=request.data.get("password") or "")
    if not user:
        raise ValidationError({"detail": "Wrong email or password."})
    return _auth_response(user)


@api_view(["GET", "PATCH"])
def me(request):
    if request.method == "PATCH":
        s = ProfileUpdateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        if "name" in d:
            request.user.first_name, request.user.last_name = d["name"].strip()[:150], ""
            request.user.save(update_fields=["first_name", "last_name"])
        if "upi_id" in d:
            prof = Profile.for_user(request.user)
            prof.upi_id = d["upi_id"].strip()
            prof.save(update_fields=["upi_id"])
        if "default_currency" in d:
            prof = Profile.for_user(request.user)
            prof.default_currency = d["default_currency"].upper()
            prof.save(update_fields=["default_currency"])
    return Response(MeSerializer(request.user).data)


@api_view(["POST"])
@throttle_classes(AUTH_THROTTLE)
def change_password(request):
    s = ChangePasswordSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    if not request.user.check_password(s.validated_data["current_password"]):
        raise ValidationError({"current_password": "That's not your current password."})
    request.user.set_password(s.validated_data["new_password"])
    request.user.save(update_fields=["password"])
    AuthToken.objects.filter(user=request.user).delete()  # log out every device; this one gets a fresh login below
    return _auth_response(request.user)


@api_view(["POST"])
def logout(request):
    """End this device's login only (the website and your other phones stay logged in)."""
    if isinstance(request.auth, AuthToken):
        request.auth.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(EMAIL_THROTTLE)
def password_reset_request(request):
    email = (request.data.get("email") or "").strip().lower()
    user = User.objects.filter(username=email, is_active=True).first()
    if user and user.email:
        _safe_send(emails.send_password_reset, user)
    # Same answer either way, so this can't be used to find out who has an account.
    return Response({"detail": "If that email has an account, we've sent a reset link."})


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(AUTH_THROTTLE)
def password_reset_confirm(request):
    password = request.data.get("password") or ""
    if len(password) < 8:
        raise ValidationError({"password": "Use at least 8 characters."})
    user = emails.check_reset_token(request.data.get("uid") or "", request.data.get("token") or "")
    if not user:
        raise ValidationError({"detail": "This reset link is invalid or has expired. Ask for a new one."})
    user.set_password(password)
    user.save(update_fields=["password"])
    AuthToken.objects.filter(user=user).delete()
    return _auth_response(user)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(EMAIL_THROTTLE)
def magic_link_request(request):
    email = (request.data.get("email") or "").strip().lower()
    user = User.objects.filter(username=email, is_active=True).first()
    if user and user.email:
        _safe_send(emails.send_magic_link, user)
    return Response({"detail": "If that email has an account, we've sent a login link."})


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(AUTH_THROTTLE)
def magic_login(request):
    user = emails.check_magic_token(request.data.get("uid") or "", request.data.get("token") or "")
    if not user:
        raise ValidationError({"detail": "This login link is invalid, expired or already used. Ask for a new one."})
    return _auth_response(user)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
@throttle_classes(AUTH_THROTTLE)
def invite_info(request):
    """Pre-fill the sign-up form from an emailed invite link."""
    email = emails.read_invite_token(request.query_params.get("token") or "")
    if not email:
        raise ValidationError({"detail": "This invite link is invalid or has expired."})
    user = User.objects.filter(username=email).first()
    return Response({"email": email, "name": user.first_name if user else "",
                     "registered": bool(user and services.is_registered(user))})


# ---------- dashboard + activity ----------

@api_view(["GET"])
def dashboard(request):
    services.process_recurring(user=request.user)
    balances = services.friend_balances(request.user)
    owed, owe = defaultdict(lambda: ZERO), defaultdict(lambda: ZERO)
    for curs in balances.values():
        for cur, amt in curs.items():
            (owed if amt > 0 else owe)[cur] += abs(amt)
    cur = Profile.for_user(request.user).default_currency
    rate_map, as_of = rates.get_rates()
    return Response({
        "you_are_owed": money_map(owed), "you_owe": money_map(owe), "default_currency": cur,
        "you_are_owed_converted": rates.converted_block(owed, cur, rate_map, as_of),
        "you_owe_converted": rates.converted_block(owe, cur, rate_map, as_of),
    })


@api_view(["GET"])
def activity(request):
    services.process_recurring(user=request.user)
    try:
        limit = min(max(int(request.query_params.get("limit", 50)), 1), 200)
    except ValueError:
        limit = 50
    qs = Activity.objects.filter(involved=request.user).select_related("actor", "group")
    if request.query_params.get("group"):
        qs = qs.filter(group_id=request.query_params["group"])
    return Response(ActivitySerializer(qs[:limit], many=True).data)


class RecurringFirstMixin:
    """Create any due repeating expenses before reading, so every page sees the same balances."""

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)  # authenticates first
        if request.method == "GET":
            services.process_recurring(user=request.user)


# ---------- groups ----------

class GroupViewSet(RecurringFirstMixin, viewsets.ModelViewSet):
    serializer_class = GroupSerializer
    http_method_names = ["get", "post", "put", "patch", "delete"]

    def update(self, request, *args, **kwargs):
        if not kwargs.get("partial"):
            raise MethodNotAllowed("PUT")  # PUT is only for the default-split action; use PATCH to edit
        return super().update(request, *args, **kwargs)

    def get_queryset(self):
        return Group.objects.filter(members=self.request.user).prefetch_related("members").order_by("-created_at")

    @transaction.atomic
    def perform_create(self, serializer):
        new_members = serializer.validated_data.pop("new_members", [])
        group = serializer.save(created_by=self.request.user)
        GroupMember.objects.create(group=group, user=self.request.user)
        for p in new_members:
            self._add(group, p)
        services.log_activity(self.request.user, "group_created", f'{name_of(self.request.user)} created the group "{group.name}"', group=group)

    def perform_update(self, serializer):
        before = serializer.instance.name
        serializer.validated_data.pop("new_members", None)
        group = serializer.save()
        changes = []
        if group.name != before:
            changes.append(f'renamed "{before}" to "{group.name}"')
        if "simplify_debts" in serializer.validated_data:
            changes.append(f'turned simplify debts {"on" if group.simplify_debts else "off"}')
        if changes:
            services.log_activity(self.request.user, "group_updated", f'{name_of(self.request.user)} {" and ".join(changes)}', group=group)

    def destroy(self, request, *args, **kwargs):
        group = self.get_object()
        nets, _, _ = services.group_balances(group)
        if any(v != 0 for per_user in nets.values() for v in per_user.values()):
            raise ValidationError({"detail": "Everyone must be settled up before the group can be deleted."})
        name = group.name
        members = list(group.members.all())
        group.delete()
        services.log_activity(request.user, "group_updated", f'{name_of(request.user)} deleted the group "{name}"', involved=members)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _add(self, group, person):
        user = services.get_or_invite_user(person["email"], person.get("name", ""))
        _, joined = GroupMember.objects.get_or_create(group=group, user=user)
        Friendship.ensure(self.request.user, user)
        if joined:
            _safe_send(emails.send_invite, self.request.user, user, group)
        return user

    def retrieve(self, request, *args, **kwargs):
        group = self.get_object()
        data = self.get_serializer(group).data
        nets, original, simplified = services.group_balances(group)
        names = {u.pk: name_of(u) for u in group.members.all()}
        debts = simplified if group.simplify_debts else original
        data["balances"] = [
            {"user": uid, "name": names.get(uid, "?"), "currency": cur, "amount": str(amt)}
            for cur, per_user in nets.items() for uid, amt in per_user.items() if amt != 0
        ]
        data["debts"] = [
            {"from_user": f, "from_name": names.get(f, "?"), "to_user": t, "to_name": names.get(t, "?"),
             "amount": str(a), "currency": c}
            for f, t, a, c in debts
        ]
        data["saved_payments"] = max(0, len(original) - len(simplified))
        cur = Profile.for_user(request.user).default_currency
        rate_map, as_of = rates.get_rates()
        data["my_balance_converted"] = rates.converted_block(services.user_net_in_group(group, request.user), cur, rate_map, as_of)
        return Response(data)

    @action(detail=True, methods=["put"], url_path="default-split")
    def default_split(self, request, pk=None):
        group = self.get_object()
        s = DefaultSplitSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        values = {r["user"]: r.get("value") for r in d["values"]}
        members = GroupMember.objects.filter(group=group)
        if set(values) - {m.user_id for m in members}:
            raise ValidationError({"values": "Everyone must be in the group."})
        with transaction.atomic():
            group.default_split_type = d["split_type"]
            group.save(update_fields=["default_split_type"])
            for m in members:
                m.default_split_value = None if d["split_type"] == "equal" else values.get(m.user_id)
                m.save(update_fields=["default_split_value"])
        label = {"equal": "split equally", "percent": "split by percentage", "shares": "split by shares"}[d["split_type"]]
        services.log_activity(request.user, "group_updated", f'{name_of(request.user)} set the default to "{label}"', group=group)
        return self.retrieve(request, pk=pk)

    @action(detail=True, methods=["post"], url_path="reset-invite")
    def reset_invite(self, request, pk=None):
        from .models import new_invite_token

        group = self.get_object()
        group.invite_token = new_invite_token()
        group.save(update_fields=["invite_token"])
        return Response({"invite_token": group.invite_token})

    @action(detail=True, methods=["post"])
    def members(self, request, pk=None):
        group = self.get_object()
        s = PersonInputSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = self._add(group, s.validated_data)
        services.log_activity(request.user, "member_added", f'{name_of(request.user)} added {name_of(user)} to "{group.name}"', group=group)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    def _remove(self, group, user):
        if services.member_balance(group, user):
            raise ValidationError({"detail": f"{name_of(user)} must be settled up in this group first."})
        if group.members.count() <= 1:
            raise ValidationError({"detail": "A group needs at least one member. Delete the group instead."})
        GroupMember.objects.filter(group=group, user=user).delete()

    @action(detail=True, methods=["post"], url_path="remove-member")
    def remove_member(self, request, pk=None):
        group = self.get_object()
        user = get_object_or_404(User, pk=request.data.get("user"))
        if not GroupMember.objects.filter(group=group, user=user).exists():
            raise ValidationError({"detail": "That person isn't in this group."})
        if user.pk == request.user.pk:
            raise ValidationError({"detail": "Use 'Leave group' to remove yourself."})
        members_before = list(group.members.all())
        self._remove(group, user)
        services.log_activity(request.user, "member_removed", f'{name_of(request.user)} removed {name_of(user)} from "{group.name}"',
                              group=group, involved=members_before)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def leave(self, request, pk=None):
        group = self.get_object()
        members_before = list(group.members.all())
        self._remove(group, request.user)
        services.log_activity(request.user, "member_left", f'{name_of(request.user)} left "{group.name}"',
                              group=group, involved=members_before)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["get"])
    def export(self, request, pk=None):
        group = self.get_object()
        members = list(group.members.order_by("id"))
        resp = HttpResponse(content_type="text/csv; charset=utf-8")
        safe = "".join(c if c.isalnum() else "-" for c in group.name).strip("-") or "group"
        resp["Content-Disposition"] = f'attachment; filename="{safe}-expenses.csv"'
        resp.write("﻿")  # BOM so Excel reads UTF-8 (₹ etc.) correctly
        w = csv.writer(resp)
        w.writerow(["Date", "Description", "Category", "Cost", "Currency", "Type"] + [f"{name_of(m)} (net)" for m in members])
        expenses = group.expenses.filter(deleted_at__isnull=True).prefetch_related("shares").order_by("date", "id")
        for e in expenses:
            nets = {s.user_id: s.paid_share - s.owed_share for s in e.shares.all()}
            w.writerow([e.date.isoformat(), _csv_safe(e.description), e.get_category_display(), e.cost, e.currency,
                        "payment" if e.is_payment else "expense"] + [nets.get(m.pk, ZERO) for m in members])
        return resp


def _csv_safe(text):
    """Stop spreadsheet apps from running a description as a formula."""
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


# ---------- friends ----------

class FriendViewSet(RecurringFirstMixin, viewsets.ViewSet):
    def list(self, request):
        ids = Friendship.friend_ids(request.user)
        balances = services.friend_balances(request.user)
        cur = Profile.for_user(request.user).default_currency
        rate_map, as_of = rates.get_rates()
        out = []
        for u in User.objects.filter(pk__in=ids).order_by("first_name", "email"):
            row = UserSerializer(u).data
            row["balance"] = money_map(balances.get(u.pk, {}))
            row["balance_converted"] = rates.converted_block(balances.get(u.pk, {}), cur, rate_map, as_of)
            out.append(row)
        return Response(out)

    def create(self, request):
        s = PersonInputSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = services.get_or_invite_user(s.validated_data["email"], s.validated_data.get("name", ""))
        if user.pk == request.user.pk:
            raise ValidationError({"email": "You can't add yourself."})
        is_new = user.pk not in Friendship.friend_ids(request.user)
        Friendship.ensure(request.user, user)
        if is_new:
            _safe_send(emails.send_invite, request.user, user, None)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    def retrieve(self, request, pk=None):
        if int(pk) not in Friendship.friend_ids(request.user):
            raise PermissionDenied("Not your friend.")
        friend = get_object_or_404(User, pk=pk)
        row = UserSerializer(friend).data
        row["balance"] = money_map(services.balance_between(request.user, friend))
        return Response(row)


# ---------- expenses ----------

class ExpenseViewSet(RecurringFirstMixin, viewsets.ModelViewSet):
    http_method_names = ["get", "post", "put", "delete"]
    parser_classes = [JSONParser, MultiPartParser]

    def get_queryset(self):
        me = self.request.user
        qs = (Expense.objects
              .filter(Q(group__members=me) | Q(shares__user=me))
              .distinct()
              .select_related("group", "created_by")
              .prefetch_related("shares__user"))
        params = self.request.query_params
        if params.get("group"):
            qs = qs.filter(group_id=params["group"])
        if params.get("friend"):
            both = Expense.objects.filter(shares__user_id=params["friend"]).values("id")
            qs = qs.filter(shares__user=me, id__in=both)
        if params.get("q"):
            q = params["q"].strip()
            qs = qs.filter(Q(description__icontains=q) | Q(notes__icontains=q) | Q(tags__icontains=q.lstrip("#").lower()))
        if params.get("tag"):
            qs = qs.filter(tags__icontains=f",{params['tag'].strip().lower()},")
        if params.get("personal") == "1":
            qs = qs.filter(is_personal=True)
        elif params.get("personal") == "0":
            qs = qs.filter(is_personal=False)
        if params.get("include_deleted") != "1" and self.action == "list":
            qs = qs.filter(deleted_at__isnull=True)
        return qs

    def get_serializer_class(self):
        return ExpenseWriteSerializer if self.action in ("create", "update") else ExpenseReadSerializer

    def _read(self, expense):
        return ExpenseReadSerializer(expense, context={"request": self.request}).data

    def _save(self, serializer, expense=None):
        d = serializer.validated_data
        fields = {k: d[k] for k in ("group", "description", "cost", "currency", "date", "category", "notes",
                                     "split_type", "repeat_interval", "bill_reminder_days", "is_personal", "tags") if k in d}
        if fields.get("repeat_interval", "never") == "never":
            fields["bill_reminder_days"] = None
        creating = expense is None
        with transaction.atomic():
            if creating:
                expense = Expense.objects.create(created_by=self.request.user, **fields)
            else:
                for k, v in fields.items():
                    setattr(expense, k, v)
                expense.save()
            services.save_expense_shares(expense, d["_owed"], d["_paid"], d["_values"])
            expense.items.all().delete()
            for pos, row in enumerate(d.get("items") or []):
                item = ExpenseItem.objects.create(expense=expense, name=row["name"], price=row["price"], position=pos)
                item.users.set(set(row["users"]))
            services.schedule_repeat(expense)
            me = self.request.user
            if creating:
                services.log_revision(expense, me, "created")
            else:
                changes = history.diff(self._before_snapshot, history.snapshot(expense))
                if changes:
                    services.log_revision(expense, me, "updated", changes)
            amount = services.money_text(expense.cost, expense.currency)
            if creating:
                services.log_activity(me, "expense_added", f'{name_of(me)} added "{expense.description}" ({amount})',
                                      group=expense.group, expense=expense)
            else:
                services.log_activity(me, "expense_updated", f'{name_of(me)} updated "{expense.description}" ({amount})',
                                      group=expense.group, expense=expense, involved=self._before_people)
        expense.refresh_from_db()
        return Response(self._read(expense))

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        resp = self._save(s)
        resp.status_code = status.HTTP_201_CREATED
        return resp

    def update(self, request, *args, **kwargs):
        expense = self.get_object()
        if expense.is_payment:
            if expense.deleted_at:
                raise ValidationError({"detail": "Restore this payment before editing it."})
            return _edit_payment(request, expense, self._read)
        if expense.deleted_at:
            raise ValidationError({"detail": "Restore this expense before editing it."})
        if bool(request.data.get("is_personal")) != expense.is_personal:
            raise ValidationError({"detail": "A personal expense can't become shared, or the other way round. Add a new one instead."})
        # People removed from the split should still see that it changed.
        self._before_people = set(expense.shares.values_list("user_id", flat=True))
        self._before_snapshot = history.snapshot(expense)
        s = self.get_serializer(data=request.data)
        s.context["existing_category"] = expense.category  # see ExpenseWriteSerializer.validate
        s.is_valid(raise_exception=True)
        return self._save(s, expense)

    def destroy(self, request, *args, **kwargs):
        expense = self.get_object()
        if expense.deleted_at:
            raise ValidationError({"detail": "This expense is already deleted."})
        expense.deleted_at = timezone.now()
        expense.save(update_fields=["deleted_at"])
        services.log_revision(expense, request.user, "deleted")
        what = "a payment" if expense.is_payment else f'"{expense.description}"'
        services.log_activity(request.user, "expense_deleted", f"{name_of(request.user)} deleted {what}",
                              group=expense.group, expense=expense)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        expense = self.get_object()
        if not expense.deleted_at:
            raise ValidationError({"detail": "This expense is not deleted."})
        expense.deleted_at = None
        expense.save(update_fields=["deleted_at"])
        services.log_revision(expense, request.user, "restored")
        what = "a payment" if expense.is_payment else f'"{expense.description}"'
        services.log_activity(request.user, "expense_restored", f"{name_of(request.user)} restored {what}",
                              group=expense.group, expense=expense)
        return Response(self._read(expense))

    @action(detail=True, methods=["get", "post"])
    def comments(self, request, pk=None):
        expense = self.get_object()
        if request.method == "POST":
            s = CommentSerializer(data=request.data)
            s.is_valid(raise_exception=True)
            s.save(expense=expense, user=request.user)
            services.log_activity(request.user, "comment_added",
                                  f'{name_of(request.user)} commented on "{expense.description}": {s.validated_data["text"][:80]}',
                                  group=expense.group, expense=expense)
            return Response(s.data, status=status.HTTP_201_CREATED)
        return Response(CommentSerializer(expense.comments.select_related("user"), many=True).data)

    @action(detail=True, methods=["get", "post", "delete"])
    def receipt(self, request, pk=None):
        expense = self.get_object()
        if request.method == "GET":
            if not expense.receipt or not expense.receipt.storage.exists(expense.receipt.name):
                raise NotFound("This expense has no receipt.")
            ctype = mimetypes.guess_type(expense.receipt.name)[0] or "application/octet-stream"
            safe_name = "".join(c for c in (expense.receipt_name or "receipt") if c.isalnum() or c in "._- ")[:100] or "receipt"
            resp = FileResponse(expense.receipt.open("rb"), content_type=ctype)
            resp["Content-Disposition"] = f'inline; filename="{safe_name}"'
            resp["X-Content-Type-Options"] = "nosniff"
            return resp
        if expense.is_payment:
            raise ValidationError({"detail": "Payments can't have receipts."})
        old_name = expense.receipt.name if expense.receipt else None
        if request.method == "DELETE":
            expense.receipt = None
            expense.receipt_name = ""
            expense.save(update_fields=["receipt", "receipt_name"])
        else:
            f = request.FILES.get("file")
            if not f:
                raise ValidationError({"file": "Choose a file to upload."})
            try:
                validate_receipt(f)  # check BEFORE touching the old receipt
            except ValidationError as e:
                raise ValidationError({"file": e.detail})
            expense.receipt_name = f.name[:200]
            expense.receipt.save(f.name, f, save=False)
            expense.save(update_fields=["receipt", "receipt_name"])
        # Only now that the database is updated, remove the old file.
        if old_name and old_name != (expense.receipt.name if expense.receipt else None):
            expense.receipt.storage.delete(old_name)
        if request.method == "DELETE":
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(self._read(expense))


@api_view(["POST"])
def record_payment(request):
    s = PaymentSerializer(data=request.data, context={"request": request})
    s.is_valid(raise_exception=True)
    d = s.validated_data
    if not d.get("group"):
        other = d["to_user"] if d["from_user"] == request.user.pk else d["from_user"]
        if other not in Friendship.friend_ids(request.user):
            raise ValidationError({"detail": "You can only settle up with friends."})
    with transaction.atomic():
        expense = Expense.objects.create(
            group=d.get("group"), description="Payment", cost=d["amount"], currency=d["currency"],
            date=d["date"], notes=d["notes"], is_payment=True, split_type="exact", created_by=request.user,
        )
        services.save_expense_shares(expense, {d["to_user"]: d["amount"]}, {d["from_user"]: d["amount"]}, {})
        services.log_revision(expense, request.user, "created")
        payer, receiver = User.objects.get(pk=d["from_user"]), User.objects.get(pk=d["to_user"])
        services.log_activity(request.user, "payment_added",
                              f"{name_of(payer)} paid {name_of(receiver)} {services.money_text(d['amount'], d['currency'])}",
                              group=expense.group, expense=expense)
    return Response(ExpenseReadSerializer(expense, context={"request": request}).data, status=status.HTTP_201_CREATED)


def _edit_payment(request, payment, read):
    """Change a recorded payment: who paid whom, amount, currency, date, notes. It stays in the same group.
    Only the payer or the receiver (before and after the change) may edit it."""
    before_people = set(payment.shares.values_list("user_id", flat=True))
    if request.user.pk not in before_people:
        raise ValidationError({"detail": "Only the two people in a payment can change it."})
    data = request.data.copy()  # works for JSON and form posts
    data["group"] = payment.group_id
    s = PaymentSerializer(data=data, context={"request": request})
    s.is_valid(raise_exception=True)
    d = s.validated_data
    if not payment.group_id:
        other = d["to_user"] if d["from_user"] == request.user.pk else d["from_user"]
        if other not in Friendship.friend_ids(request.user):
            raise ValidationError({"detail": "You can only settle up with friends."})
    before = history.snapshot(payment)
    with transaction.atomic():
        payment.cost, payment.currency, payment.date, payment.notes = d["amount"], d["currency"], d["date"], d["notes"]
        payment.save(update_fields=["cost", "currency", "date", "notes", "updated_at"])
        services.save_expense_shares(payment, {d["to_user"]: d["amount"]}, {d["from_user"]: d["amount"]}, {})
        changes = history.diff(before, history.snapshot(payment))
        if changes:
            services.log_revision(payment, request.user, "updated", changes)
            payer, receiver = User.objects.get(pk=d["from_user"]), User.objects.get(pk=d["to_user"])
            services.log_activity(request.user, "expense_updated",
                                  f"{name_of(request.user)} changed a payment: {name_of(payer)} paid {name_of(receiver)} "
                                  f"{services.money_text(d['amount'], d['currency'])}",
                                  group=payment.group, expense=payment, involved=before_people)
    payment.refresh_from_db()
    return Response(read(payment))


# ---------- group invite links ----------

def _group_for_token(token):
    return Group.objects.filter(invite_token=token).first() if token else None


@api_view(["GET"])
@throttle_classes(AUTH_THROTTLE)
def invite_link_info(request, token):
    group = _group_for_token(token)
    if not group:
        raise NotFound("This invite link is invalid or was reset.")
    return Response({
        "group": {"id": group.id, "name": group.name, "member_count": group.members.count()},
        "already_member": GroupMember.objects.filter(group=group, user=request.user).exists(),
    })


@api_view(["POST"])
@throttle_classes(AUTH_THROTTLE)
def invite_link_join(request, token):
    group = _group_for_token(token)
    if not group:
        raise NotFound("This invite link is invalid or was reset.")
    with transaction.atomic():
        _, joined = GroupMember.objects.get_or_create(group=group, user=request.user)
        if joined:
            for m in group.members.exclude(pk=request.user.pk):
                Friendship.ensure(request.user, m)
            services.log_activity(request.user, "member_added", f'{name_of(request.user)} joined "{group.name}" with an invite link', group=group)
    return Response({"group": group.id, "joined": joined})
