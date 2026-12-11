"""Exchange rates (ECB reference rates, EUR based) cached in the database.

Converted amounts are estimates for display only. Balances themselves always
stay in the currency the expense was entered in.
"""
import json
import logging
import urllib.request
from datetime import date, timedelta
from decimal import Decimal

from django.conf import settings
from django.utils import timezone

from .models import ExchangeRate
from .splits import ZERO, to_money

log = logging.getLogger(__name__)

RETRY_AFTER = timedelta(minutes=10)
_last_failure = None  # don't hammer the rate service (or slow every request) while it's down


def refresh_rates(force=False, timeout=30):
    """Fetch rates if the cache is older than EXCHANGE_RATES_MAX_AGE_HOURS. Returns True if fetched.

    Called by the background job only: the free rate service can take 20+ seconds,
    so page requests never wait for it (see get_rates).
    """
    newest = ExchangeRate.objects.order_by("-fetched_at").first()
    max_age = timedelta(hours=settings.EXCHANGE_RATES_MAX_AGE_HOURS)
    if not force and newest and timezone.now() - newest.fetched_at < max_age:
        return False
    global _last_failure
    if not force and _last_failure and timezone.now() - _last_failure < RETRY_AFTER:
        return False
    try:
        req = urllib.request.Request(settings.EXCHANGE_RATES_URL, headers={"User-Agent": "Splitly/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.load(resp)
        as_of = date.fromisoformat(data["date"])
        rows = {"EUR": Decimal(1)} | {k: Decimal(str(v)) for k, v in data["rates"].items()}
    except Exception as e:  # network down, bad JSON...: keep using the cached rates
        log.warning("Could not refresh exchange rates: %s", e)
        _last_failure = timezone.now()
        return False
    _last_failure = None
    for cur, rate in rows.items():
        ExchangeRate.objects.update_or_create(currency=cur, defaults={"rate": rate, "as_of": as_of})
    return True


def have_fresh_rates():
    newest = ExchangeRate.objects.order_by("-fetched_at").first()
    return bool(newest and timezone.now() - newest.fetched_at < timedelta(hours=settings.EXCHANGE_RATES_MAX_AGE_HOURS))


def get_rates():
    """Cached {currency: rate vs EUR} and their date (None if never loaded). Never touches the network."""
    rows = list(ExchangeRate.objects.all())
    return {r.currency: r.rate for r in rows}, (max((r.as_of for r in rows), default=None))


def convert_map(amounts: dict, to_currency: str, rates=None):
    """Sum a {currency: amount} map into one currency.

    Returns (total, missing) where missing lists currencies we have no rate for.
    """
    if rates is None:
        rates, _ = get_rates()
    total, missing = ZERO, []
    for cur, amount in amounts.items():
        amount = Decimal(str(amount))
        if cur == to_currency:
            total += amount
        elif cur in rates and to_currency in rates:
            total += amount / rates[cur] * rates[to_currency]
        else:
            missing.append(cur)
    return to_money(total), sorted(missing)


def converted_block(amounts: dict, to_currency: str, rates, as_of):
    """API shape for a converted balance. None when there's nothing to convert."""
    if not amounts or set(amounts) == {to_currency}:
        return None
    if not rates:  # rates not loaded yet (background job hasn't succeeded)
        return {"currency": to_currency, "amount": None, "missing": sorted(amounts), "as_of": None}
    total, missing = convert_map(amounts, to_currency, rates)
    return {"currency": to_currency, "amount": str(total), "missing": missing, "as_of": as_of.isoformat() if as_of else None}
