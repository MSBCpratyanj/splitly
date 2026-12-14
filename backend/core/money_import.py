"""Splitly Money phase 2: statement import (review before anything is added), income,
and turning a personal expense into a shared one."""
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, parser_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response

from . import services
from .categories import category_choices
from .categories import is_custom, owns_custom
from .models import INCOME_CATEGORIES, Expense, ImportedRow, Income, Profile, StatementImport
from .money import month_bounds
from .serializers import tags_from_text, tags_to_text
from .statements import StatementError, parse_statement
from .views_extra import category_history, guess_category

VALID_CATEGORIES = {k for k, _ in category_choices()}
INCOME_KEYS = {k for k, _ in INCOME_CATEGORIES}


def guess_income_category(text):
    t = text.lower()
    if any(w in t for w in ("salary", "sal ", "payroll", "stipend")):
        return "salary"
    if any(w in t for w in ("refund", "cashback", "reversal", "rev ")):
        return "refund"
    if any(w in t for w in ("interest", "int.pd", "int pd", "dividend")):
        return "interest"
    if any(w in t for w in ("upi", "imps", "neft")):
        return "transfer"
    return "other"


def _row_data(r):
    return {
        "id": r.id, "date": r.date, "description": r.description, "merchant": r.merchant, "amount": str(r.amount),
        "direction": r.direction, "suggested_category": r.suggested_category, "duplicate_of": r.duplicate_of or None,
        "status": r.status, "expense": r.expense_id, "income": r.income_id,
    }


def _statement_data(st, rows=True):
    counts = {s: 0 for s, _ in ImportedRow.STATUSES}
    for row in st.rows.values("status").annotate(n=Count("id")):
        counts[row["status"]] = row["n"]
    data = {"id": st.id, "filename": st.filename, "currency": st.currency, "created_at": st.created_at,
            "skipped_lines": st.skipped_lines, "counts": counts}
    if rows:
        data["rows"] = [_row_data(r) for r in st.rows.all()]
    return data


def _find_duplicate(user, row, statement):
    """Explain why this transaction might already be recorded, or ''."""
    earlier = (ImportedRow.objects.filter(user=user, fingerprint=row.fingerprint).exclude(statement=statement)
               .select_related("statement").first())
    if earlier:
        return f"Already in {earlier.statement.filename}, imported {earlier.statement.created_at:%d %b}"
    near = (row.date - timedelta(days=1), row.date + timedelta(days=1))
    if row.direction == "debit":
        e = (Expense.objects.filter(shares__user=user, shares__paid_share=row.amount, deleted_at__isnull=True,
                                    is_payment=False, date__range=near).first())
        if e:
            return f'Looks like "{e.description}" you already added'
    else:
        i = Income.objects.filter(user=user, amount=row.amount, date__range=near).first()
        if i:
            return f'Looks like income "{i.description}" you already added'
    return ""


@api_view(["GET", "POST"])
@parser_classes([MultiPartParser, JSONParser])
def imports(request):
    """GET: your statements. POST (multipart: file, currency): read a CSV and stage its rows for review."""
    if request.method == "GET":
        return Response([_statement_data(s, rows=False) for s in StatementImport.objects.filter(user=request.user)[:50]])
    f = request.FILES.get("file")
    if not f:
        raise ValidationError({"file": "Choose a CSV file exported from your bank or card."})
    if not f.name.lower().endswith((".csv", ".txt")):
        raise ValidationError({"file": "Use the CSV export from your bank (PDF import isn't supported yet)."})
    try:
        parsed, skipped = parse_statement(f.read(2 * 1024 * 1024 + 1))
    except StatementError as e:
        raise ValidationError({"file": str(e)})
    currency = (request.data.get("currency") or Profile.for_user(request.user).default_currency).upper()[:3]
    history = category_history(request.user)
    with transaction.atomic():
        st = StatementImport.objects.create(user=request.user, filename=f.name[:200], currency=currency, skipped_lines=skipped)
        for pos, row in enumerate(parsed):
            cat = guess_category(row.merchant, history)[0] or guess_category(row.description, history)[0] or "general"
            ImportedRow.objects.create(
                statement=st, user=request.user, position=pos, date=row.date, description=row.description,
                merchant=row.merchant, amount=row.amount, direction=row.direction, fingerprint=row.fingerprint,
                suggested_category=cat if row.direction == "debit" else guess_income_category(row.description),
                duplicate_of=_find_duplicate(request.user, row, st)[:200],
            )
    return Response(_statement_data(st), status=status.HTTP_201_CREATED)


@api_view(["GET", "DELETE"])
def import_detail(request, pk):
    st = get_object_or_404(StatementImport, pk=pk, user=request.user)
    if request.method == "DELETE":
        st.delete()  # expenses and income already added stay
        return Response(status=status.HTTP_204_NO_CONTENT)
    return Response(_statement_data(st))


class ApplyRow(serializers.Serializer):
    id = serializers.IntegerField()
    action = serializers.ChoiceField(choices=["personal", "income", "skip"])
    category = serializers.CharField(max_length=40, required=False, allow_blank=True)
    description = serializers.CharField(max_length=200, required=False, allow_blank=True)
    tags = serializers.ListField(child=serializers.CharField(max_length=30), required=False, default=list, max_length=10)


