"""Splitly Money: what you really spent (personal spends + your share of shared expenses),
budgets, and upcoming bills. "Spent" is always your owed share; payments between people
aren't spending."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from . import rates
from .categories import bucket, custom_labels, main_label
from .models import Budget, Expense, ExpenseShare, Income, Profile, UserCategory
from .serializers import BudgetSerializer

Q2 = Decimal("0.01")


def month_bounds(month: str | None):
    """'2026-12' -> (1 Dec 2026, 31 Dec 2026). Defaults to the current month."""
    today = timezone.localdate()
    if month:
        try:
            y, m = (int(x) for x in month.split("-"))
            first = date(y, m, 1)
        except (ValueError, TypeError):
            raise ValidationError({"month": "Use YYYY-MM, e.g. 2026-12."})
    else:
        first = today.replace(day=1)
    nxt = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    return first, nxt - timedelta(days=1)


def spending(user, start, end, currency):
    """Your share of spending between start and end, converted to `currency`.

    Returns totals split into personal and shared, a per-parent-category map, and any
    currencies left out because there is no exchange rate for them yet.
    """
    rate_map, as_of = rates.get_rates()
    custom = custom_labels(user)
    out = {"personal": Decimal(0), "shared": Decimal(0), "by_category": defaultdict(Decimal), "skipped": set(), "as_of": as_of}
    shares = (ExpenseShare.objects
              .filter(user=user, owed_share__gt=0, expense__deleted_at__isnull=True, expense__is_payment=False,
                      expense__date__gte=start, expense__date__lte=end)
              .select_related("expense"))
    for s in shares:
        cur = s.expense.currency
        if cur == currency:
            amt = s.owed_share
        elif rate_map and cur in rate_map and currency in rate_map:
            amt = s.owed_share / rate_map[cur] * rate_map[currency]
        else:
            out["skipped"].add(cur)
            continue
        out["personal" if s.expense.is_personal else "shared"] += amt
        out["by_category"][bucket(s.expense.category, custom)] += amt
    return out


def income_total(user, start, end, currency):
    """Income in the month converted to `currency`; also returns currencies we couldn't convert."""
    rate_map, _ = rates.get_rates()
    total, skipped = Decimal(0), set()
    for i in Income.objects.filter(user=user, date__range=(start, end)):
        if i.currency == currency:
            total += i.amount
        elif rate_map and i.currency in rate_map and currency in rate_map:
            total += i.amount / rate_map[i.currency] * rate_map[currency]
        else:
            skipped.add(i.currency)
    return total, skipped


def _budget_rows(user, start, end, base, custom):
    """Each budget's progress, with spending converted into that budget's own currency."""
    by_currency = {base["currency"]: base}
    rows = []
    for b in Budget.objects.filter(user=user):
        if b.currency not in by_currency:
            s = spending(user, start, end, b.currency)
            by_currency[b.currency] = {"currency": b.currency, "by_category": s["by_category"],
                                       "total": s["personal"] + s["shared"], "skipped": s["skipped"]}
        sp = by_currency[b.currency]
        spent = sp["total"] if b.category == "all" else sp["by_category"].get(b.category, Decimal(0))
        rows.append({
            "id": b.id, "category": b.category,
            "label": "Everything" if b.category == "all" else main_label(b.category, custom),
            "amount": str(b.amount), "currency": b.currency,
            "spent": str(spent.quantize(Q2)),
            "percent": int(spent / b.amount * 100) if b.amount else 0,
            # Spends in currencies we couldn't convert aren't counted; say so.
            "missing_currencies": sorted(sp["skipped"]),
        })
    rows.sort(key=lambda r: (r["category"] != "all", -(r["percent"] or 0)))
    return rows


def upcoming_bills(user, days=30):
    """Repeating expenses you have a share in that are due in the next `days` days."""
    today = timezone.localdate()
    heads = (Expense.objects.filter(shares__user=user, shares__owed_share__gt=0, deleted_at__isnull=True,
                                    next_repeat_date__isnull=False, next_repeat_date__lte=today + timedelta(days=days))
             .select_related("group").prefetch_related("shares").distinct().order_by("next_repeat_date"))
    out = []
    for e in heads:
        mine = next((s.owed_share for s in e.shares.all() if s.user_id == user.pk), Decimal(0))
        out.append({"expense": e.id, "description": e.description, "your_share": str(mine), "currency": e.currency,
                    "due": e.next_repeat_date, "personal": e.is_personal, "group": e.group_id,
                    "group_name": e.group.name if e.group_id else None, "reminder_days": e.bill_reminder_days})
    return out


