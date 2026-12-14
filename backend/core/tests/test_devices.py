from core.models import AuthToken
from core.tests.base import SplitlyAPITestCase


class DeviceLoginTests(SplitlyAPITestCase):
    """Each device (phone, browser) has its own login; logging out ends only that one."""

    def setUp(self):
        super().setUp()
        self.client.post("/api/auth/register/", {"name": "Asha", "email": "asha@example.com", "password": "secret123"}, format="json")

    def login(self):
        r = self.client.post("/api/auth/login/", {"email": "asha@example.com", "password": "secret123"}, format="json")
        return r.data["token"]

    def me(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        return self.client.get("/api/auth/me/").status_code

    def test_each_login_is_separate_and_logout_ends_only_that_device(self):
        phone, web = self.login(), self.login()
        self.assertNotEqual(phone, web)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {phone}")
        self.assertEqual(self.client.post("/api/auth/logout/").status_code, 204)
        self.assertEqual(self.me(phone), 401)  # really ended on the server, not just forgotten by the app
        self.assertEqual(self.me(web), 200)

    def test_change_password_logs_out_everywhere_except_the_new_login(self):
        phone, web = self.login(), self.login()
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {phone}")
        r = self.client.post("/api/auth/change-password/", {"current_password": "secret123", "new_password": "secret456"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual((self.me(phone), self.me(web), self.me(r.data["token"])), (401, 401, 200))

    def test_logout_needs_a_login(self):
        self.client.credentials()
        self.assertEqual(self.client.post("/api/auth/logout/").status_code, 401)

    def test_last_used_is_recorded(self):
        t = self.login()
        self.me(t)
        self.assertIsNotNone(AuthToken.objects.get(key=t).last_used)


class PaymentEditTests(SplitlyAPITestCase):
    """A recorded payment can be corrected by the payer or the receiver, and nobody else."""

    def reg(self, name, email):
        r = self.client.post("/api/auth/register/", {"name": name, "email": email, "password": "secret123"}, format="json")
        return r.data["token"], r.data["user"]["id"]

    def auth(self, t):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {t}")

    def setUp(self):
        super().setUp()
        self.t_a, self.a = self.reg("Asha", "asha@example.com")
        self.t_b, self.b = self.reg("Bilal", "bilal@example.com")
        self.t_c, self.c = self.reg("Chen", "chen@example.com")
        self.auth(self.t_a)
        self.g = self.client.post("/api/groups/", {"name": "Flat", "new_members": [{"email": "bilal@example.com"}, {"email": "chen@example.com"}]},
                                  format="json").data["id"]
        self.client.post("/api/expenses/", {"group": self.g, "description": "Rent", "cost": "300", "currency": "INR", "date": "2026-12-01",
                                            "split_type": "equal", "splits": [{"user": self.a}, {"user": self.b}, {"user": self.c}]}, format="json")
        self.auth(self.t_b)
        self.pay = self.client.post("/api/payments/", {"group": self.g, "from_user": self.b, "to_user": self.a, "amount": "50",
                                                       "currency": "INR", "date": "2026-12-02"}, format="json").data["id"]

    def edit(self, **kw):
        body = {"from_user": self.b, "to_user": self.a, "amount": "100", "currency": "INR", "date": "2026-12-03", **kw}
        return self.client.put(f"/api/expenses/{self.pay}/", body, format="json")

    def balance(self, uid):
        rows = self.client.get(f"/api/groups/{self.g}/").data["balances"]
        return next((r["amount"] for r in rows if r["user"] == uid), "0")

    def test_payer_fixes_amount_and_balances_follow(self):
        self.assertEqual(self.balance(self.b), "-50.00")  # owed 100, paid 50
        r = self.edit()
        self.assertEqual((r.status_code, r.data["cost"]), (200, "100.00"))
        self.assertEqual(self.balance(self.b), "0")  # paid 100: settled, so no balance row
        hist = self.client.get(f"/api/expenses/{self.pay}/history/").data
        self.assertTrue(any(h["action"] == "updated" for h in hist))

    def test_receiver_can_edit_too(self):
        self.auth(self.t_a)
        self.assertEqual(self.edit().status_code, 200)

    def test_others_cannot(self):
        self.auth(self.t_c)  # in the group, but not in this payment
        self.assertEqual(self.edit(from_user=self.c).status_code, 400)
        self.assertEqual(self.edit().status_code, 400)

    def test_still_validated(self):
        self.assertEqual(self.edit(to_user=self.b).status_code, 400)   # paying yourself
        self.assertEqual(self.edit(amount="0").status_code, 400)