@api_view(["POST"])
def apply_import(request, pk):
    """Add the reviewed rows: debits as personal expenses, credits as income, or skip them."""
    st = get_object_or_404(StatementImport, pk=pk, user=request.user)
    s = ApplyRow(data=request.data.get("rows") or [], many=True)
    s.is_valid(raise_exception=True)
    rows = {r.id: r for r in st.rows.filter(status="pending")}
    added = {"personal": 0, "income": 0, "skip": 0}
    with transaction.atomic():
        for item in s.validated_data:
            row = rows.get(item["id"])
            if not row:
                continue  # not in this statement, or already handled
            action = item["action"]
            desc = (item.get("description") or row.merchant).strip()[:200] or "Bank transaction"
            tags = tags_to_text(item.get("tags") or [])
            if action == "personal":
                if row.direction != "debit":
                    raise ValidationError({"rows": f"{row.merchant}: money coming in can't be a personal expense."})
                cat = item.get("category") or row.suggested_category or "general"
                if cat not in VALID_CATEGORIES and not (is_custom(cat) and owns_custom(request.user, cat)):
                    cat = "general"
                exp = Expense.objects.create(
                    description=desc, cost=row.amount, currency=st.currency, date=row.date, category=cat,
                    notes=f"Imported from {st.filename}: {row.description}"[:1000], is_personal=True, tags=tags,
                    created_by=request.user, split_type="equal",
                )
                services.save_expense_shares(exp, {request.user.pk: row.amount}, {request.user.pk: row.amount}, {})
                services.log_revision(exp, request.user, "created")
                row.status, row.expense = "personal", exp
            elif action == "income":
                if row.direction != "credit":
                    raise ValidationError({"rows": f"{row.merchant}: money going out can't be income."})
                cat = item.get("category") or row.suggested_category or "other"
                inc = Income.objects.create(
                    user=request.user, description=desc, amount=row.amount, currency=st.currency, date=row.date,
                    category=cat if cat in INCOME_KEYS else "other", tags=tags,
                    notes=f"Imported from {st.filename}: {row.description}"[:1000],
                )
                row.status, row.income = "income", inc
            else:
                row.status = "skipped"
            row.save(update_fields=["status", "expense", "income"])
            added[action] += 1
        if added["personal"] or added["income"]:
            services.log_activity(request.user, "expense_added",
                                  f"{services.display_name(request.user)} imported {added['personal']} expenses and "
                                  f"{added['income']} income entries from {st.filename}")
    return Response({**_statement_data(st), "added": added})


@api_view(["POST"])
def link_row(request, pk):
    """The row was split with others: link it to the group/friend expense just created."""
    row = get_object_or_404(ImportedRow, pk=pk, user=request.user)
    if row.status != "pending":
        raise ValidationError({"detail": "This transaction was already handled."})
    exp = get_object_or_404(Expense.objects.filter(Q(group__members=request.user) | Q(shares__user=request.user)).distinct(),
                            pk=request.data.get("expense"))
    row.status, row.expense = "shared", exp
    row.save(update_fields=["status", "expense"])
    return Response(_row_data(row))


# ---------- income ----------

class IncomeSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=200)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.RegexField(r"^[A-Za-z]{3}$", required=False)
    date = serializers.DateField()
    category = serializers.ChoiceField(choices=[k for k, _ in INCOME_CATEGORIES], default="other")
    notes = serializers.CharField(allow_blank=True, required=False, default="")
    tags = serializers.ListField(child=serializers.CharField(max_length=30), required=False, default=list, max_length=10)


def _income_data(i):
    return {"id": i.id, "description": i.description, "amount": str(i.amount), "currency": i.currency, "date": i.date,
            "category": i.category, "category_label": dict(INCOME_CATEGORIES).get(i.category, "Other"),
            "notes": i.notes, "tags": tags_from_text(i.tags)}


@api_view(["GET", "POST"])
def income_list(request):
    if request.method == "POST":
        s = IncomeSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        inc = Income.objects.create(user=request.user, description=d["description"], amount=d["amount"],
                                    currency=(d.get("currency") or Profile.for_user(request.user).default_currency).upper(),
                                    date=d["date"], category=d["category"], notes=d["notes"], tags=tags_to_text(d["tags"]))
        return Response(_income_data(inc), status=status.HTTP_201_CREATED)
    qs = Income.objects.filter(user=request.user)
    if request.query_params.get("month"):
        start, end = month_bounds(request.query_params["month"])
        qs = qs.filter(date__range=(start, end))
    return Response([_income_data(i) for i in qs[:500]])


@api_view(["GET", "PUT", "DELETE"])
def income_detail(request, pk):
    inc = get_object_or_404(Income, pk=pk, user=request.user)
    if request.method == "GET":
        return Response(_income_data(inc))
    if request.method == "DELETE":
        inc.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    s = IncomeSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    d = s.validated_data
    for k in ("description", "amount", "date", "category", "notes"):
        setattr(inc, k, d[k])
    inc.currency = (d.get("currency") or inc.currency).upper()
    inc.tags = tags_to_text(d["tags"])
    inc.save()
    return Response(_income_data(inc))


# ---------- "Was this shared?" ----------

@api_view(["POST"])
def convert_to_shared(request, pk):
    """After the person re-created a personal expense as a shared one: remove the personal copy
    (soft delete, can be restored) and point any imported statement row at the shared expense."""
    personal = get_object_or_404(Expense, pk=pk, is_personal=True, shares__user=request.user, deleted_at__isnull=True)
    shared = get_object_or_404(Expense.objects.filter(is_personal=False).filter(
        Q(group__members=request.user) | Q(shares__user=request.user)).distinct(), pk=request.data.get("expense"))
    with transaction.atomic():
        personal.deleted_at = timezone.now()
        personal.save(update_fields=["deleted_at"])
        services.log_revision(personal, request.user, "deleted",
                              [{"field": "Moved to", "old": "Personal", "new": f'Shared: "{shared.description}"'}])
        ImportedRow.objects.filter(user=request.user, expense=personal).update(status="shared", expense=shared)
    return Response({"personal": personal.id, "shared": shared.id})

