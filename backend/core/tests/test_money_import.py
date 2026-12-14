from datetime import date
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile

from core.models import Expense, ImportedRow, Income
from core.tests.base import SplitlyAPITestCase
from core.tests.test_statements import HDFC_STYLE


def csv_file(data=HDFC_STYLE, name="dec.csv"):
    return SimpleUploadedFile(name, data, "text/csv")


class MoneyImportTests(SplitlyAPITestCase):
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

    def upload(self, **kw):
        r = self.client.post("/api/imports/", {"file": csv_file(**kw), "currency": "INR"}, format="multipart")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    def test_upload_stages_rows_for_review_without_adding_anything(self):
        st = self.upload()
        self.assertEqual(len(st["rows"]), 4)
        self.assertEqual(st["counts"]["pending"], 4)
        zomato = st["rows"][0]
        self.assertEqual((zomato["merchant"], zomato["direction"], zomato["suggested_category"]), ("Zomato Ltd", "debit", "food/takeaway"))
        self.assertEqual(st["rows"][1]["suggested_category"], "salary")
        self.assertFalse(Expense.objects.filter(is_personal=True).exists())
        self.assertFalse(Income.objects.exists())

    def test_apply_creates_personal_expenses_and_income(self):
        st = self.upload()
        rows = st["rows"]
        r = self.client.post(f"/api/imports/{st['id']}/apply/", {"rows": [
            {"id": rows[0]["id"], "action": "personal"},
            {"id": rows[1]["id"], "action": "income", "description": "December salary"},
            {"id": rows[2]["id"], "action": "personal", "category": "shopping", "tags": ["home"]},
            {"id": rows[3]["id"], "action": "skip"},
        ]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["added"], {"personal": 2, "income": 1, "skip": 1})
        e = Expense.objects.get(description="Zomato Ltd")
        self.assertTrue(e.is_personal)
        self.assertEqual((e.cost, e.category), (450, "food/takeaway"))
        self.assertEqual(Expense.objects.get(description="Amazon Pay In").tags, ",home,")
        self.assertEqual(Income.objects.get().description, "December salary")
        # Applying again does nothing: rows are already handled.
        again = self.client.post(f"/api/imports/{st['id']}/apply/", {"rows": [{"id": rows[0]["id"], "action": "personal"}]}, format="json")
        self.assertEqual(again.data["added"]["personal"], 0)
        # Cash flow in the summary
        with mock.patch("core.money.timezone.localdate", return_value=date(2026, 12, 20)):
            s = self.client.get("/api/money/summary/").data
        self.assertEqual((s["income"], s["total"], s["net"]), ("85000.00", "1749.00", "83251.00"))

    def test_wrong_direction_is_rejected(self):
        st = self.upload()
        r = self.client.post(f"/api/imports/{st['id']}/apply/", {"rows": [{"id": st["rows"][1]["id"], "action": "personal"}]}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertFalse(Expense.objects.filter(is_personal=True).exists())  # nothing half-applied

    def test_duplicates_are_flagged(self):
        st1 = self.upload()
        self.client.post(f"/api/imports/{st1['id']}/apply/", {"rows": [{"id": st1["rows"][0]["id"], "action": "personal"}]}, format="json")
        st2 = self.upload(name="dec-again.csv")
        self.assertIn("Already in dec.csv", st2["rows"][0]["duplicate_of"])
        # A manually added expense with the same amount and date is flagged too
        self.client.post("/api/expenses/", {"is_personal": True, "description": "Swiggy", "cost": "320.50", "date": "2026-12-05"}, format="json")
        from core.tests.test_statements import AMOUNT_TYPE_STYLE

        st3 = self.upload(data=AMOUNT_TYPE_STYLE, name="other.csv")
        self.assertIn('"Swiggy"', st3["rows"][0]["duplicate_of"])

    def test_bad_files(self):
        r = self.client.post("/api/imports/", {"file": SimpleUploadedFile("s.pdf", b"%PDF-1.4", "application/pdf")}, format="multipart")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/imports/", {"file": csv_file(b"just,some\nwords,here\n")}, format="multipart")
        self.assertEqual(r.status_code, 400)
        self.assertIn("columns", str(r.data))

    def test_imports_are_private(self):
        st = self.upload()
        self.auth(self.t_b)
        self.assertEqual(self.client.get(f"/api/imports/{st['id']}/").status_code, 404)
        self.assertEqual(self.client.post(f"/api/imports/{st['id']}/apply/", {"rows": []}, format="json").status_code, 404)
        self.assertEqual(self.client.get("/api/imports/").data, [])

    def test_split_a_row_with_the_group(self):
        st = self.upload()
        row = st["rows"][0]
        exp = self.client.post("/api/expenses/", {"group": self.group, "description": "Zomato", "cost": "450", "date": "2026-12-01",
                                                  "splits": [{"user": self.a}, {"user": self.b}]}, format="json").data
        r = self.client.post(f"/api/imports/rows/{row['id']}/link/", {"expense": exp["id"]}, format="json")
        self.assertEqual((r.status_code, r.data["status"], r.data["expense"]), (200, "shared", exp["id"]))

    def test_was_this_shared_moves_a_personal_expense(self):
        st = self.upload()
        self.client.post(f"/api/imports/{st['id']}/apply/", {"rows": [{"id": st["rows"][0]["id"], "action": "personal"}]}, format="json")
        personal = Expense.objects.get(description="Zomato Ltd")
        shared = self.client.post("/api/expenses/", {"group": self.group, "description": "Zomato", "cost": "450", "date": "2026-12-01",
                                                     "splits": [{"user": self.a}, {"user": self.b}]}, format="json").data
        r = self.client.post(f"/api/expenses/{personal.id}/convert-shared/", {"expense": shared["id"]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        personal.refresh_from_db()
        self.assertIsNotNone(personal.deleted_at)
        self.assertEqual(ImportedRow.objects.get(pk=st["rows"][0]["id"]).status, "shared")
        self.assertEqual(self.client.get(f"/api/expenses/{personal.id}/history/").data[0]["changes"][0]["field"], "Moved to")
        # Bilal can't convert Asha's personal expense
        self.auth(self.t_b)
        self.assertEqual(self.client.post(f"/api/expenses/{personal.id}/convert-shared/", {"expense": shared["id"]}, format="json").status_code, 404)

    def test_income_crud_and_month_filter(self):
        r = self.client.post("/api/income/", {"description": "Freelance logo", "amount": "5000", "date": "2026-12-10", "category": "freelance"}, format="json")
        self.assertEqual((r.status_code, r.data["currency"], r.data["category_label"]), (201, "INR", "Freelance & business"))
        self.client.post("/api/income/", {"description": "Old", "amount": "1", "date": "2026-11-10"}, format="json")
        self.assertEqual([i["description"] for i in self.client.get("/api/income/", {"month": "2026-12"}).data], ["Freelance logo"])
        u = self.client.put(f"/api/income/{r.data['id']}/", {"description": "Logo design", "amount": "5500", "date": "2026-12-10",
                                                             "category": "freelance"}, format="json")
        self.assertEqual(u.data["amount"], "5500.00")
        self.assertEqual(self.client.get(f"/api/income/{r.data['id']}/").data["description"], "Logo design")
        self.auth(self.t_b)
        self.assertEqual(self.client.get(f"/api/income/{r.data['id']}/").status_code, 404)  # someone else's income stays private
        self.assertEqual(self.client.delete(f"/api/income/{r.data['id']}/").status_code, 404)
