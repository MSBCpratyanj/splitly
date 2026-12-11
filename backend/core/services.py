"""Balance calculations and user helpers built on top of core.splits."""
from collections import defaultdict
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction

from .models import Expense, ExpenseShare, Friendship
from .splits import ZERO, net_balances, simplify_debts, to_money

User = get_user_model()


def is_registered(user):
    """Has this person signed up (password or Google)? Invited placeholders haven't.

    Always use this, not has_usable_password(): Google-only accounts have no password,
    and must never be "claimable" by someone registering with the same email.
    """
    if user.has_usable_password():
        return True
    from .models import Profile

    return Profile.objects.filter(user=user).exclude(google_sub="").exists()


def display_name(user):
    full = f"{user.first_name} {user.last_name}".strip()
    return full or user.email


def get_or_invite_user(email, name=""):
    """Find a user by email or create a placeholder (no password) they can claim by registering."""
    email = email.strip().lower()
    user = User.objects.filter(username=email).first()
    if user:
        return user
    user = User(username=email, email=email, first_name=(name or email.split("@")[0])[:150])
    user.set_unusable_password()
    user.save()
    return user


def _active_shares(**filters):
    return ExpenseShare.objects.filter(expense__deleted_at__isnull=True, **filters).select_related("expense")


def expense_pairwise(shares):
    """Who owes whom for one expense: list of (debtor_id, creditor_id, amount)."""
    nets = net_balances((s.user_id, s.paid_share, s.owed_share) for s in shares)
    return simplify_debts(nets)


def _pairwise_by_expense(expense_ids):
    """{expense_id: [(debtor, creditor, amount)]} for many expenses in one query."""
    by_expense = defaultdict(list)
    for s in ExpenseShare.objects.filter(expense_id__in=expense_ids):
        by_expense[s.expense_id].append(s)
    return {eid: expense_pairwise(rows) for eid, rows in by_expense.items()}


def friend_balances(user):
    """{other_user_id: {currency: amount}}; positive = they owe `user`.

    Group expenses count through the group's debts (simplified or not, per the
    group setting), so a friend balance always agrees with the group page.
    Non-group expenses count pair by pair.
    """
    from .models import Group

    result = defaultdict(lambda: defaultdict(lambda: ZERO))

    def add(debtor, creditor, amount, cur):
        if creditor == user.pk:
            result[debtor][cur] += amount
        elif debtor == user.pk:
            result[creditor][cur] -= amount

    for group in Group.objects.filter(members=user):
        _, original, simplified = group_balances(group)
        for debtor, creditor, amount, cur in (simplified if group.simplify_debts else original):
            add(debtor, creditor, amount, cur)

    expense_ids = set(_active_shares(user=user, expense__group__isnull=True).values_list("expense_id", flat=True))
    currencies = dict(Expense.objects.filter(id__in=expense_ids).values_list("id", "currency"))
    for eid, pairs in _pairwise_by_expense(expense_ids).items():
        for debtor, creditor, amount in pairs:
            add(debtor, creditor, amount, currencies[eid])
    return {uid: {c: v for c, v in curs.items() if v != 0} for uid, curs in result.items()}


def balance_between(user, other):
    return friend_balances(user).get(other.pk, {})


def group_balances(group):
    """Per-currency nets, original (pairwise) debts and simplified debts for a group."""
    shares = _active_shares(expense__group=group)
    by_currency = defaultdict(list)
    for s in shares:
        by_currency[s.expense.currency].append((s.user_id, s.paid_share, s.owed_share))

    nets, simplified = {}, []
    for cur, rows in by_currency.items():
        cur_nets = {k: v for k, v in net_balances(rows).items()}
        nets[cur] = cur_nets
        simplified += [(f, t, a, cur) for f, t, a in simplify_debts(cur_nets)]

    # Original debts: sum pairwise debts expense by expense, then net each pair.
    pair_totals = defaultdict(lambda: ZERO)
    expense_ids = {s.expense_id for s in shares}
    currencies = {s.expense_id: s.expense.currency for s in shares}
    for eid, pairs in _pairwise_by_expense(expense_ids).items():
        for debtor, creditor, amount in pairs:
            a, b = sorted([debtor, creditor])
            sign = 1 if debtor == a else -1  # positive = a owes b
            pair_totals[(a, b, currencies[eid])] += sign * amount
    original = []
    for (a, b, cur), amt in pair_totals.items():
        if amt > 0:
            original.append((a, b, amt, cur))
        elif amt < 0:
            original.append((b, a, -amt, cur))
    return nets, original, simplified


