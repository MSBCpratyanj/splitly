"""Emails: invites, password reset, magic login links.

Links always point at settings.FRONTEND_URL. Tokens are Django's signed,
expiring tokens; nothing secret is stored in the database.
"""
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth.tokens import PasswordResetTokenGenerator, default_token_generator
from django.core import signing
from django.core.mail import send_mail
from django.utils.encoding import force_bytes
from django.utils.http import base36_to_int, urlsafe_base64_decode, urlsafe_base64_encode

from .services import display_name

INVITE_SALT = "splitly.invite"


class MagicLinkTokenGenerator(PasswordResetTokenGenerator):
    """Like a password-reset token, but a different salt, 15-minute life,
    and it stops working once the user logs in (last_login changes)."""

    key_salt = "splitly.magic-login"

    def _make_hash_value(self, user, timestamp):
        # Unlike Django's default, keep microseconds: logging in (even within the
        # same second) changes last_login, so the link can only be used once.
        login = user.last_login.isoformat() if user.last_login else ""
        return f"{user.pk}{user.password}{login}{timestamp}{user.email}"

    def check_token(self, user, token):
        if not super().check_token(user, token):
            return False
        try:
            ts = base36_to_int(token.split("-")[0])
        except ValueError:
            return False
        return self._num_seconds(self._now()) - ts <= settings.MAGIC_LINK_TIMEOUT


magic_token_generator = MagicLinkTokenGenerator()


def _uid(user):
    return urlsafe_base64_encode(force_bytes(user.pk))


def user_from_uid(uid):
    from django.contrib.auth import get_user_model

    try:
        pk = int(urlsafe_base64_decode(uid).decode())
    except (TypeError, ValueError, OverflowError, UnicodeDecodeError):
        return None
    return get_user_model().objects.filter(pk=pk, is_active=True).first()


def _link(path, **params):
    return f"{settings.FRONTEND_URL}{path}?{urlencode(params)}"


def _send(to, subject, body):
    send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)


# ---------- invites ----------

def make_invite_token(email):
    return signing.dumps({"email": email.lower()}, salt=INVITE_SALT)


def read_invite_token(token, max_age=60 * 60 * 24 * 30):
    try:
        return signing.loads(token, salt=INVITE_SALT, max_age=max_age)["email"]
    except (signing.BadSignature, KeyError, TypeError):
        return None


def send_invite(inviter, user, group=None):
    """Tell someone without an account that they were added. The link pre-fills sign-up."""
    from .services import is_registered

    if is_registered(user) or not user.email:
        return
    where = f'the group "{group.name}"' if group else "their friends"
    link = _link("/register", invite=make_invite_token(user.email))
    _send(
        user.email,
        f"{display_name(inviter)} added you on Splitly",
        f"Hi {display_name(user)},\n\n{display_name(inviter)} added you to {where} on Splitly, "
        f"an app for sharing bills.\n\nCreate your account to see what you owe and are owed:\n{link}\n\n"
        "If you don't know this person, you can ignore this email.\n",
    )


def send_claim_link(user):
    """Someone tried to sign up with an invited person's email. Only the inbox owner can finish it."""
    link = _link("/register", invite=make_invite_token(user.email))
    _send(
        user.email,
        "Finish setting up your Splitly account",
        f"Hi {display_name(user)},\n\nSomeone (hopefully you) tried to create a Splitly account with this email. "
        f"Friends already added you, so your expenses are waiting.\n\nFinish creating your account here:\n{link}\n\n"
        "If this wasn't you, ignore this email. Nobody can use your account without this link.\n",
    )


# ---------- password reset ----------

def send_password_reset(user):
    link = _link("/reset-password", uid=_uid(user), token=default_token_generator.make_token(user))
    hours = settings.PASSWORD_RESET_TIMEOUT // 3600
    _send(
        user.email,
        "Reset your Splitly password",
        f"Hi {display_name(user)},\n\nUse this link to choose a new password. It works once, for {hours} hours:\n"
        f"{link}\n\nIf you didn't ask for this, ignore this email; your password won't change.\n",
    )


def check_reset_token(uid, token):
    user = user_from_uid(uid)
    if user and default_token_generator.check_token(user, token):
        return user
    return None


# ---------- magic login ----------

def send_magic_link(user):
    link = _link("/magic-login", uid=_uid(user), token=magic_token_generator.make_token(user))
    minutes = settings.MAGIC_LINK_TIMEOUT // 60
    _send(
        user.email,
        "Your Splitly login link",
        f"Hi {display_name(user)},\n\nClick to log in to Splitly. The link works once, for {minutes} minutes:\n"
        f"{link}\n\nIf you didn't ask for this, ignore this email.\n",
    )


def check_magic_token(uid, token):
    user = user_from_uid(uid)
    if user and magic_token_generator.check_token(user, token):
        return user
    return None