@api_view(["GET"])
def summary(request):
    start, end = month_bounds(request.query_params.get("month"))
    currency = (request.query_params.get("currency") or Profile.for_user(request.user).default_currency).upper()
    s = spending(request.user, start, end, currency)
    custom = custom_labels(request.user)
    total = s["personal"] + s["shared"]
    inc, inc_skipped = income_total(request.user, start, end, currency)
    by_cat = sorted(s["by_category"].items(), key=lambda kv: -kv[1])
    # Last month, for a simple "vs last month" comparison.
    prev_end = start - timedelta(days=1)
    prev = spending(request.user, prev_end.replace(day=1), prev_end, currency)
    prev_total = prev["personal"] + prev["shared"]
    return Response({
        "month": start.strftime("%Y-%m"),
        "currency": currency,
        "total": str(total.quantize(Q2)),
        "personal": str(s["personal"].quantize(Q2)),
        "shared": str(s["shared"].quantize(Q2)),
        "previous_total": str(prev_total.quantize(Q2)),
        "by_category": [{"category": c, "label": main_label(c, custom), "amount": str(v.quantize(Q2))} for c, v in by_cat],
        "budgets": _budget_rows(request.user, start, end, {"currency": currency, "by_category": s["by_category"],
                                                          "total": total, "skipped": s["skipped"]}, custom),
        "upcoming_bills": upcoming_bills(request.user),
        # Cash flow: money in minus what you spent (your share). Payments between friends aren't either.
        "income": str(inc.quantize(Q2)),
        "net": str((inc - total).quantize(Q2)),
        "skipped_currencies": sorted(s["skipped"] | inc_skipped),
        "rates_as_of": s["as_of"].isoformat() if s["as_of"] else None,
    })


@api_view(["GET", "POST"])
def budgets(request):
    """GET: your budgets. POST: create or change the budget for a category."""
    if request.method == "POST":
        s = BudgetSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        d = s.validated_data
        cur = (d.get("currency") or Profile.for_user(request.user).default_currency).upper()
        b, created = Budget.objects.update_or_create(user=request.user, category=d["category"],
                                                     defaults={"amount": d["amount"], "currency": cur})
        return Response({"id": b.id, "category": b.category, "amount": str(b.amount), "currency": b.currency},
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
    return Response([{"id": b.id, "category": b.category, "amount": str(b.amount), "currency": b.currency}
                     for b in Budget.objects.filter(user=request.user)])


@api_view(["DELETE"])
def delete_budget(request, pk):
    get_object_or_404(Budget, pk=pk, user=request.user).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


# ---------- your own categories ----------

def _own_category_data(c, budgets):
    b = budgets.get(c.key)
    return {"id": c.id, "key": c.key, "name": c.name,
            "budget": {"id": b.id, "amount": str(b.amount), "currency": b.currency} if b else None}


def _clean_name(raw):
    name = " ".join(str(raw or "").split())[:40]
    if not name:
        raise ValidationError({"name": "Give the category a name."})
    return name


@api_view(["GET", "POST"])
def own_categories(request):
    """GET: your own categories (with their budget, if any).
    POST {name, limit?, currency?}: make one, and optionally a monthly limit for it in the same step."""
    budgets = {b.category: b for b in Budget.objects.filter(user=request.user, category__startswith="my/")}
    if request.method == "GET":
        return Response([_own_category_data(c, budgets) for c in UserCategory.objects.filter(user=request.user)])
    name = _clean_name(request.data.get("name"))
    if UserCategory.objects.filter(user=request.user, name__iexact=name).exists():
        raise ValidationError({"name": f'You already have a category called "{name}".'})
    if UserCategory.objects.filter(user=request.user).count() >= 50:
        raise ValidationError({"name": "You can have up to 50 of your own categories."})
    limit = request.data.get("limit")
    if limit not in (None, ""):
        bdata = {"category": "all", "amount": limit}
        if request.data.get("currency"):
            bdata["currency"] = request.data["currency"]
        bs = BudgetSerializer(data=bdata, context={"request": request})
        bs.is_valid(raise_exception=True)  # check the amount before creating anything
    c = UserCategory.objects.create(user=request.user, name=name)
    if limit not in (None, ""):
        cur = (bs.validated_data.get("currency") or Profile.for_user(request.user).default_currency).upper()
        budgets[c.key] = Budget.objects.create(user=request.user, category=c.key, amount=bs.validated_data["amount"], currency=cur)
    return Response(_own_category_data(c, budgets), status=status.HTTP_201_CREATED)


@api_view(["PATCH", "DELETE"])
def own_category_detail(request, pk):
    """PATCH {name}: rename. DELETE: remove it; its expenses move to General and its budget goes."""
    c = get_object_or_404(UserCategory, pk=pk, user=request.user)
    if request.method == "DELETE":
        # Every expense in it (yours, and shared ones you put in it) goes back to General.
        Expense.objects.filter(category=c.key).update(category="general")
        Budget.objects.filter(user=request.user, category=c.key).delete()
        c.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    name = _clean_name(request.data.get("name"))
    if UserCategory.objects.filter(user=request.user, name__iexact=name).exclude(pk=c.pk).exists():
        raise ValidationError({"name": f'You already have a category called "{name}".'})
    c.name = name
    c.save(update_fields=["name"])
    budgets = {b.category: b for b in Budget.objects.filter(user=request.user, category=c.key)}
    return Response(_own_category_data(c, budgets))
