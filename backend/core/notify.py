"""Email notifications for activity, sent after the database change commits.

In-app notifications are the Activity feed itself plus an unread count
(Profile.activity_seen_at). Emails go only to registered people who left
"email me about activity" on, never to the person who did the thing.
"""
import logging
from concurrent.futures import ThreadPoolExecutor

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction

log = logging.getLogger(__name__)

# Things worth an email. Group admin changes and repeats only show in the app.
EMAIL_VERBS = {"expense_added", "expense_updated", "expense_deleted", "payment_added", "comment_added"}

_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="splitly-mail")


def _send(to, subject, body):
    try:
        send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
    except Exception:
        log.exception("Notification email to %s failed", to)


def deliver(to, subject, body):
    """Send now in tests (NOTIFY_SYNC), otherwise in the background after commit."""
    if getattr(settings, "NOTIFY_SYNC", False):
        transaction.on_commit(lambda: _send(to, subject, body))
    else:
        transaction.on_commit(lambda: _pool.submit(_send, to, subject, body))


def email_for_activity(activity, recipients):
    """Queue an email about `activity` to each recipient who wants them."""
    if activity.verb not in EMAIL_VERBS:
        return
    from .models import Profile
    from .services import is_registered

    where = f' in "{activity.group.name}"' if activity.group_id else ""
    link = f"{settings.FRONTEND_URL}/groups/{activity.group_id}" if activity.group_id else f"{settings.FRONTEND_URL}/activity"
    for user in recipients:
        if user.pk == activity.actor_id or not user.email or not is_registered(user):
            continue
        if not Profile.for_user(user).email_notifications:
            continue
        deliver(
            user.email,
            f"Splitly: {activity.text[:80]}",
            f"{activity.text}{where}.\n\nSee it on Splitly: {link}\n\n"
            f"To stop these emails, turn off activity emails in your account: {settings.FRONTEND_URL}/profile\n",
        )
