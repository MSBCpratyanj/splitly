"""Expense change history: a readable snapshot of an expense, and the diff between two snapshots."""
from .categories import label_of

SPLIT_LABELS = {"equal": "Equally", "exact": "Exact amounts", "percent": "Percentages", "shares": "Shares",
                "adjustment": "Adjustment", "itemized": "Itemized"}


def snapshot(expense):
    """The fields people care about, as display strings, so the history reads well later."""
    from .services import display_name

    shares = list(expense.shares.select_related("user").order_by("user_id"))
    payers = [f"{display_name(s.user)} {s.paid_share}" for s in shares if s.paid_share > 0]
    owed = [f"{display_name(s.user)} {s.owed_share}" for s in shares if s.owed_share > 0]
    return {
        "Description": expense.description,
        "Amount": f"{expense.currency} {expense.cost}",
        "Date": expense.date.isoformat() if hasattr(expense.date, "isoformat") else str(expense.date),
        "Category": label_of(expense.category),
        "Notes": expense.notes or "",
        "Split": SPLIT_LABELS.get(expense.split_type, expense.split_type),
        "Paid by": ", ".join(payers),
        "Shares": ", ".join(owed),
        "Repeats": expense.repeat_interval if expense.repeat_interval != "never" else "no",
        "Tags": ", ".join(t for t in (expense.tags or "").split(",") if t),
    }


def diff(old: dict, new: dict):
    return [{"field": k, "old": old.get(k, ""), "new": new.get(k, "")} for k in new if old.get(k) != new.get(k)]
