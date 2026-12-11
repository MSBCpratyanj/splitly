from datetime import date
from unittest import mock

from django.core import mail
from django.test import override_settings

from core.models import Expense
from core.services import process_bill_reminders, process_recurring
from core.tests.base import SplitlyAPITestCase


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", NOTIFY_SYNC=True, FRONTEND_URL="http://app.test")
class Round6Tests(SplitlyAPITestCase):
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
        body = {"group": self.group, "description": "Rent", "cost": "1000", "date": "2026-12-01", "category": "home/rent",
                "splits": [{"user": self.a}, {"user": self.b}]}
        body.update(over)
        r = self.client.post("/api/expenses/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    # ---------- change history ----------
    def test_history_records_who_changed_what(self):
        e = self.expense()
        self.auth(self.t_b)
        body = {"group": self.group, "description": "Rent", "cost": "1200", "date": "2026-12-01", "category": "home/rent",
                "splits": [{"user": self.a}, {"user": self.b}]}
        self.assertEqual(self.client.put(f"/api/expenses/{e['id']}/", body, format="json").status_code, 200)
        self.client.delete(f"/api/expenses/{e['id']}/")
        self.client.post(f"/api/expenses/{e['id']}/restore/")
        h = self.client.get(f"/api/expenses/{e['id']}/history/").data
        self.assertEqual([x["action"] for x in h], ["restored", "deleted", "updated", "created"])
        upd = h[2]
        self.assertEqual(upd["user"], "Bilal")
        fields = {c["field"]: (c["old"], c["new"]) for c in upd["changes"]}
        self.assertEqual(fields["Amount"], ("INR 1000.00", "INR 1200.00"))
        self.assertEqual(fields["Shares"], ("Asha 500.00, Bilal 500.00", "Asha 600.00, Bilal 600.00"))
        self.assertNotIn("Description", fields)  # unchanged fields aren't listed
        _, _ = self.register("Dev", "dev@example.com")
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {self.client.post('/api/auth/login/', {'email': 'dev@example.com', 'password': 'secret123'}, format='json').data['token']}")
        self.assertEqual(self.client.get(f"/api/expenses/{e['id']}/history/").status_code, 404)

    def test_saving_without_changes_adds_no_history(self):
        e = self.expense()
        body = {"group": self.group, "description": "Rent", "cost": "1000", "date": "2026-12-01", "category": "home/rent",
                "splits": [{"user": self.a}, {"user": self.b}]}
        self.client.put(f"/api/expenses/{e['id']}/", body, format="json")
        self.assertEqual(len(self.client.get(f"/api/expenses/{e['id']}/history/").data), 1)

    # ---------- smart category ----------
    def test_category_suggestion_learns_then_falls_back_to_keywords(self):
        s = lambda q: self.client.get("/api/categories/suggest/", {"q": q}).data  # noqa: E731
        self.assertEqual(s("Uber to airport"), {"category": "transport/taxi", "source": "keyword"})
        self.assertEqual(s("Swiggy order"), {"category": "food/takeaway", "source": "keyword"})
        self.assertEqual(s("xyzzy"), {"category": None, "source": None})
        self.expense(description="Badminton court", category="entertainment/games")
        self.assertEqual(s("badminton court"), {"category": "entertainment/games", "source": "history"})
        self.assertEqual(s("Badminton Sunday"), {"category": "entertainment/games", "source": "history"})

    # ---------- UPI ----------
    def test_upi_id_saved_validated_and_visible_to_friends(self):
        bad = self.client.patch("/api/auth/me/", {"upi_id": "not a upi"}, format="json")
        self.assertEqual(bad.status_code, 400)
        ok = self.client.patch("/api/auth/me/", {"upi_id": "asha.k@okhdfc"}, format="json")
        self.assertEqual(ok.data["upi_id"], "asha.k@okhdfc")
        self.auth(self.t_b)
        friend = next(f for f in self.client.get("/api/friends/").data if f["id"] == self.a)
        self.assertEqual(friend["upi_id"], "asha.k@okhdfc")
        self.auth(self.t_a)
        self.assertIsNone(self.client.patch("/api/auth/me/", {"upi_id": ""}, format="json").data["upi_id"])

    # ---------- bills ----------
    def test_bill_reminder_sent_once_before_due(self):
        e = self.expense(repeat_interval="monthly", bill_reminder_days=3, date="2026-11-05")
        self.assertEqual(Expense.objects.get(pk=e["id"]).next_repeat_date, date(2026, 12, 5))
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(process_bill_reminders(today=date(2026, 12, 1)), 0)  # 4 days before: too early
            self.assertEqual(process_bill_reminders(today=date(2026, 12, 2)), 1)
            self.assertEqual(process_bill_reminders(today=date(2026, 12, 3)), 0)  # already reminded
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), ["asha@example.com", "bilal@example.com"])
        self.assertIn("Your share: INR 500.00", mail.outbox[0].body)

    def test_bill_reminder_setting_and_carry_over_to_copies(self):
        e = self.expense(repeat_interval="monthly", date="2026-11-05")
        r = self.client.put(f"/api/expenses/{e['id']}/bill-reminder/", {"days": 2}, format="json")
        self.assertEqual(r.data["reminder_days"], 2)
        self.assertEqual(self.client.put(f"/api/expenses/{e['id']}/bill-reminder/", {"days": 30}, format="json").status_code, 400)
        process_recurring(today=date(2026, 12, 6))
        copy = Expense.objects.filter(description="Rent").order_by("-date").first()
        self.assertEqual((copy.bill_reminder_days, copy.series_key), (2, Expense.objects.get(pk=e["id"]).series_key))

    def test_who_paid_this_month(self):
        with mock.patch("core.views_extra.timezone.localdate", return_value=date(2026, 12, 20)):
            self.expense(repeat_interval="monthly", date="2026-11-01", description="Wifi", cost="600", category="utilities/internet")
            process_recurring(today=date(2026, 12, 20))  # creates the 1 Dec copy
            bills = self.client.get(f"/api/groups/{self.group}/bills/").data
        wifi = bills[0]
        self.assertEqual((wifi["description"], wifi["your_share"], str(wifi["next_due"])), ("Wifi", "300.00", "2027-01-01"))
        people = {p["name"]: p["status"] for p in wifi["this_month"]["people"]}
        self.assertEqual(people, {"Asha": "payer", "Bilal": "unpaid"})
        # Bilal pays part, then the rest
        self.auth(self.t_b)
        self.client.post("/api/payments/", {"group": self.group, "from_user": self.b, "to_user": self.a, "amount": "100", "date": "2026-12-05"}, format="json")
        with mock.patch("core.views_extra.timezone.localdate", return_value=date(2026, 12, 20)):
            p = {x["name"]: (x["status"], x["paid"]) for x in self.client.get(f"/api/groups/{self.group}/bills/").data[0]["this_month"]["people"]}
        self.assertEqual(p["Bilal"], ("partly", "100.00"))
        self.client.post("/api/payments/", {"group": self.group, "from_user": self.b, "to_user": self.a, "amount": "200", "date": "2026-12-06"}, format="json")
        with mock.patch("core.views_extra.timezone.localdate", return_value=date(2026, 12, 20)):
            p = {x["name"]: x["status"] for x in self.client.get(f"/api/groups/{self.group}/bills/").data[0]["this_month"]["people"]}
        self.assertEqual(p["Bilal"], "paid")