def user_net_in_group(group, user):
    totals = defaultdict(lambda: ZERO)
    for s in _active_shares(expense__group=group, user=user):
        totals[s.expense.currency] += s.paid_share - s.owed_share
    return {c: v for c, v in totals.items() if v != 0}


@transaction.atomic
def save_expense_shares(expense, owed: dict, paid: dict, split_values: dict):
    """Replace an expense's shares. owed/paid/split_values keyed by user id."""
    expense.shares.all().delete()
    people = set(owed) | set(paid)
    ExpenseShare.objects.bulk_create(
        ExpenseShare(
            expense=expense,
            user_id=uid,
            owed_share=to_money(owed.get(uid, 0)),
            paid_share=to_money(paid.get(uid, 0)),
            split_value=(Decimal(str(split_values[uid])) if split_values.get(uid) not in (None, "") else None),
        )
        for uid in people
    )
    # Anyone who shares a non-group expense becomes friends with everyone else on it.
    users = list(User.objects.filter(pk__in=people))
    for i, u in enumerate(users):
        for v in users[i + 1:]:
            Friendship.ensure(u, v)


# ---------- activity feed ----------

def log_activity(actor, verb, text, *, group=None, expense=None, involved=()):
    """Record a feed line. Everyone in `involved`, the expense and the group sees it."""
    from .models import Activity, GroupMember

    people = {u.pk if hasattr(u, "pk") else u for u in involved}
    if actor:
        people.add(actor.pk)
    if expense is not None:
        people |= set(expense.shares.values_list("user_id", flat=True))
    if group is not None:
        people |= set(GroupMember.objects.filter(group=group).values_list("user_id", flat=True))
    act = Activity.objects.create(actor=actor, verb=verb, text=text[:300], group=group, expense=expense)
    act.involved.set(people)
    from .notify import email_for_activity

    email_for_activity(act, User.objects.filter(pk__in=people))
    return act


def money_text(amount, currency):
    return f"{currency} {to_money(amount):,.2f}"


# ---------- group membership ----------

def member_balance(group, user):
    """{currency: net} for one member; empty means settled up in this group."""
    return user_net_in_group(group, user)


# ---------- recurring expenses ----------

def add_interval(d, interval, day=None):
    """Next date in a series. `day` is the series' original day of month (defaults to d.day)."""
    import calendar
    from datetime import timedelta

    if interval == "weekly":
        return d + timedelta(days=7)
    if interval in ("monthly", "yearly"):
        months = 1 if interval == "monthly" else 12
        m = d.month - 1 + months
        y, m = d.year + m // 12, m % 12 + 1
        return d.replace(year=y, month=m, day=min(day or d.day, calendar.monthrange(y, m)[1]))
    return None


def schedule_repeat(expense):
    """Start (or stop) the series from this expense's date. Call after create/update."""
    if expense.repeat_interval == "never":
        expense.next_repeat_date, expense.repeat_day = None, None
    else:
        import uuid

        expense.repeat_day = expense.date.day
        expense.next_repeat_date = add_interval(expense.date, expense.repeat_interval, expense.repeat_day)
        expense.series_key = expense.series_key or uuid.uuid4().hex
    expense.save(update_fields=["next_repeat_date", "repeat_day", "series_key"])


