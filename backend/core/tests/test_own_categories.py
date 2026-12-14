from core.models import Budget, Expense
from core.tests.base import SplitlyAPITestCase


class OwnCategoryTests(SplitlyAPITestCase):
    """Categories people make for their personal spends (e.g. "Pets"), with an optional monthly limit."""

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

    def personal(self, category, cost="300", date="2026-12-05"):
        return self.client.post("/api/expenses/", {"is_personal": True, "description": "Dog food", "cost": cost, "currency": "INR",
                                                   "date": date, "category": category}, format="json")

    def test_create_with_limit_and_spend_counts_towards_it(self):
        r = self.client.post("/api/my-categories/", {"name": "  Pets ", "limit": "2000", "currency": "INR"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        key = r.data["key"]
        self.assertEqual((r.data["name"], r.data["budget"]["amount"]), ("Pets", "2000.00"))
        self.assertEqual(self.personal(key).status_code, 201)
        s = self.client.get("/api/money/summary/", {"month": "2026-12", "currency": "INR"}).data
        self.assertIn({"category": key, "label": "Pets", "amount": "300.00"}, s["by_category"])
        pets = next(b for b in s["budgets"] if b["category"] == key)
        self.assertEqual((pets["label"], pets["spent"], pets["percent"]), ("Pets", "300.00", 15))
        self.assertEqual([c["name"] for c in self.client.get("/api/my-categories/").data], ["Pets"])

    def test_without_limit_and_budget_can_be_set_later(self):
        key = self.client.post("/api/my-categories/", {"name": "Gifts for mum"}, format="json").data["key"]
        self.assertFalse(Budget.objects.filter(category=key).exists())
        r = self.client.post("/api/budgets/", {"category": key, "amount": "500", "currency": "INR"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)

    def test_names_unique_per_person_case_insensitive_and_required(self):
        self.client.post("/api/my-categories/", {"name": "Pets"}, format="json")
        self.assertEqual(self.client.post("/api/my-categories/", {"name": "pets"}, format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/my-categories/", {"name": "   "}, format="json").status_code, 400)
        self.auth(self.t_b)  # someone else can have their own "Pets"
        self.assertEqual(self.client.post("/api/my-categories/", {"name": "Pets"}, format="json").status_code, 201)

    def test_bad_limit_creates_nothing(self):
        r = self.client.post("/api/my-categories/", {"name": "Pets", "limit": "0"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.get("/api/my-categories/").data, [])

    def test_on_shared_expense_others_see_other(self):
        key = self.client.post("/api/my-categories/", {"name": "Pets"}, format="json").data["key"]
        body = {"group": self.group, "description": "Vet", "cost": "100", "currency": "INR", "date": "2026-12-05",
                "category": key, "split_type": "equal", "splits": [{"user": self.a}, {"user": self.b}]}
        r = self.client.post("/api/expenses/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        mine = self.client.get("/api/money/summary/", {"month": "2026-12", "currency": "INR"}).data["by_category"]
        self.assertIn({"category": key, "label": "Pets", "amount": "50.00"}, mine)
        self.auth(self.t_b)
        theirs = self.client.get("/api/money/summary/", {"month": "2026-12", "currency": "INR"}).data["by_category"]
        self.assertIn({"category": "other", "label": "Other", "amount": "50.00"}, theirs)
        self.assertNotIn("Pets", str(theirs))
        self.assertNotIn("Pets", str(self.client.get("/api/stats/", {"currency": "INR", "months": 36}).data))
        # Bilal can still edit the expense without touching its category...
        body["description"] = "Vet visit"
        self.assertEqual(self.client.put(f"/api/expenses/{r.data['id']}/", body, format="json").status_code, 200)
        # ...but can't put his own expense into Asha's category.
        self.assertEqual(self.personal(key).status_code, 400)
        # Suggestions never offer him Asha's category.
        self.assertNotEqual(self.client.get("/api/categories/suggest/", {"q": "Vet visit"}).data["category"], key)

    def test_private_to_owner(self):
        key = self.client.post("/api/my-categories/", {"name": "Pets"}, format="json").data["key"]
        self.auth(self.t_b)
        self.assertEqual(self.client.get("/api/my-categories/").data, [])
        self.assertEqual(self.personal(key).status_code, 400)  # can't use Asha's category
        self.assertEqual(self.client.post("/api/budgets/", {"category": key, "amount": "5"}, format="json").status_code, 400)
        pk = key.split("/")[1]
        self.assertEqual(self.client.patch(f"/api/my-categories/{pk}/", {"name": "Mine"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/my-categories/{pk}/").status_code, 404)

    def test_unknown_category_rejected(self):
        self.assertEqual(self.personal("my/9999").status_code, 400)
        self.assertEqual(self.personal("not-a-category").status_code, 400)

    def test_rename_and_delete_moves_spends_to_general(self):
        c = self.client.post("/api/my-categories/", {"name": "Pets", "limit": "1000"}, format="json").data
        e = self.personal(c["key"]).data["id"]
        r = self.client.patch(f"/api/my-categories/{c['id']}/", {"name": "Dog"}, format="json")
        self.assertEqual((r.status_code, r.data["name"]), (200, "Dog"))
        self.assertEqual(self.client.delete(f"/api/my-categories/{c['id']}/").status_code, 204)
        self.assertEqual(Expense.objects.get(pk=e).category, "general")
        self.assertFalse(Budget.objects.filter(category=c["key"]).exists())

    def test_suggestions_offer_own_categories(self):
        key = self.client.post("/api/my-categories/", {"name": "Pets"}, format="json").data["key"]
        self.personal(key)
        self.assertEqual(self.client.get("/api/categories/suggest/", {"q": "Dog food", "personal": "1"}).data["category"], key)
        self.assertEqual(self.client.get("/api/categories/suggest/", {"q": "Dog food"}).data["category"], key)
