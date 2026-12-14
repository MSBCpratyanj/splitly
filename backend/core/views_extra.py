"""Round 5 endpoints: reminders, removing friends, whiteboard, spending stats,
notifications, profile photos and Google sign-in."""
import mimetypes
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.decorators import api_view, parser_classes, permission_classes, throttle_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from . import rates, services
from .categories import CATEGORY_TREE, bucket, custom_labels, is_custom, label_of, main_label
from .models import Activity, ExpenseShare, Friendship, Group, GroupMember, Profile, Reminder
from .notify import deliver
from .serializers import MeSerializer, money_map
from .views import AUTH_THROTTLE, _auth_response, _scoped

User = get_user_model()
name_of = services.display_name


# ---------- 14. payment reminders ----------

@api_view(["POST"])
@throttle_classes([_scoped("auth")])
def send_reminder(request):
    """Remind someone who owes you. At most once a day per person."""
    other = get_object_or_404(User, pk=request.data.get("user"))
    if other.pk == request.user.pk:
        raise ValidationError({"detail": "You can't remind yourself."})
    owed = {cur: amt for cur, amt in services.balance_between(request.user, other).items() if amt > 0}
    if not owed:
        raise ValidationError({"detail": f"{name_of(other)} doesn't owe you anything."})
    since = timezone.now() - timedelta(hours=24)
    if Reminder.objects.filter(sender=request.user, recipient=other, created_at__gte=since).exists():
        raise ValidationError({"detail": f"You already reminded {name_of(other)} today. Try again tomorrow."})
    amount = " + ".join(services.money_text(a, c) for c, a in owed.items())
    with transaction.atomic():
        Reminder.objects.create(sender=request.user, recipient=other)
        services.log_activity(request.user, "payment_reminder",
                              f"{name_of(request.user)} reminded {name_of(other)} to pay {amount}", involved=[other])
        if other.email:
            note = (request.data.get("message") or "").strip()[:300]
            deliver(
                other.email,
                f"{name_of(request.user)} sent you a reminder on Splitly",
                f"Hi {name_of(other)},\n\n{name_of(request.user)} is reminding you that you owe them {amount}."
                + (f'\n\nTheir note: "{note}"' if note else "")
                + f"\n\nSee the details and record a payment: {settings.FRONTEND_URL}/friends/{request.user.pk}\n",
            )
    return Response({"detail": f"Reminder sent to {name_of(other)}."}, status=status.HTTP_201_CREATED)


# ---------- 7. remove a friend ----------

@api_view(["DELETE"])
def remove_friend(request, pk):
    other = get_object_or_404(User, pk=pk)
    a, b = sorted([request.user.pk, other.pk])
    friendship = Friendship.objects.filter(user_a_id=a, user_b_id=b).first()
    if not friendship:
        raise NotFound("Not your friend.")
    if services.balance_between(request.user, other):
        raise ValidationError({"detail": f"Settle up with {name_of(other)} before removing them."})
    shared = Group.objects.filter(members=request.user).filter(members=other).values_list("name", flat=True)
    if shared:
        raise ValidationError({"detail": f"You're both in {', '.join(shared)}. Leave or remove them from shared groups first."})
    friendship.delete()
    services.log_activity(request.user, "friend_removed", f"{name_of(request.user)} removed {name_of(other)} from friends")
    return Response(status=status.HTTP_204_NO_CONTENT)


# ---------- 5. group whiteboard ----------

def _whiteboard_data(group):
    return {
        "text": group.whiteboard,
        "version": group.whiteboard_version,
        "updated_at": group.whiteboard_updated_at,
        "updated_by": name_of(group.whiteboard_updated_by) if group.whiteboard_updated_by_id else None,
    }


