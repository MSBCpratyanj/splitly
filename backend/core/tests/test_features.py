import shutil
import tempfile
from datetime import date

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from core.tests.base import SplitlyAPITestCase

from core.models import Expense
from core.services import add_interval, process_recurring

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

TMP_MEDIA = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=TMP_MEDIA)
class FeatureTests(SplitlyAPITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP_MEDIA, ignore_errors=True)

    def register(self, name, email):
        r = self.client.post("/api/auth/register/", {"name": name, "email": email, "password": "secret123"}, format="json")
        return r.data["token"], r.data["user"]["id"]

    def auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    def setUp(self):
        super().setUp()
        self.t_a, self.a = self.register("Asha", "asha@example.com")
        self.t_b, self.b = self.register("Bilal", "bilal@example.com")
        self.t_d, self.d = self.register("Dev", "dev@example.com")
        self.auth(self.t_a)
        r = self.client.post("/api/groups/", {"name": "Flat", "new_members": [{"email": "bilal@example.com"}]}, format="json")
        self.group = r.data["id"]

    def add_expense(self, **over):
        body = {"group": self.group, "description": "Rent", "cost": "1000", "date": "2026-10-31",
                "splits": [{"user": self.a}, {"user": self.b}]}
        body.update(over)
        r = self.client.post("/api/expenses/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    # ---- activity ----
    def test_activity_feed_is_visible_to_people_involved_only(self):
        e = self.add_expense()
        self.client.post(f"/api/expenses/{e['id']}/comments/", {"text": "paid via UPI"}, format="json")
        feed = self.client.get("/api/activity/").data
        verbs = [a["verb"] for a in feed]
        self.assertEqual(verbs[:3], ["comment_added", "expense_added", "group_created"])
        self.assertIn("Rent", feed[1]["text"])
        self.auth(self.t_b)
        self.assertEqual(len(self.client.get("/api/activity/").data), 3)
        self.auth(self.t_d)  # not in the group
        self.assertEqual(self.client.get("/api/activity/").data, [])

    # ---- group settings ----
    def test_rename_logs_activity(self):
        r = self.client.patch(f"/api/groups/{self.group}/", {"name": "Our flat"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertIn('renamed "Flat" to "Our flat"', self.client.get("/api/activity/").data[0]["text"])

    def test_cannot_remove_member_who_owes_money(self):
        self.add_expense()
        r = self.client.post(f"/api/groups/{self.group}/remove-member/", {"user": self.b}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("settled up", str(r.data))

    def test_remove_settled_member_and_leave(self):
        r = self.client.post(f"/api/groups/{self.group}/remove-member/", {"user": self.b}, format="json")
        self.assertEqual(r.status_code, 204)
        self.auth(self.t_b)
        self.assertEqual(self.client.get(f"/api/groups/{self.group}/").status_code, 404)
        self.auth(self.t_a)
        r = self.client.post(f"/api/groups/{self.group}/leave/")
        self.assertEqual(r.status_code, 400)  # last member must delete instead

    def test_delete_group_needs_everyone_settled(self):
        self.add_expense()
        self.assertEqual(self.client.delete(f"/api/groups/{self.group}/").status_code, 400)
        self.client.post("/api/payments/", {"group": self.group, "from_user": self.b, "to_user": self.a,
                                            "amount": "500", "date": "2026-11-01"}, format="json")
        self.assertEqual(self.client.delete(f"/api/groups/{self.group}/").status_code, 204)

    # ---- export ----
    def test_csv_export(self):
        self.add_expense(description="=HYPERLINK(evil)")
        r = self.client.get(f"/api/groups/{self.group}/export/")
        self.assertEqual(r.status_code, 200)
        body = r.content.decode("utf-8-sig")
        self.assertIn("Asha (net)", body)
        self.assertIn("'=HYPERLINK(evil)", body)  # formula is neutralised
        self.assertIn("500.00", body)

    # ---- receipts ----
    def test_receipt_upload_view_and_permissions(self):
        e = self.add_expense()
        url = f"/api/expenses/{e['id']}/receipt/"
        r = self.client.post(url, {"file": SimpleUploadedFile("bill.png", PNG, "image/png")}, format="multipart")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertTrue(r.data["has_receipt"])
        r = self.client.get(url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content), PNG)
        self.auth(self.t_d)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.auth(self.t_a)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(Expense.objects.get(pk=e["id"]).receipt)

    def test_rejected_upload_keeps_existing_receipt(self):
        # Bug found in the browser: a rejected upload deleted the good receipt first.
        e = self.add_expense()
        url = f"/api/expenses/{e['id']}/receipt/"
        self.client.post(url, {"file": SimpleUploadedFile("bill.png", PNG, "image/png")}, format="multipart")
        r = self.client.post(url, {"file": SimpleUploadedFile("x.png", b"not an image", "image/png")}, format="multipart")
        self.assertEqual(r.status_code, 400)
        r = self.client.get(url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content), PNG)

    def test_replacing_receipt_removes_old_file(self):
        e = self.add_expense()
        url = f"/api/expenses/{e['id']}/receipt/"
        self.client.post(url, {"file": SimpleUploadedFile("a.png", PNG, "image/png")}, format="multipart")
        old = Expense.objects.get(pk=e["id"]).receipt.name
        self.client.post(url, {"file": SimpleUploadedFile("b.pdf", b"%PDF-1.4 test", "application/pdf")}, format="multipart")
        exp = Expense.objects.get(pk=e["id"])
        self.assertNotEqual(exp.receipt.name, old)
        self.assertFalse(exp.receipt.storage.exists(old))
        self.assertEqual(self.client.get(url)["Content-Type"], "application/pdf")

    def test_receipt_rejects_fake_image(self):
        e = self.add_expense()
        r = self.client.post(f"/api/expenses/{e['id']}/receipt/",
                             {"file": SimpleUploadedFile("bill.png", b"<script>alert(1)</script>", "image/png")}, format="multipart")
        self.assertEqual(r.status_code, 400)
        r = self.client.post(f"/api/expenses/{e['id']}/receipt/",
                             {"file": SimpleUploadedFile("bill.exe", b"MZ", "application/octet-stream")}, format="multipart")
        self.assertEqual(r.status_code, 400)

    # ---- recurring ----
    def test_add_interval_clamps_month_end(self):
        self.assertEqual(add_interval(date(2026, 1, 31), "monthly"), date(2026, 2, 28))
        self.assertEqual(add_interval(date(2028, 2, 29), "yearly"), date(2029, 2, 28))
        self.assertEqual(add_interval(date(2026, 12, 25), "weekly"), date(2027, 1, 1))
        self.assertEqual(add_interval(date(2026, 2, 28), "monthly", day=31), date(2026, 3, 31))

    def test_recurring_catches_up_and_continues_from_newest(self):
        e = self.add_expense(repeat_interval="monthly", date="2026-10-31")
        self.assertEqual(e["next_repeat_date"], "2026-11-30")
        made = process_recurring(today=date(2027, 1, 15))
        self.assertEqual(made, 2)  # 30 Nov and 31 Dec
        rents = Expense.objects.filter(description="Rent").order_by("date")
        self.assertEqual([x.date for x in rents], [date(2026, 10, 31), date(2026, 11, 30), date(2026, 12, 31)])
        self.assertEqual([x.next_repeat_date for x in rents], [None, None, date(2027, 1, 31)])
        self.assertEqual(rents.last().shares.get(user_id=self.b).owed_share, 500)
        # Running again the same day does nothing.
        self.assertEqual(process_recurring(today=date(2027, 1, 15)), 0)

    def test_group_page_includes_copies_made_on_the_same_request(self):
        # The bug seen in the browser: balances were computed before the due copy existed.
        self.add_expense(repeat_interval="monthly", date="2020-01-15", cost="100")
        g = self.client.get(f"/api/groups/{self.group}/").data
        copies = Expense.objects.filter(description="Rent").count()
        self.assertGreater(copies, 1)
        self.assertEqual(g["my_balance"], {"INR": f"{50 * copies:.2f}"})

    def test_stale_second_run_does_not_duplicate(self):
        e = self.add_expense(repeat_interval="monthly", date="2026-10-31")
        stale = Expense.objects.get(pk=e["id"])  # what a racing request would have read
        self.assertEqual(process_recurring(today=date(2026, 12, 1)), 1)
        # Replaying with the stale row must not create a second copy.
        claimed = Expense.objects.filter(pk=stale.pk, next_repeat_date=stale.next_repeat_date).update(next_repeat_date=None)
        self.assertEqual(claimed, 0)
        self.assertEqual(Expense.objects.filter(description="Rent").count(), 2)

    def test_deleted_recurring_expense_stops(self):
        e = self.add_expense(repeat_interval="weekly", date="2026-10-01")
        self.client.delete(f"/api/expenses/{e['id']}/")
        self.assertEqual(process_recurring(today=date(2026, 12, 1)), 0)

    def test_management_command(self):
        self.add_expense(repeat_interval="weekly", date="2020-01-01")
        call_command("process_recurring", stdout=open("NUL" if __import__("os").name == "nt" else "/dev/null", "w"))
        self.assertGreater(Expense.objects.filter(description="Rent").count(), 1)

    # ---- search ----
    def test_search(self):
        self.add_expense(description="Electricity bill")
        self.add_expense(description="Rent")
        r = self.client.get(f"/api/expenses/?group={self.group}&q=electric")
        self.assertEqual([e["description"] for e in r.data], ["Electricity bill"])
