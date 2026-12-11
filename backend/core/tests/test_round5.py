import shutil
import tempfile
from unittest import mock

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from core.models import Expense, Reminder
from core.tests.base import SplitlyAPITestCase

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
TMP_MEDIA = tempfile.mkdtemp()


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", NOTIFY_SYNC=True,
                   FRONTEND_URL="http://app.test", MEDIA_ROOT=TMP_MEDIA)
class Round5Tests(SplitlyAPITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP_MEDIA, ignore_errors=True)

    def register(self, name, email):
        r = self.client.post("/api/auth/register/", {"name": name, "email": email, "password": "secret123"}, format="json")
        return r.data["token"], r.data["user"]["id"]

    def auth(self, t):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {t}")

    def setUp(self):
        super().setUp()
        self.t_a, self.a = self.register("Asha", "asha@example.com")
        self.t_b, self.b = self.register("Bilal", "bilal@example.com")
        self.auth(self.t_a)
        self.group = self.client.post("/api/groups/", {"name": "Flat", "new_members": [{"email": "bilal@example.com"}]}, format="json").data["id"]
        mail.outbox.clear()

    def expense(self, **over):
        body = {"group": self.group, "description": "Rent", "cost": "1000", "date": "2026-11-05",
                "splits": [{"user": self.a}, {"user": self.b}]}
        body.update(over)
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/expenses/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    # ---------- reminders ----------
    def test_reminder_once_a_day_and_only_when_owed(self):
        self.expense()
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/reminders/", {"user": self.b, "message": "rent please"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(mail.outbox[-1].to, ["bilal@example.com"])
        self.assertIn("INR 500.00", mail.outbox[-1].body)
        self.assertIn("rent please", mail.outbox[-1].body)
        again = self.client.post("/api/reminders/", {"user": self.b}, format="json")
        self.assertEqual(again.status_code, 400)
        self.auth(self.t_b)  # Bilal owes, so he can't remind Asha
        self.assertEqual(self.client.post("/api/reminders/", {"user": self.a}, format="json").status_code, 400)
        self.assertEqual(Reminder.objects.count(), 1)

    # ---------- remove friend ----------
    def test_remove_friend_rules(self):
        _, c = self.register("Chen", "chen@example.com")
        self.auth(self.t_a)
        self.client.post("/api/friends/", {"email": "chen@example.com"}, format="json")
        self.assertEqual(self.client.delete(f"/api/friends/{self.b}/remove/").status_code, 400)  # share a group
        self.expense(group=None, splits=[{"user": self.a}, {"user": c}])
        r = self.client.delete(f"/api/friends/{c}/remove/")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Settle up", str(r.data))
        self.client.post("/api/payments/", {"from_user": c, "to_user": self.a, "amount": "500", "date": "2026-11-06"}, format="json")
        self.assertEqual(self.client.delete(f"/api/friends/{c}/remove/").status_code, 204)
        self.assertNotIn(c, [f["id"] for f in self.client.get("/api/friends/").data])

    # ---------- whiteboard ----------
    def test_whiteboard_saves_and_detects_conflicts(self):
        url = f"/api/groups/{self.group}/whiteboard/"
        wb = self.client.get(url).data
        self.assertEqual((wb["text"], wb["version"]), ("", 0))
        r = self.client.put(url, {"text": "Wifi password: hunter2", "version": 0}, format="json")
        self.assertEqual((r.status_code, r.data["version"], r.data["updated_by"]), (200, 1, "Asha"))
        self.auth(self.t_b)
        stale = self.client.put(url, {"text": "overwrite", "version": 0}, format="json")
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(stale.data["current"]["text"], "Wifi password: hunter2")
        _, _ = self.register("Dev", "dev@example.com")
        self.client.credentials()
        self.assertEqual(self.client.get(url).status_code, 401)

    # ---------- categories + stats ----------
    def test_subcategories_and_stats(self):
        self.expense(category="food/groceries", cost="200", date="2026-11-10")
        self.expense(category="food/dining", cost="600", date="2026-12-01")
        self.expense(category="home/rent", cost="1000", date="2026-12-02")
        bad = self.client.post("/api/expenses/", {"group": self.group, "description": "x", "cost": "1", "date": "2026-12-01",
                                                  "category": "food/caviar", "splits": [{"user": self.a}]}, format="json")
        self.assertEqual(bad.status_code, 400)
        with mock.patch("core.views_extra.timezone.localdate", return_value=__import__("datetime").date(2026, 12, 11)):
            s = self.client.get("/api/stats/", {"months": 3}).data
        self.assertEqual(s["currency"], "INR")
        self.assertEqual(s["total"], "900.00")  # Asha's half of 1800
        self.assertEqual([m["month"] for m in s["by_month"]], ["2026-10", "2026-11", "2026-12"])
        self.assertEqual([m["amount"] for m in s["by_month"]], ["0.00", "100.00", "800.00"])
        cats = {c["category"]: c for c in s["by_category"]}
        self.assertEqual(cats["home"]["amount"], "500.00")
        self.assertEqual({k["category"]: k["amount"] for k in cats["food"]["children"]}, {"food/dining": "300.00", "food/groceries": "100.00"})

    def test_old_groceries_category_was_migrated(self):
        from core.categories import RENAMED, label_of

        self.assertEqual(RENAMED["groceries"], "food/groceries")
        self.assertEqual(label_of("food/groceries"), "Groceries")
        self.assertEqual(label_of("food"), "Food & drink")

    # ---------- search across groups ----------
    def test_search_across_all_groups(self):
        g2 = self.client.post("/api/groups/", {"name": "Trip", "new_members": [{"email": "bilal@example.com"}]}, format="json").data["id"]
        self.expense(description="Electricity bill")
        self.expense(group=g2, description="Electric scooter")
        r = self.client.get("/api/expenses/", {"q": "electric"}).data
        self.assertEqual(sorted(e["group_name"] for e in r), ["Flat", "Trip"])

    # ---------- notifications ----------
    def test_unread_count_and_activity_emails(self):
        self.auth(self.t_b)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post("/api/expenses/", {"group": self.group, "description": "Milk", "cost": "60", "date": "2026-12-01",
                                                "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        self.assertEqual([m.to for m in mail.outbox], [["asha@example.com"]])  # not to Bilal, who added it
        self.assertIn("Milk", mail.outbox[0].subject)
        self.auth(self.t_a)
        self.assertGreaterEqual(self.client.get("/api/notifications/").data["unread"], 1)
        self.client.post("/api/notifications/")
        self.assertEqual(self.client.get("/api/notifications/").data["unread"], 0)
        # Turning emails off stops them.
        self.client.patch("/api/auth/me/notifications/", {"email_notifications": False}, format="json")
        mail.outbox.clear()
        self.auth(self.t_b)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post("/api/expenses/", {"group": self.group, "description": "Eggs", "cost": "60", "date": "2026-12-01",
                                                "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        self.assertEqual(mail.outbox, [])

    # ---------- profile photo ----------
    def test_avatar_upload_signed_link_and_replace(self):
        r = self.client.post("/api/auth/me/avatar/", {"file": SimpleUploadedFile("me.png", PNG, "image/png")}, format="multipart")
        self.assertEqual(r.status_code, 200, r.data)
        url = r.data["avatar_url"]
        self.client.credentials()  # <img> has no token: the signed link alone must work
        img = self.client.get(url)
        self.assertEqual((img.status_code, b"".join(img.streaming_content)), (200, PNG))
        self.assertEqual(self.client.get(url[:-5] + "XXXX/").status_code, 404)  # tampered
        self.auth(self.t_a)
        bad = self.client.post("/api/auth/me/avatar/", {"file": SimpleUploadedFile("x.png", b"<svg>", "image/png")}, format="multipart")
        self.assertEqual(bad.status_code, 400)
        self.client.delete("/api/auth/me/avatar/")
        self.client.credentials()
        self.assertEqual(self.client.get(url).status_code, 404)  # old link stops working

    # ---------- Google sign-in ----------
    def google(self, **info):
        claims = {"iss": "https://accounts.google.com", "sub": "g-123", "email": "neha@example.com",
                  "email_verified": True, "given_name": "Neha"} | info
        self.client.credentials()
        with override_settings(GOOGLE_CLIENT_ID="test-client"), \
             mock.patch("core.views_extra.verify_google_credential", return_value=claims):
            return self.client.post("/api/auth/google/", {"credential": "x"}, format="json")

    def test_google_creates_account_and_it_cannot_be_claimed(self):
        r = self.google()
        self.assertEqual(r.status_code, 201, r.data)
        self.assertTrue(r.data["user"]["google_linked"])
        # Someone registering with the same email must not take it over.
        steal = self.client.post("/api/auth/register/", {"name": "x", "email": "neha@example.com", "password": "secret123"}, format="json")
        self.assertEqual(steal.status_code, 400)
        self.assertEqual(self.google().status_code, 200)  # logs in again

    def test_google_rules(self):
        self.assertEqual(self.google(email_verified=False).status_code, 400)
        self.assertEqual(self.google(iss="evil.example").status_code, 400)
        self.assertEqual(self.google(email="asha@example.com", sub="g-asha").status_code, 200)  # links existing account
        self.assertEqual(self.google(email="asha@example.com", sub="g-other").status_code, 400)  # different Google account
        self.client.credentials()
        self.assertEqual(self.client.get("/api/auth/config/").data, {"google_client_id": None})
        r = self.client.post("/api/auth/google/", {"credential": "x"}, format="json")
        self.assertEqual(r.status_code, 400)  # not configured
