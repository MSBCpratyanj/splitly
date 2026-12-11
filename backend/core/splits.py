"""Split and debt-simplification math.

Pure functions, no Django imports, so they are easy to unit test.
All money is Decimal with 2 decimal places. Never use float for money.
"""
from __future__ import annotations

from decimal import ROUND_FLOOR, ROUND_HALF_UP, Decimal
from typing import Hashable, Iterable, Mapping

CENT = Decimal("0.01")
ZERO = Decimal("0.00")

SPLIT_EQUAL = "equal"
SPLIT_EXACT = "exact"
SPLIT_PERCENT = "percent"
SPLIT_SHARES = "shares"
SPLIT_ADJUSTMENT = "adjustment"
SPLIT_ITEMIZED = "itemized"
SPLIT_TYPES = (SPLIT_EQUAL, SPLIT_EXACT, SPLIT_PERCENT, SPLIT_SHARES, SPLIT_ADJUSTMENT, SPLIT_ITEMIZED)


class SplitError(ValueError):
    """Raised when split input cannot produce a valid split."""


def to_money(value) -> Decimal:
    """Round any number-like value to cents (half up)."""
    return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


def divide_by_weight(total, weights: Mapping[Hashable, Decimal]) -> dict:
    """Split `total` by weight using the largest-remainder (Hamilton) method.

    The result always sums exactly to `total` (rounded to cents).
    Leftover cents go to the people with the largest fractional remainder;
    ties are broken by sorted key so the result is deterministic.
    """
    total = to_money(total)
    weights = {k: Decimal(str(w)) for k, w in weights.items()}
    if any(w < 0 for w in weights.values()):
        raise SplitError("Weights cannot be negative.")
    weight_sum = sum(weights.values(), Decimal(0))
    if weight_sum == 0:
        raise SplitError("At least one person must have a share.")

    floored: dict = {}
    remainders: dict = {}
    for key, weight in weights.items():
        raw = weight / weight_sum * total
        base = raw.quantize(CENT, rounding=ROUND_FLOOR)
        floored[key] = base
        remainders[key] = raw - base

    leftover = total - sum(floored.values(), ZERO)
    # Only people with a non-zero weight may receive extra cents.
    order = sorted(
        (k for k in weights if weights[k] > 0),
        key=lambda k: (-remainders[k], str(k)),
    )
    step = CENT if leftover >= 0 else -CENT
    i = 0
    while leftover != 0:
        key = order[i % len(order)]
        floored[key] += step
        leftover -= step
        i += 1
    return floored


def compute_owed_shares(split_type: str, total, values: Mapping[Hashable, object]) -> dict:
    """Return {person: owed_share} for one expense.

    values meaning per split type:
      equal       - people to include (value ignored)
      exact       - the amount each person owes; must add up to total
      percent     - percent each person owes; must add up to 100
      shares      - share count per person (e.g. 2 and 1)
      adjustment  - extra amount per person; the rest is split equally
    """
    total = to_money(total)
    if total <= 0:
        raise SplitError("Amount must be more than 0.")
    if not values:
        raise SplitError("Choose at least one person to split with.")

    if split_type == SPLIT_EQUAL:
        return divide_by_weight(total, {k: Decimal(1) for k in values})

    if split_type == SPLIT_EXACT:
        owed = {k: to_money(v or 0) for k, v in values.items()}
        if any(v < 0 for v in owed.values()):
            raise SplitError("Amounts cannot be negative.")
        diff = total - sum(owed.values(), ZERO)
        if diff != 0:
            raise SplitError(f"Amounts must add up to {total}; {abs(diff)} {'left' if diff > 0 else 'over'}.")
        return owed

    if split_type == SPLIT_PERCENT:
        pcts = {k: Decimal(str(v or 0)) for k, v in values.items()}
        pct_sum = sum(pcts.values(), Decimal(0))
        if abs(pct_sum - 100) > Decimal("0.001"):
            raise SplitError(f"Percentages must add up to 100; they add up to {pct_sum.normalize():f}.")
        return divide_by_weight(total, pcts)

    if split_type == SPLIT_SHARES:
        return divide_by_weight(total, {k: Decimal(str(v or 0)) for k, v in values.items()})

    if split_type == SPLIT_ADJUSTMENT:
        adjust = {k: to_money(v or 0) for k, v in values.items()}
        rest = total - sum(adjust.values(), ZERO)
        if rest < 0:
            raise SplitError("Adjustments are more than the total.")
        equal = divide_by_weight(rest, {k: Decimal(1) for k in values}) if rest > 0 else {k: ZERO for k in values}
        return {k: equal[k] + adjust[k] for k in values}

    raise SplitError(f"Unknown split type '{split_type}'.")


def compute_itemized(total, items) -> dict:
    """Split an itemized bill. items: iterable of (price, [people]).

    Each item is shared equally by its people. Whatever is left between the
    items and the total (tax, tip, or a discount if negative) is shared in
    proportion to each person's item subtotal. Always sums exactly to total.
    """
    total = to_money(total)
    if total <= 0:
        raise SplitError("Amount must be more than 0.")
    items = list(items)
    if not items:
        raise SplitError("Add at least one item.")
    owed: dict = {}
    for price, people in items:
        price = to_money(price)
        if price <= 0:
            raise SplitError("Every item needs a price above 0.")
        if not people:
            raise SplitError("Every item needs at least one person.")
        for person, part in divide_by_weight(price, {p: Decimal(1) for p in people}).items():
            owed[person] = owed.get(person, ZERO) + part
    subtotal = sum(owed.values(), ZERO)
    extra = total - subtotal
    if extra < 0 and -extra >= subtotal:
        raise SplitError("The discount is bigger than the items.")
    if extra != 0:
        spread = divide_by_weight(abs(extra), owed)
        sign = 1 if extra > 0 else -1
        owed = {k: owed[k] + sign * spread[k] for k in owed}
    return owed


def net_balances(shares: Iterable[tuple]) -> dict:
    """shares: iterable of (person, paid, owed). Returns {person: paid - owed}."""
    nets: dict = {}
    for person, paid, owed in shares:
        nets[person] = nets.get(person, ZERO) + to_money(paid) - to_money(owed)
    return nets


def simplify_debts(nets: Mapping[Hashable, Decimal]) -> list[tuple]:
    """Turn net balances into a short list of (from, to, amount) payments.

    Greedy: repeatedly settle the biggest debtor against the biggest creditor.
    Uses at most n-1 payments. Positive net = is owed money.
    """
    creditors = {k: to_money(v) for k, v in nets.items() if to_money(v) > 0}
    debtors = {k: -to_money(v) for k, v in nets.items() if to_money(v) < 0}
    payments = []
    while creditors and debtors:
        c = max(creditors, key=lambda k: (creditors[k], str(k)))
        d = max(debtors, key=lambda k: (debtors[k], str(k)))
        amount = min(creditors[c], debtors[d])
        payments.append((d, c, amount))
        creditors[c] -= amount
        debtors[d] -= amount
        if creditors[c] == 0:
            del creditors[c]
        if debtors[d] == 0:
            del debtors[d]
    return payments
