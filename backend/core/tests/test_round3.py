import re
from datetime import date
from decimal import Decimal
from unittest import mock

from django.core import mail
from django.test import override_settings

from core import scheduler
from core.models import ExchangeRate, Expense
from core.rates import convert_map
from core.tests.base import SplitlyAPITestCase


def link_params(body, path):
    m = re.search(rf"http://\S+{path}\?(\S+)", body)
    assert m, body
    from urllib.parse import parse_qsl

    return dict(parse_qsl(m.group(1)))  # decoded, like the browser does


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_URL="http://app.test")
class Round3Tests(SplitlyAPITestCase):
    def register(self, name, email, password="secret123"):
        r = self.client.post("/api/auth/register/", {"name": name, "email": email, "password": password}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data["token"], r.data["user"]["id"]

    def auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    def setUp(self):
        super().setUp()
        self.t_a, self.a = self.register("Asha", "asha@example.com")
        self.t_b, self.b = self.register("Bilal", "bilal@example.com")
        self.auth(self.t_a)
        r = self.client.post("/api/groups/", {"name": "Home", "new_members": [{"email": "bilal@example.com"}]}, format="json")
        self.group = r.data["id"]
        mail.outbox.clear()

    # ---------- 10. profile ----------
    def test_profile_update_and_change_password(self):
        r = self.client.patch("/api/auth/me/", {"name": "Asha K", "default_currency": "usd"}, format="json")
        self.assertEqual((r.data["name"], r.data["default_currency"]), ("Asha K", "USD"))
        r = self.client.post("/api/auth/change-password/", {"current_password": "wrong", "new_password": "newpass123"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/auth/change-password/", {"current_password": "secret123", "new_password": "newpass123"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertNotEqual(r.data["token"], self.t_a)  # old token revoked
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)
        self.client.credentials()
        ok = self.client.post("/api/auth/login/", {"email": "asha@example.com", "password": "newpass123"}, format="json")
        self.assertEqual(ok.status_code, 200)

    # ---------- 8. password reset ----------
    def test_password_reset_flow_and_link_is_single_use(self):
        self.client.credentials()
        r = self.client.post("/api/auth/password-reset/", {"email": "ASHA@example.com"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("http://app.test/reset-password?", mail.outbox[0].body)
        p = link_params(mail.outbox[0].body, "/reset-password")
        r = self.client.post("/api/auth/password-reset/confirm/", {**p, "password": "brandnew99"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertIn("token", r.data)
        again = self.client.post("/api/auth/password-reset/confirm/", {**p, "password": "another999"}, format="json")
        self.assertEqual(again.status_code, 400)

    def test_password_reset_does_not_reveal_accounts(self):
        self.client.credentials()
        known = self.client.post("/api/auth/password-reset/", {"email": "asha@example.com"}, format="json")
        unknown = self.client.post("/api/auth/password-reset/", {"email": "nobody@example.com"}, format="json")
        self.assertEqual((known.status_code, known.data), (unknown.status_code, unknown.data))
        self.assertEqual(len(mail.outbox), 1)

    def test_reset_rejects_bad_token(self):
        self.client.credentials()
        r = self.client.post("/api/auth/password-reset/confirm/", {"uid": "MQ", "token": "abc-def", "password": "whatever1"}, format="json")
        self.assertEqual(r.status_code, 400)

    # ---------- 8. magic link ----------
    def test_magic_link_logs_in_once(self):
        self.client.credentials()
        self.client.post("/api/auth/magic-link/", {"email": "bilal@example.com"}, format="json")
        p = link_params(mail.outbox[0].body, "/magic-login")
        r = self.client.post("/api/auth/magic-login/", p, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["user"]["id"], self.b)
        self.assertEqual(self.client.post("/api/auth/magic-login/", p, format="json").status_code, 400)

    def test_magic_link_expires(self):
        self.client.credentials()
        self.client.post("/api/auth/magic-link/", {"email": "bilal@example.com"}, format="json")
        p = link_params(mail.outbox[0].body, "/magic-login")
        with override_settings(MAGIC_LINK_TIMEOUT=-1):
            self.assertEqual(self.client.post("/api/auth/magic-login/", p, format="json").status_code, 400)

    def test_email_endpoints_are_rate_limited(self):
        self.client.credentials()
        codes = [self.client.post("/api/auth/magic-link/", {"email": "x@example.com"}, format="json").status_code for _ in range(7)]
        self.assertIn(429, codes)

    # ---------- 9. email invites ----------
    def test_invite_email_for_new_people_only(self):
        self.client.post(f"/api/groups/{self.group}/members/", {"email": "chen@example.com", "name": "Chen"}, format="json")
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.to, ["chen@example.com"])
        self.assertIn('"Home"', msg.body)
        # The link pre-fills sign-up without putting the email in the URL.
        p = link_params(msg.body, "/register")
        self.assertNotIn("chen", p["invite"])
        self.client.credentials()
        info = self.client.get("/api/auth/invite-info/", {"token": p["invite"]}).data
        self.assertEqual((info["email"], info["name"], info["registered"]), ("chen@example.com", "Chen", False))
        # Adding the same person again, or a registered person, sends nothing.
        self.auth(self.t_a)
        self.client.post(f"/api/groups/{self.group}/members/", {"email": "chen@example.com"}, format="json")
        r = self.client.post("/api/groups/", {"name": "Trip", "new_members": [{"email": "bilal@example.com"}]}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(len(mail.outbox), 1)

    def test_friend_invite_email(self):
        self.client.post("/api/friends/", {"email": "dev@example.com", "name": "Dev"}, format="json")
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("their friends", mail.outbox[0].body)

    # ---------- 11. invite links ----------
    def test_join_by_link_and_reset(self):
        token = self.client.get(f"/api/groups/{self.group}/").data["invite_token"]
        t_c, c = self.register("Chen", "chen@example.com")
        self.auth(t_c)
        info = self.client.get(f"/api/invites/{token}/").data
        self.assertEqual((info["group"]["name"], info["already_member"]), ("Home", False))
        r = self.client.post(f"/api/invites/{token}/join/")
        self.assertEqual(r.data, {"group": self.group, "joined": True})
        self.assertEqual(self.client.get(f"/api/groups/{self.group}/").status_code, 200)
        self.assertEqual(self.client.post(f"/api/invites/{token}/join/").data["joined"], False)
        # Resetting the link stops the old one working.
        self.auth(self.t_a)
        new = self.client.post(f"/api/groups/{self.group}/reset-invite/").data["invite_token"]
        self.assertNotEqual(new, token)
        self.assertEqual(self.client.get(f"/api/invites/{token}/").status_code, 404)

    def test_invite_link_needs_login_and_token_is_members_only(self):
        token = self.client.get(f"/api/groups/{self.group}/").data["invite_token"]
        self.client.credentials()
        self.assertEqual(self.client.get(f"/api/invites/{token}/").status_code, 401)
        t_d, _ = self.register("Dev", "dev@example.com")
        self.auth(t_d)
        self.assertEqual(self.client.get(f"/api/groups/{self.group}/").status_code, 404)

    # ---------- 4. default split ----------
    def test_default_split(self):
        r = self.client.put(f"/api/groups/{self.group}/default-split/",
                            {"split_type": "percent", "values": [{"user": self.a, "value": "60"}, {"user": self.b, "value": "40"}]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["default_split_type"], "percent")
        self.assertEqual(r.data["default_split"], {str(self.a): "60", str(self.b): "40"})
        bad = self.client.put(f"/api/groups/{self.group}/default-split/",
                              {"split_type": "percent", "values": [{"user": self.a, "value": "60"}]}, format="json")
        self.assertEqual(bad.status_code, 400)
        eq = self.client.put(f"/api/groups/{self.group}/default-split/", {"split_type": "equal"}, format="json")
        self.assertEqual(eq.data["default_split"], {})

    # ---------- 2. itemized ----------
    def test_itemized_expense(self):
        r = self.client.post("/api/expenses/", {
            "group": self.group, "description": "Dinner", "cost": "550", "date": "2026-12-01", "split_type": "itemized",
            "items": [{"name": "Pizza", "price": "300", "users": [self.a, self.b]}, {"name": "Beer", "price": "200", "users": [self.b]}],
        }, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        owed = {s["user"]["id"]: s["owed_share"] for s in r.data["shares"]}
        self.assertEqual(owed, {self.a: "165.00", self.b: "385.00"})
        self.assertEqual([i["name"] for i in r.data["items"]], ["Pizza", "Beer"])
        # Editing back to equal removes the items.
        r2 = self.client.put(f"/api/expenses/{r.data['id']}/", {
            "group": self.group, "description": "Dinner", "cost": "550", "date": "2026-12-01", "split_type": "equal",
            "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        self.assertEqual(r2.data["items"], [])

    def test_itemized_validation(self):
        r = self.client.post("/api/expenses/", {
            "group": self.group, "description": "X", "cost": "100", "date": "2026-12-01", "split_type": "itemized",
            "items": [{"name": "A", "price": "100", "users": []}]}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("items", r.data)

    # ---------- 1. currency conversion ----------
    def seed_rates(self):
        for cur, rate in {"EUR": "1", "INR": "90", "USD": "1.2"}.items():
            ExchangeRate.objects.create(currency=cur, rate=Decimal(rate), as_of=date(2026, 12, 10))

    def test_convert_map(self):
        self.seed_rates()
        rates = {r.currency: r.rate for r in ExchangeRate.objects.all()}
        self.assertEqual(convert_map({"USD": "12", "INR": "100"}, "INR", rates), (Decimal("1000.00"), []))
        self.assertEqual(convert_map({"AED": "5"}, "INR", rates), (Decimal("0.00"), ["AED"]))

    def test_dashboard_shows_converted_total(self):
        self.seed_rates()
        for cur, cost in (("INR", "200"), ("USD", "24")):
            self.client.post("/api/expenses/", {"group": self.group, "description": cur, "cost": cost, "currency": cur,
                                                "date": "2026-12-01", "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        d = self.client.get("/api/dashboard/").data
        self.assertEqual(d["you_are_owed"], {"INR": "100.00", "USD": "12.00"})
        self.assertEqual(d["you_are_owed_converted"], {"currency": "INR", "amount": "1000.00", "missing": [], "as_of": "2026-12-10"})
        g = self.client.get(f"/api/groups/{self.group}/").data
        self.assertEqual(g["my_balance_converted"]["amount"], "1000.00")

    def test_no_conversion_when_single_currency(self):
        self.client.post("/api/expenses/", {"group": self.group, "description": "x", "cost": "10",
                                            "date": "2026-12-01", "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        self.assertIsNone(self.client.get("/api/dashboard/").data["you_are_owed_converted"])

    # ---------- 15. scheduler ----------
    def test_scheduler_start_rules(self):
        self.assertFalse(scheduler.should_start(["manage.py", "test"], {}))
        self.assertFalse(scheduler.should_start(["manage.py", "runserver"], {}))  # watcher parent
        self.assertTrue(scheduler.should_start(["manage.py", "runserver"], {"RUN_MAIN": "true"}))
        self.assertTrue(scheduler.should_start(["manage.py", "runserver", "--noreload"], {}))
        self.assertTrue(scheduler.should_start(["/venv/bin/gunicorn", "config.wsgi"], {}))
        with override_settings(SPLITLY_SCHEDULER=False):
            self.assertFalse(scheduler.should_start(["manage.py", "runserver", "--noreload"], {}))

    def test_scheduler_run_once_creates_due_copies(self):
        self.client.post("/api/expenses/", {"group": self.group, "description": "Rent", "cost": "100", "date": "2020-01-01",
                                            "repeat_interval": "yearly", "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        with mock.patch("core.rates.refresh_rates") as refresh:
            scheduler.run_once()
            refresh.assert_called_once()
        self.assertGreater(Expense.objects.filter(description="Rent").count(), 1)
