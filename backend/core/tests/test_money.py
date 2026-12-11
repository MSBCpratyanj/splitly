from datetime import date
from decimal import Decimal
from unittest import mock

from core.models import ExchangeRate
from core.tests.base import SplitlyAPITestCase

TODAY = date(2026, 12, 15)


class MoneyTests(SplitlyAPITestCase):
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

    def personal(self, **over):
        body = {"is_personal": True, "description": "Haircut", "cost": "300", "date": "2026-12-03", "category": "general"}
        body.update(over)
        r = self.client.post("/api/expenses/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    def shared(self, **over):
        body = {"group": self.group, "description": "Groceries", "cost": "1000", "date": "2026-12-05", "category": "food/groceries",
                "splits": [{"user": self.a}, {"user": self.b}]}
        body.update(over)
        r = self.client.post("/api/expenses/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    # ---------- personal expenses ----------
    def test_personal_expense_is_private_and_touches_no_balance(self):
        e = self.personal(tags=["Self Care", "self care", "  "])
        self.assertTrue(e["is_personal"])
        self.assertEqual(e["tags"], ["self-care"])
        self.assertEqual([(s["user"]["id"], s["paid_share"], s["owed_share"]) for s in e["shares"]], [(self.a, "300.00", "300.00")])
        self.assertEqual(self.client.get("/api/dashboard/").data["you_owe"], {})
        self.auth(self.t_b)
        self.assertEqual(self.client.get(f"/api/expenses/{e['id']}/").status_code, 404)
        self.assertEqual(self.client.get("/api/expenses/", {"q": "haircut"}).data, [])

    def test_personal_rules(self):
        r = self.client.post("/api/expenses/", {"is_personal": True, "group": self.group, "description": "x", "cost": "1",
                                                "date": "2026-12-01"}, format="json")
        self.assertEqual(r.status_code, 400)
        e = self.personal()
        # Can't turn a personal expense into a shared one by editing it.
        r = self.client.put(f"/api/expenses/{e['id']}/", {"is_personal": False, "group": self.group, "description": "x", "cost": "1",
                                                          "date": "2026-12-01", "splits": [{"user": self.a}, {"user": self.b}]}, format="json")
        self.assertEqual(r.status_code, 400)
        # But it can be edited as a personal expense, and the history records it.
        r = self.client.put(f"/api/expenses/{e['id']}/", {"is_personal": True, "description": "Haircut", "cost": "350",
                                                          "date": "2026-12-03", "tags": ["salon"]}, format="json")
        self.assertEqual((r.status_code, r.data["cost"], r.data["tags"]), (200, "350.00", ["salon"]))
        changes = {c["field"] for c in self.client.get(f"/api/expenses/{e['id']}/history/").data[0]["changes"]}
        self.assertEqual(changes, {"Amount", "Paid by", "Shares", "Tags"})

    def test_filters_and_tag_search(self):
        self.personal(tags=["office"])
        self.shared(tags=["office", "monthly"])
        self.shared(description="Milk")
        self.assertEqual(len(self.client.get("/api/expenses/", {"personal": "1"}).data), 1)
        self.assertEqual(len(self.client.get("/api/expenses/", {"personal": "0"}).data), 2)
        self.assertEqual(sorted(e["description"] for e in self.client.get("/api/expenses/", {"tag": "office"}).data), ["Groceries", "Haircut"])
        self.assertEqual(len(self.client.get("/api/expenses/", {"tag": "off"}).data), 0)  # whole tags only
        self.assertEqual(len(self.client.get("/api/expenses/", {"q": "#monthly"}).data), 1)

    # ---------- summary + budgets ----------
    def test_summary_adds_personal_and_your_share(self):
        self.personal(cost="300")
        self.shared(cost="1000")                      # your share 500
        self.shared(cost="400", date="2026-11-20")    # last month, share 200
        self.client.post("/api/payments/", {"group": self.group, "from_user": self.b, "to_user": self.a,
                                            "amount": "500", "date": "2026-12-06"}, format="json")  # not spending
        with mock.patch("core.money.timezone.localdate", return_value=TODAY):
            s = self.client.get("/api/money/summary/").data
        self.assertEqual((s["month"], s["total"], s["personal"], s["shared"], s["previous_total"]), ("2026-12", "800.00", "300.00", "500.00", "200.00"))
        self.assertEqual({c["category"]: c["amount"] for c in s["by_category"]}, {"food": "500.00", "general": "300.00"})
        with mock.patch("core.money.timezone.localdate", return_value=TODAY):
            nov = self.client.get("/api/money/summary/", {"month": "2026-11"}).data
        self.assertEqual(nov["total"], "200.00")
        self.assertEqual(self.client.get("/api/money/summary/", {"month": "nope"}).status_code, 400)

    def test_budgets_progress_upsert_and_delete(self):
        self.shared(cost="1000")  # food share 500
        r = self.client.post("/api/budgets/", {"category": "food", "amount": "400"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(self.client.post("/api/budgets/", {"category": "food", "amount": "800"}, format="json").status_code, 200)
        self.client.post("/api/budgets/", {"category": "all", "amount": "2000"}, format="json")
        self.assertEqual(self.client.post("/api/budgets/", {"category": "caviar", "amount": "1"}, format="json").status_code, 400)
        with mock.patch("core.money.timezone.localdate", return_value=TODAY):
            b = {x["category"]: x for x in self.client.get("/api/money/summary/").data["budgets"]}
        self.assertEqual((b["food"]["amount"], b["food"]["spent"], b["food"]["percent"]), ("800.00", "500.00", 62))
        self.assertEqual((b["all"]["label"], b["all"]["percent"]), ("Everything", 25))
        self.auth(self.t_b)  # can't delete someone else's budget
        self.assertEqual(self.client.delete(f"/api/budgets/{r.data['id']}/").status_code, 404)
        self.auth(self.t_a)
        self.assertEqual(self.client.delete(f"/api/budgets/{r.data['id']}/").status_code, 204)

    def test_other_currencies_are_converted_or_reported(self):
        self.personal(cost="10", currency="USD")
        with mock.patch("core.money.timezone.localdate", return_value=TODAY):
            s = self.client.get("/api/money/summary/").data
        self.assertEqual((s["total"], s["skipped_currencies"]), ("0.00", ["USD"]))  # no rates loaded yet
        for cur, rate in {"EUR": "1", "INR": "90", "USD": "1.2"}.items():
            ExchangeRate.objects.create(currency=cur, rate=Decimal(rate), as_of=date(2026, 12, 10))
        with mock.patch("core.money.timezone.localdate", return_value=TODAY):
            s = self.client.get("/api/money/summary/").data
        self.assertEqual((s["total"], s["skipped_currencies"]), ("750.00", []))

    def test_budget_in_another_currency_converts_spending(self):
        for cur, rate in {"EUR": "1", "INR": "90", "USD": "1.2"}.items():
            ExchangeRate.objects.create(currency=cur, rate=Decimal(rate), as_of=date(2026, 12, 10))
        self.client.patch("/api/auth/me/", {"default_currency": "USD"}, format="json")
        self.personal(cost="750", category="food")  # 750 INR = 10 USD
        self.client.post("/api/budgets/", {"category": "food", "amount": "1500", "currency": "INR"}, format="json")
        with mock.patch("core.money.timezone.localdate", return_value=TODAY):
            s = self.client.get("/api/money/summary/").data
        self.assertEqual((s["currency"], s["total"]), ("USD", "10.00"))
        b = s["budgets"][0]
        self.assertEqual((b["currency"], b["spent"], b["percent"]), ("INR", "750.00", 50))

    def test_upcoming_bills_include_personal_repeats(self):
        self.personal(description="Gym", cost="1500", date="2026-12-01", repeat_interval="monthly", category="health/fitness")
        with mock.patch("core.money.timezone.localdate", return_value=date(2026, 12, 20)):
            s = self.client.get("/api/money/summary/").data
        self.assertEqual([(b["description"], str(b["due"]), b["personal"]) for b in s["upcoming_bills"]], [("Gym", "2027-01-01", True)])
