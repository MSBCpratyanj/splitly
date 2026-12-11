from decimal import Decimal as D

from django.test import SimpleTestCase

from core.splits import (
    SplitError,
    compute_owed_shares,
    divide_by_weight,
    net_balances,
    simplify_debts,
)


class DivideByWeightTests(SimpleTestCase):
    def test_equal_three_way_keeps_every_cent(self):
        r = divide_by_weight(D("100"), {1: 1, 2: 1, 3: 1})
        self.assertEqual(sum(r.values()), D("100.00"))
        self.assertEqual(sorted(r.values()), [D("33.33"), D("33.33"), D("33.34")])

    def test_deterministic(self):
        a = divide_by_weight(D("10"), {"b": 1, "a": 1, "c": 1})
        b = divide_by_weight(D("10"), {"c": 1, "a": 1, "b": 1})
        self.assertEqual(a, b)
        self.assertEqual(a["a"], D("3.34"))

    def test_zero_weight_gets_nothing(self):
        r = divide_by_weight(D("0.05"), {1: 0, 2: 1, 3: 1})
        self.assertEqual(r[1], D("0.00"))
        self.assertEqual(r[2] + r[3], D("0.05"))

    def test_all_zero_weights_fail(self):
        with self.assertRaises(SplitError):
            divide_by_weight(D("10"), {1: 0})


class OwedSharesTests(SimpleTestCase):
    def test_equal(self):
        r = compute_owed_shares("equal", "90", {1: None, 2: None, 3: None})
        self.assertEqual(r, {1: D("30.00"), 2: D("30.00"), 3: D("30.00")})

    def test_exact_ok_and_mismatch(self):
        self.assertEqual(compute_owed_shares("exact", "50", {1: "20", 2: "30"}), {1: D("20.00"), 2: D("30.00")})
        with self.assertRaises(SplitError):
            compute_owed_shares("exact", "50", {1: "20", 2: "20"})

    def test_percent(self):
        r = compute_owed_shares("percent", "200", {1: "60", 2: "40"})
        self.assertEqual(r, {1: D("120.00"), 2: D("80.00")})
        with self.assertRaises(SplitError):
            compute_owed_shares("percent", "200", {1: "60", 2: "30"})

    def test_shares(self):
        r = compute_owed_shares("shares", "90", {1: 2, 2: 1})
        self.assertEqual(r, {1: D("60.00"), 2: D("30.00")})

    def test_adjustment(self):
        # 100 total, person 1 had an extra 10 -> remaining 90 split 3 ways
        r = compute_owed_shares("adjustment", "100", {1: "10", 2: "0", 3: "0"})
        self.assertEqual(r, {1: D("40.00"), 2: D("30.00"), 3: D("30.00")})
        self.assertEqual(sum(r.values()), D("100.00"))

    def test_bad_amount(self):
        with self.assertRaises(SplitError):
            compute_owed_shares("equal", "0", {1: None})


class SimplifyTests(SimpleTestCase):
    def test_chain_collapses(self):
        # A owes B 10, B owes C 10  ->  A pays C 10
        nets = net_balances([("A", 0, 10), ("B", 10, 0), ("B", 0, 10), ("C", 10, 0)])
        self.assertEqual(simplify_debts(nets), [("A", "C", D("10.00"))])

    def test_settles_everyone(self):
        nets = {"A": D("50"), "B": D("-20"), "C": D("-30"), "D": D("0")}
        payments = simplify_debts(nets)
        self.assertLessEqual(len(payments), 3)
        after = dict(nets)
        for frm, to, amt in payments:
            after[frm] += amt
            after[to] -= amt
        self.assertTrue(all(v == 0 for v in after.values()))


class ItemizedTests(SimpleTestCase):
    def test_items_plus_tax_in_proportion(self):
        from core.splits import compute_itemized

        # Pizza 300 (A,B), beer 200 (B only); total 550 -> 50 tax split 150:350
        r = compute_itemized("550", [("300", ["A", "B"]), ("200", ["B"])])
        self.assertEqual(r, {"A": D("165.00"), "B": D("385.00")})
        self.assertEqual(sum(r.values()), D("550.00"))

    def test_discount(self):
        from core.splits import compute_itemized

        r = compute_itemized("90", [("50", ["A"]), ("50", ["B"])])
        self.assertEqual(r, {"A": D("45.00"), "B": D("45.00")})

    def test_rounding_and_errors(self):
        from core.splits import compute_itemized

        r = compute_itemized("10", [("10", ["A", "B", "C"])])
        self.assertEqual(sum(r.values()), D("10.00"))
        with self.assertRaises(SplitError):
            compute_itemized("10", [("10", [])])
        # A 40 discount on a 50 item is fine: A owes 10.
        self.assertEqual(compute_itemized("10", [("50", ["A"])]), {"A": D("10.00")})
        with self.assertRaises(SplitError):
            compute_itemized("0", [("50", ["A"])])