@api_view(["GET", "PUT"])
def whiteboard(request, pk):
    group = get_object_or_404(Group.objects.filter(members=request.user), pk=pk)
    if request.method == "GET":
        return Response(_whiteboard_data(group))
    text = request.data.get("text")
    if not isinstance(text, str) or len(text) > 10000:
        raise ValidationError({"text": "Notes must be text, up to 10,000 characters."})
    try:
        version = int(request.data.get("version"))
    except (TypeError, ValueError):
        raise ValidationError({"version": "Missing version."})
    # Only save if nobody else saved since this person loaded the notes.
    updated = Group.objects.filter(pk=group.pk, whiteboard_version=version).update(
        whiteboard=text, whiteboard_version=version + 1, whiteboard_updated_at=timezone.now(),
        whiteboard_updated_by=request.user,
    )
    group.refresh_from_db()
    if not updated:
        return Response({"detail": f"{_whiteboard_data(group)['updated_by'] or 'Someone'} changed the notes while you were editing.",
                         "current": _whiteboard_data(group)}, status=status.HTTP_409_CONFLICT)
    services.log_activity(request.user, "whiteboard_updated", f'{name_of(request.user)} updated the notes in "{group.name}"', group=group)
    return Response(_whiteboard_data(group))


# ---------- 6 + 21. spending stats ----------