def process_recurring(today=None, user=None):
    """Create the copies of recurring expenses that are due. Returns how many were made.

    Each copy gets the same shares and takes over the schedule, so the series
    keeps going from the newest copy. Safe to call often.
    """
    from django.utils import timezone

    today = today or timezone.localdate()
    due = Expense.objects.filter(deleted_at__isnull=True, next_repeat_date__isnull=False, next_repeat_date__lte=today)
    if user is not None:
        # Include group expenses the user isn't part of: they still change the group's balances.
        from django.db.models import Q

        due = due.filter(Q(shares__user=user) | Q(group__members=user)).distinct()
    made = 0
    for exp in due.select_related("group"):
        with transaction.atomic():
            while exp.next_repeat_date and exp.next_repeat_date <= today:
                # Claim this step with one conditional UPDATE. If two requests race,
                # only one gets 1 row back; the other stops. Works on SQLite and Postgres.
                claimed = Expense.objects.filter(pk=exp.pk, next_repeat_date=exp.next_repeat_date).update(next_repeat_date=None)
                if not claimed:
                    break
                shares = list(exp.shares.all())
                copy = Expense.objects.create(
                    group=exp.group, description=exp.description, cost=exp.cost, currency=exp.currency,
                    date=exp.next_repeat_date, category=exp.category, notes=exp.notes, split_type=exp.split_type,
                    created_by=exp.created_by, repeat_interval=exp.repeat_interval, repeat_day=exp.repeat_day,
                    series_key=exp.series_key, bill_reminder_days=exp.bill_reminder_days,
                )
                log_revision(copy, None, "created")
                ExpenseShare.objects.bulk_create(
                    ExpenseShare(expense=copy, user_id=s.user_id, paid_share=s.paid_share,
                                 owed_share=s.owed_share, split_value=s.split_value) for s in shares
                )
                copy.next_repeat_date = add_interval(copy.date, copy.repeat_interval, copy.repeat_day)
                copy.save(update_fields=["next_repeat_date"])
                log_activity(None, "expense_repeated", f'Repeating expense "{copy.description}" added for {copy.date:%d %b %Y}',
                             group=copy.group, expense=copy)
                made += 1
                exp = copy
    return made


# ---------- change history ----------

def log_revision(expense, user, action, changes=None):
    from .models import ExpenseRevision

    return ExpenseRevision.objects.create(expense=expense, user=user, action=action, changes=changes or [])


# ---------- bill reminders ----------

def process_bill_reminders(today=None):
    """Email everyone on a repeating bill N days before its next copy is due. Once per due date."""
    from django.conf import settings
    from django.utils import timezone

    from .models import Expense, Profile
    from .notify import deliver

    today = today or timezone.localdate()
    sent = 0
    heads = Expense.objects.filter(deleted_at__isnull=True, next_repeat_date__isnull=False, bill_reminder_days__isnull=False,
                                   bill_reminder_days__gt=0).select_related("group")
    for exp in heads:
        due = exp.next_repeat_date
        if not (0 <= (due - today).days <= exp.bill_reminder_days) or exp.bill_reminded_for == due:
            continue
        # Claim it first so two server processes don't both send.
        if not Expense.objects.filter(pk=exp.pk).exclude(bill_reminded_for=due).update(bill_reminded_for=due):
            continue
        where = f' in "{exp.group.name}"' if exp.group_id else ""
        for share in exp.shares.select_related("user"):
            u = share.user
            if not u.email or not is_registered(u) or not Profile.for_user(u).email_notifications:
                continue
            mine = f" Your share: {exp.currency} {share.owed_share:,.2f}." if share.owed_share > 0 else ""
            deliver(u.email, f"Coming up: {exp.description} on {due:%d %b}",
                    f'Hi {display_name(u)},\n\n"{exp.description}" ({exp.currency} {exp.cost:,.2f}){where} '
                    f"repeats on {due:%d %b %Y}.{mine}\n\nSee the group: {settings.FRONTEND_URL}"
                    f"{'/groups/' + str(exp.group_id) if exp.group_id else '/'}\n")
        log_activity(None, "bill_reminder", f'Reminder: "{exp.description}" is due on {due:%d %b %Y}', group=exp.group, expense=exp)
        sent += 1
    return sent
