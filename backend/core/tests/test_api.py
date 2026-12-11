from core.tests.base import SplitlyAPITestCase


class ApiFlowTests(SplitlyAPITestCase):
    def register(self, name, email):
        r = self.client.post("/api/auth/register/", {"name": name, "email": email, "password": "secret123"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data["token"], r.data["user"]["id"]

    def auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    def setUp(self):
        super().setUp()
        self.t_a, self.a = self.register("Asha", "asha@example.com")
        self.t_b, self.b = self.register("Bilal", "bilal@example.com")
        self.auth(self.t_a)
        r = self.client.post("/api/groups/", {
            "name": "Goa trip", "group_type": "trip",
            "new_members": [{"email": "bilal@example.com"}, {"email": "chen@example.com", "name": "Chen"}],
        }, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.group = r.data["id"]
        ids = {m["email"]: m["id"] for m in r.data["members"]}
        self.c = ids["chen@example.com"]

    def add_expense(self, **over):
        body = {
            "group": self.group, "description": "Dinner", "cost": "300", "currency": "INR", "date": "2026-12-01",
            "split_type": "equal", "splits": [{"user": self.a}, {"user": self.b}, {"user": self.c}],
        }
        body.update(over)
        return self.client.post("/api/expenses/", body, format="json")

    def test_invited_account_cannot_be_taken_over_without_the_email(self):
        # Someone who only knows Chen's email signs up as him: no account, no token, nothing changes.
        from django.core import mail

        with self.settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"):
            mail.outbox.clear()  # drop Chen's original invite email from setUp
            self.client.credentials()
            r = self.client.post("/api/auth/register/", {"name": "Mallory", "email": "CHEN@example.com", "password": "attacker1"}, format="json")
            self.assertEqual(r.status_code, 202, r.data)
            self.assertNotIn("token", r.data)
            self.assertTrue(r.data["verify_email"])
            chen = __import__("django.contrib.auth", fromlist=["get_user_model"]).get_user_model().objects.get(pk=self.c)
            self.assertFalse(chen.has_usable_password())
            self.assertEqual(chen.first_name, "Chen")
            # The real Chen gets a link instead, and only once per 10 minutes.
            self.client.post("/api/auth/register/", {"name": "x", "email": "chen@example.com", "password": "attacker1"}, format="json")
            self.assertEqual([m.to for m in mail.outbox], [["chen@example.com"]])
            self.assertIn("/register?invite=", mail.outbox[0].body)
            # A token for a different email doesn't work either.
            from core.emails import make_invite_token

            r = self.client.post("/api/auth/register/", {"name": "x", "email": "chen@example.com", "password": "attacker1",
                                                        "invite": make_invite_token("mallory@example.com")}, format="json")
            self.assertEqual(r.status_code, 202)

    def test_invited_person_claims_account_with_emailed_link(self):
        from urllib.parse import parse_qsl, urlparse

        from django.core import mail

        with self.settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"):
            mail.outbox.clear()
            self.client.credentials()
            self.client.post("/api/auth/register/", {"name": "Chen", "email": "chen@example.com", "password": "secret123"}, format="json")
            link = next(w for w in mail.outbox[0].body.split() if "/register?invite=" in w)
            invite = dict(parse_qsl(urlparse(link).query))["invite"]
            r = self.client.post("/api/auth/register/", {"name": "Chen", "email": "chen@example.com", "password": "secret123", "invite": invite}, format="json")
            self.assertEqual(r.status_code, 201, r.data)
            self.assertEqual(r.data["user"]["id"], self.c)  # same account: his balances carry over
            again = self.client.post("/api/auth/register/", {"name": "x", "email": "chen@example.com", "password": "other1234", "invite": invite}, format="json")
            self.assertEqual(again.status_code, 400)  # now registered: can't be claimed again

    def test_equal_split_and_group_balances(self):
        r = self.add_expense()
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["my_net"], "200.00")
        g = self.client.get(f"/api/groups/{self.group}/").data
        self.assertEqual(g["my_balance"], {"INR": "200.00"})
        self.assertEqual(len(g["debts"]), 2)

    def test_simplify_collapses_chain(self):
        # A paid 90 for A+B (B owes A 45); B paid 90 for B+C (C owes B 45) -> C pays A 45
        self.assertEqual(self.add_expense(cost="90", splits=[{"user": self.a}, {"user": self.b}]).status_code, 201)
        self.auth(self.t_b)  # Bilal adds his own expense; Asha isn't part of it
        r = self.add_expense(cost="90", splits=[{"user": self.b}, {"user": self.c}])
        self.assertEqual(r.status_code, 201, r.data)
        self.auth(self.t_a)
        g = self.client.get(f"/api/groups/{self.group}/").data
        self.assertEqual(g["debts"], [{"from_user": self.c, "from_name": "Chen", "to_user": self.a,
                                       "to_name": "Asha", "amount": "45.00", "currency": "INR"}])
        self.assertEqual(g["saved_payments"], 1)

    def test_friend_balances_follow_simplified_group_debts(self):
        # Same as the browser test: after Chen pays Asha, Asha is settled with everyone.
        self.add_expense(cost="1000")
        self.auth(self.t_b)
        self.add_expense(cost="800", split_type="shares",
                         splits=[{"user": self.a, "value": "1"}, {"user": self.b, "value": "1"}, {"user": self.c, "value": "2"}])
        self.auth(self.t_a)
        r = self.client.post("/api/payments/", {"group": self.group, "from_user": self.c, "to_user": self.a,
                                               "amount": "466.66", "currency": "INR", "date": "2026-12-02"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        friends = {f["id"]: f["balance"] for f in self.client.get("/api/friends/").data}
        self.assertEqual(friends, {self.b: {}, self.c: {}})
        d = self.client.get("/api/dashboard/").data
        self.assertEqual((d["you_are_owed"], d["you_owe"]), ({}, {}))

    def test_percent_validation(self):
        r = self.add_expense(split_type="percent", splits=[{"user": self.a, "value": "50"}, {"user": self.b, "value": "40"}])
        self.assertEqual(r.status_code, 400)
        self.assertIn("100", str(r.data["splits"]))

    def test_outsider_cannot_be_split(self):
        _, d = self.register("Dev", "dev@example.com")
        self.auth(self.t_a)
        r = self.add_expense(splits=[{"user": self.a}, {"user": d}])
        self.assertEqual(r.status_code, 400)

    def test_settle_up_clears_balance(self):
        self.add_expense(cost="100", splits=[{"user": self.a}, {"user": self.b}])
        self.auth(self.t_b)
        r = self.client.post("/api/payments/", {"group": self.group, "from_user": self.b, "to_user": self.a,
                                               "amount": "50", "currency": "INR", "date": "2026-12-02"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        friends = {f["id"]: f for f in self.client.get("/api/friends/").data}
        self.assertEqual(friends[self.a]["balance"], {})
        d = self.client.get("/api/dashboard/").data
        self.assertEqual((d["you_are_owed"], d["you_owe"]), ({}, {}))

    def test_delete_and_restore(self):
        eid = self.add_expense().data["id"]
        self.assertEqual(self.client.delete(f"/api/expenses/{eid}/").status_code, 204)
        self.assertEqual(self.client.get(f"/api/groups/{self.group}/").data["my_balance"], {})
        self.assertEqual(self.client.post(f"/api/expenses/{eid}/restore/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/groups/{self.group}/").data["my_balance"], {"INR": "200.00"})

    def test_non_member_cannot_see_group(self):
        t_d, _ = self.register("Dev", "dev@example.com")
        self.auth(t_d)
        self.assertEqual(self.client.get(f"/api/groups/{self.group}/").status_code, 404)

    def test_friend_expense_without_group(self):
        r = self.add_expense(group=None, cost="60", splits=[{"user": self.a}, {"user": self.b}])
        self.assertEqual(r.status_code, 201, r.data)
        self.auth(self.t_b)
        self.assertEqual(self.client.get("/api/dashboard/").data["you_owe"], {"INR": "30.00"})
        shared = self.client.get(f"/api/expenses/?friend={self.a}").data
        self.assertEqual(len(shared), 1)

    def test_comments(self):
        eid = self.add_expense().data["id"]
        self.client.post(f"/api/expenses/{eid}/comments/", {"text": "Thanks!"}, format="json")
        self.assertEqual(self.client.get(f"/api/expenses/{eid}/comments/").data[0]["text"], "Thanks!")