@api_view(["GET"])
def stats(request):
    """Your share of spending (payments excluded), by month and by category, in one currency."""
    try:
        months = min(max(int(request.query_params.get("months", 12)), 1), 36)
    except ValueError:
        months = 12
    today = timezone.localdate()
    first = today.year * 12 + today.month - 1 - (months - 1)  # month index of the first month shown
    start = today.replace(year=first // 12, month=first % 12 + 1, day=1)
    shares = (ExpenseShare.objects
              .filter(user=request.user, owed_share__gt=0, expense__deleted_at__isnull=True,
                      expense__is_payment=False, expense__date__gte=start)
              .select_related("expense"))
    if request.query_params.get("group"):
        group = get_object_or_404(Group.objects.filter(members=request.user), pk=request.query_params["group"])
        shares = shares.filter(expense__group=group)

    custom = custom_labels(request.user)
    currencies = sorted({s.expense.currency for s in shares})
    target = (request.query_params.get("currency") or Profile.for_user(request.user).default_currency).upper()
    rate_map, as_of = rates.get_rates()

    by_month, by_cat, by_sub = defaultdict(Decimal), defaultdict(Decimal), defaultdict(lambda: defaultdict(Decimal))
    skipped = set()
    for s in shares:
        cur = s.expense.currency
        if cur == target:
            amt = s.owed_share
        elif rate_map and cur in rate_map and target in rate_map:
            amt = s.owed_share / rate_map[cur] * rate_map[target]
        else:
            skipped.add(cur)
            continue
        cat = s.expense.category
        if is_custom(cat) and cat not in custom:
            cat = "other"  # someone else's own category: theirs to name, "Other" for you
        by_month[s.expense.date.strftime("%Y-%m")] += amt
        by_cat[bucket(cat, custom)] += amt
        by_sub[bucket(cat, custom)][cat] += amt

    month_keys, d = [], start
    while d <= today:
        month_keys.append(d.strftime("%Y-%m"))
        d = (d.replace(day=28) + timedelta(days=4)).replace(day=1)
    q = lambda v: str(v.quantize(Decimal("0.01")))  # noqa: E731
    categories = sorted(by_cat.items(), key=lambda kv: -kv[1])
    return Response({
        "currency": target,
        "currencies": currencies,
        "converted": any(c != target for c in currencies) and bool(rate_map),
        "rates_as_of": as_of.isoformat() if as_of else None,
        "skipped_currencies": sorted(skipped),
        "total": q(sum(by_cat.values(), Decimal(0))),
        "by_month": [{"month": m, "amount": q(by_month.get(m, Decimal(0)))} for m in month_keys],
        "by_category": [
            {"category": c, "label": main_label(c, custom), "amount": q(v),
             "children": [{"category": k, "label": label_of(k, custom), "amount": q(a)}
                          for k, a in sorted(by_sub[c].items(), key=lambda kv: -kv[1])]}
            for c, v in categories
        ],
    })


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def categories(request):
    return Response([{"key": k, "label": label, "children": [{"key": f"{k}/{ck}", "label": cl} for ck, cl in kids.items()]}
                     for k, (label, kids) in CATEGORY_TREE.items()])


# ---------- 13. notifications ----------

@api_view(["GET", "POST"])
def notifications(request):
    """GET: unread count. POST: mark everything as read."""
    prof = Profile.for_user(request.user)
    if request.method == "POST":
        prof.activity_seen_at = timezone.now()
        prof.save(update_fields=["activity_seen_at"])
        return Response({"unread": 0})
    qs = Activity.objects.filter(involved=request.user).exclude(actor=request.user)
    if prof.activity_seen_at:
        qs = qs.filter(created_at__gt=prof.activity_seen_at)
    return Response({"unread": min(qs.count(), 99)})


@api_view(["PATCH"])
def notification_settings(request):
    prof = Profile.for_user(request.user)
    if "email_notifications" in request.data:
        prof.email_notifications = bool(request.data["email_notifications"])
        prof.save(update_fields=["email_notifications"])
    return Response(MeSerializer(request.user).data)


# ---------- profile photo ----------

AVATAR_MAX_BYTES = 2 * 1024 * 1024
AVATAR_MAGIC = {"jpg": b"\xff\xd8\xff", "jpeg": b"\xff\xd8\xff", "png": b"\x89PNG\r\n\x1a\n", "webp": b"RIFF"}
AVATAR_SALT = "splitly.avatar"


def avatar_url(user):
    """A signed link, so <img src> works without the login token. Changes whenever the photo does."""
    prof = getattr(user, "profile", None)
    if not prof or not prof.avatar:
        return None
    token = signing.dumps({"u": user.pk, "v": prof.avatar_version}, salt=AVATAR_SALT, compress=True)
    return f"/api/avatars/{token}/"


@api_view(["POST", "DELETE"])
@parser_classes([MultiPartParser])
def my_avatar(request):
    prof = Profile.for_user(request.user)
    old = prof.avatar.name if prof.avatar else None
    if request.method == "DELETE":
        prof.avatar = None
    else:
        f = request.FILES.get("file")
        if not f:
            raise ValidationError({"file": "Choose a photo."})
        ext = f.name.rsplit(".", 1)[-1].lower() if "." in f.name else ""
        if ext not in AVATAR_MAGIC:
            raise ValidationError({"file": "Use a JPG, PNG or WEBP image."})
        if f.size > AVATAR_MAX_BYTES:
            raise ValidationError({"file": "Photos must be 2 MB or smaller."})
        head = f.read(16)
        f.seek(0)
        if not head.startswith(AVATAR_MAGIC[ext]) or (ext == "webp" and head[8:12] != b"WEBP"):
            raise ValidationError({"file": "That file doesn't look like a real image."})
        prof.avatar.save(f.name, f, save=False)
    prof.avatar_version += 1
    prof.save(update_fields=["avatar", "avatar_version"])
    if old and old != (prof.avatar.name if prof.avatar else None):
        prof.avatar.storage.delete(old)
    return Response(MeSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def serve_avatar(request, token):
    try:
        data = signing.loads(token, salt=AVATAR_SALT, max_age=60 * 60 * 24 * 30)
    except signing.BadSignature:
        raise NotFound()
    prof = Profile.objects.filter(user_id=data.get("u")).first()
    if not prof or not prof.avatar or prof.avatar_version != data.get("v") or not prof.avatar.storage.exists(prof.avatar.name):
        raise NotFound()
    resp = FileResponse(prof.avatar.open("rb"), content_type=mimetypes.guess_type(prof.avatar.name)[0] or "application/octet-stream")
    resp["Cache-Control"] = "private, max-age=86400"
    resp["X-Content-Type-Options"] = "nosniff"
    return resp


# ---------- 12. Google sign-in ----------


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def health(request):
    """For the host's health check: the app is up and can reach its database."""
    from django.db import connection

    with connection.cursor() as c:
        c.execute("SELECT 1")
    return Response({"ok": True})


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def auth_config(request):
    """What the login page and the mobile app need to know. google_client_id is null when Google sign-in isn't set up.
    frontend_url lets the app build share links (group invites) that open the website."""
    return Response({"google_client_id": settings.GOOGLE_CLIENT_ID or None, "frontend_url": settings.FRONTEND_URL})


def verify_google_credential(credential):
    """Check a Google ID token. Split out so tests can replace it."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    return id_token.verify_oauth2_token(credential, google_requests.Request(), settings.GOOGLE_CLIENT_ID)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes(AUTH_THROTTLE)
def google_login(request):
    if not settings.GOOGLE_CLIENT_ID:
        raise ValidationError({"detail": "Google sign-in isn't set up on this server."})
    try:
        info = verify_google_credential(request.data.get("credential") or "")
    except Exception:
        raise ValidationError({"detail": "Google sign-in failed. Try again."})
    if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValidationError({"detail": "Google sign-in failed. Try again."})
    if not info.get("email") or not info.get("email_verified"):
        raise ValidationError({"detail": "Your Google account's email isn't verified."})
    email = info["email"].strip().lower()
    user = User.objects.filter(username=email).first()
    created = user is None
    if created:
        user = User(username=email, email=email, first_name=(info.get("given_name") or info.get("name") or email.split("@")[0])[:150],
                    last_name=(info.get("family_name") or "")[:150])
        user.set_unusable_password()
        user.save()
    elif not user.is_active:
        raise PermissionDenied("This account is disabled.")
    prof = Profile.for_user(user)
    if prof.google_sub and prof.google_sub != info.get("sub"):
        raise ValidationError({"detail": "This email is linked to a different Google account."})
    if not prof.google_sub:
        prof.google_sub = str(info.get("sub") or "")[:64]
        prof.save(update_fields=["google_sub"])
    return _auth_response(user, status.HTTP_201_CREATED if created else status.HTTP_200_OK)


# ---------- round 6: change history ----------

def _visible_expenses(user):
    from .models import Expense

    return Expense.objects.filter(Q(group__members=user) | Q(shares__user=user)).distinct()


@api_view(["GET"])
def expense_history(request, pk):
    expense = get_object_or_404(_visible_expenses(request.user), pk=pk)
    return Response([
        {"id": r.id, "action": r.action, "user": name_of(r.user) if r.user else "Splitly",
         "changes": r.changes, "created_at": r.created_at}
        for r in expense.revisions.select_related("user")
    ])


# ---------- round 6: smart category ----------

KEYWORDS = {
    "food/takeaway": ["zomato", "swiggy", "takeaway", "delivery", "dominos", "domino's"],
    "food/groceries": ["grocery", "groceries", "bigbasket", "blinkit", "zepto", "dmart", "instamart", "vegetables", "veggies", "fruits", "milk", "supermarket"],
    "food/drinks": ["beer", "wine", "bar", "pub", "drinks", "whisky", "vodka"],
    "food/dining": ["dinner", "lunch", "breakfast", "brunch", "restaurant", "cafe", "coffee", "pizza", "biryani", "dosa", "chai", "meal", "food"],
    "transport/taxi": ["uber", "ola", "rapido", "taxi", "cab", "auto", "rickshaw"],
    "transport/fuel": ["petrol", "diesel", "fuel", "cng"],
    "transport/parking": ["parking", "toll", "fastag"],
    "transport/public": ["metro", "bus", "train", "irctc", "railway", "local"],
    "travel/flights": ["flight", "flights", "indigo", "airline", "airport", "vistara", "akasa"],
    "travel/hotel": ["hotel", "airbnb", "oyo", "hostel", "resort", "homestay", "stay"],
    "travel/activities": ["trek", "tour", "safari", "scuba", "rafting", "sightseeing"],
    "home/rent": ["rent", "deposit", "brokerage"],
    "home/household": ["cleaning", "detergent", "household", "toiletries", "maid"],
    "home/furniture": ["furniture", "ikea", "sofa", "mattress"],
    "home/maintenance": ["plumber", "electrician", "repair", "maintenance", "carpenter"],
    "utilities/electricity": ["electricity", "power", "bescom", "tneb", "msedcl"],
    "utilities/internet": ["wifi", "wi-fi", "internet", "broadband", "fiber", "fibre"],
    "utilities/water": ["water", "bisleri", "can"],
    "utilities/gas": ["gas", "lpg", "cylinder"],
    "utilities/phone": ["mobile", "recharge", "phone", "postpaid", "prepaid"],
    "entertainment/movies": ["movie", "movies", "pvr", "inox", "cinema", "film"],
    "entertainment/subscriptions": ["netflix", "spotify", "prime", "hotstar", "youtube", "subscription"],
    "entertainment/events": ["concert", "tickets", "ticket", "show", "match", "event"],
    "entertainment/games": ["game", "games", "bowling", "arcade"],
    "health/medical": ["doctor", "pharmacy", "medicine", "medicines", "hospital", "clinic", "apollo"],
    "health/fitness": ["gym", "yoga", "fitness"],
    "shopping/clothes": ["clothes", "shirt", "shoes", "jeans", "dress", "myntra"],
    "shopping/electronics": ["phone case", "charger", "laptop", "headphones", "electronics"],
    "shopping/gifts": ["gift", "gifts", "present", "birthday"],
    "shopping": ["amazon", "flipkart", "shopping", "mall"],
}
_WORD_TO_CAT = {w: cat for cat, words in KEYWORDS.items() for w in words}


def _words(text):
    import re

    return [w for w in re.findall(r"[a-z0-9']+", text.lower()) if len(w) >= 3 or w in ("ola", "gas", "bar", "pub")]


def category_history(user):
    """(description, category) of your recent expenses, for guess_category. One query; reuse it for many guesses."""
    from .models import Expense

    return list(Expense.objects.filter(shares__user=user, is_payment=False, deleted_at__isnull=True)
                .exclude(category="general").order_by("-created_at").values_list("description", "category")[:500])


def guess_category(text, history):
    """Guess a category: your own past choices first, then common keywords. Returns (category, source)."""
    from collections import Counter

    text = (text or "").strip()
    if len(text) < 2:
        return None, None
    norm = text.lower()
    exact = Counter(c for d, c in history if d.strip().lower() == norm)
    if exact:
        return exact.most_common(1)[0][0], "history"
    words = set(_words(text))
    overlap = Counter(c for d, c in history if words & set(_words(d)))
    if overlap:
        return overlap.most_common(1)[0][0], "history"
    for w in _words(text):
        if w in _WORD_TO_CAT:
            return _WORD_TO_CAT[w], "keyword"
    return None, None


@api_view(["GET"])
def suggest_category(request):
    history = category_history(request.user)
    # Suggest your own categories, never someone else's (you'd only see them as "Other").
    mine = custom_labels(request.user)
    history = [(d, c) for d, c in history if not is_custom(c) or c in mine]
    cat, source = guess_category(request.query_params.get("q") or "", history)
    return Response({"category": cat, "source": source})


# ---------- round 6: monthly bills ----------

def _allocate_payments(group, bills):
    """For this month's bill copies, how much each person has paid back to the payer.

    Payments from a person to the bill's payer, on or after the bill date, are matched
    to that person's bills oldest first.
    """
    from .models import Expense

    payments = defaultdict(list)  # (from, to) -> [[date, remaining]]
    for p in (Expense.objects.filter(group=group, is_payment=True, deleted_at__isnull=True)
              .prefetch_related("shares").order_by("date", "id")):
        frm = next((s.user_id for s in p.shares.all() if s.paid_share > 0), None)
        to = next((s.user_id for s in p.shares.all() if s.owed_share > 0), None)
        if frm and to:
            payments[(frm, to)].append([p.date, p.cost])
    status_by_bill = {}
    for bill in sorted(bills, key=lambda b: (b.date, b.id)):
        payers = [s for s in bill.shares.all() if s.paid_share > 0]
        rows = []
        for s in bill.shares.all():
            if s.owed_share <= 0:
                continue
            if len(payers) != 1 or s.user_id == payers[0].user_id:
                rows.append({"user": s.user_id, "share": str(s.owed_share), "paid": str(s.owed_share), "status": "payer" if payers and s.user_id == payers[0].user_id else "n/a"})
                continue
            need, got = s.owed_share, Decimal(0)
            for pay in payments[(s.user_id, payers[0].user_id)]:
                if pay[0] >= bill.date and pay[1] > 0 and got < need:
                    take = min(pay[1], need - got)
                    pay[1] -= take
                    got += take
            rows.append({"user": s.user_id, "share": str(s.owed_share), "paid": str(got),
                         "status": "paid" if got >= need else ("partly" if got > 0 else "unpaid")})
        status_by_bill[bill.id] = {"payer": payers[0].user_id if len(payers) == 1 else None, "people": rows}
    return status_by_bill


@api_view(["GET"])
def group_bills(request, pk):
    """Repeating bills in a group: when each is next due, and who has paid this month's copy."""
    from .models import Expense

    group = get_object_or_404(Group.objects.filter(members=request.user), pk=pk)
    today = timezone.localdate()
    heads = list(Expense.objects.filter(group=group, deleted_at__isnull=True, next_repeat_date__isnull=False)
                 .prefetch_related("shares__user").order_by("next_repeat_date"))
    month_start = today.replace(day=1)
    this_month = {}
    for h in heads:
        copies = Expense.objects.filter(group=group, deleted_at__isnull=True, date__gte=month_start, date__lte=today)
        copies = copies.filter(series_key=h.series_key) if h.series_key else copies.filter(pk=h.pk)
        latest = copies.prefetch_related("shares").order_by("-date", "-id").first()
        if latest:
            this_month[h.id] = latest
    statuses = _allocate_payments(group, list(this_month.values()))
    names = {u.pk: name_of(u) for u in group.members.all()}
    out = []
    for h in heads:
        mine = next((s.owed_share for s in h.shares.all() if s.user_id == request.user.pk), Decimal(0))
        latest = this_month.get(h.id)
        st = statuses.get(latest.id) if latest else None
        out.append({
            "id": h.id, "description": h.description, "cost": str(h.cost), "currency": h.currency,
            "repeat_interval": h.repeat_interval, "next_due": h.next_repeat_date, "reminder_days": h.bill_reminder_days,
            "your_share": str(mine),
            "this_month": None if not latest else {
                "expense": latest.id, "date": latest.date, "payer": st["payer"],
                "people": [{**p, "name": names.get(p["user"], "?")} for p in st["people"]],
            },
        })
    return Response(out)


@api_view(["PUT"])
def bill_reminder(request, pk):
    """Turn the "remind everyone N days before" setting on or off for a repeating bill."""
    expense = get_object_or_404(_visible_expenses(request.user).filter(next_repeat_date__isnull=False), pk=pk)
    days = request.data.get("days")
    if days in (None, "", 0, "0"):
        expense.bill_reminder_days = None
    else:
        try:
            days = int(days)
        except (TypeError, ValueError):
            raise ValidationError({"days": "Choose between 1 and 14 days."})
        if not 1 <= days <= 14:
            raise ValidationError({"days": "Choose between 1 and 14 days."})
        expense.bill_reminder_days = days
    expense.bill_reminded_for = None
    expense.save(update_fields=["bill_reminder_days", "bill_reminded_for"])
    return Response({"id": expense.id, "reminder_days": expense.bill_reminder_days})
