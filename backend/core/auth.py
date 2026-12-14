"""Login tokens, one per device (see models.AuthToken). Sent as "Authorization: Token <key>", like before."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.authentication import TokenAuthentication

from .models import AuthToken


class DeviceTokenAuthentication(TokenAuthentication):
    model = AuthToken

    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)
        # Note when a device was last used (at most once an hour, to keep requests cheap).
        now = timezone.now()
        if not token.last_used or now - token.last_used > timedelta(hours=1):
            AuthToken.objects.filter(pk=token.pk).update(last_used=now)
        return user, token
