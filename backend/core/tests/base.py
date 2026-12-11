from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase

from core import rates


@override_settings(EXCHANGE_RATES_URL="http://127.0.0.1:9/no-network-in-tests")
class SplitlyAPITestCase(APITestCase):
    """Fresh rate-limit counters and no real network calls for every test."""

    def setUp(self):
        cache.clear()
        rates._last_failure = None
        super().setUp()
