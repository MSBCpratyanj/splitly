from datetime import date
from decimal import Decimal as D

from django.test import SimpleTestCase

from core.statements import StatementError, clean_merchant, parse_amount, parse_date, parse_statement

# Made-up statements in the shapes Indian banks commonly export.
HDFC_STYLE = b"""HDFC BANK Ltd.,,,,,,
Account No : 00000000000000,,,,,,
,,,,,,
Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/12/26,UPI-ZOMATO LTD-ZOMATO@HDFCBANK-HDFC0000001-123456789012-PAYMENT,0000123456789012,01/12/26,450.00,,10550.00
02/12/26,NEFT CR-ACME SOFTWARE PVT LTD-SALARY DEC,0000N123456,02/12/26,,"85,000.00","95,550.00"
03/12/26,POS 416021XXXXXX1234 AMAZON PAY IN,0000000000,03/12/26,"1,299.00",,"94,251.00"
04/12/26,NWD-416021XXXXXX1234-ATM MUMBAI,000000,04/12/26,2000.00,,92251.00
,,,,,,
Statement Summary,,,,,,
"""

AMOUNT_TYPE_STYLE = b"""Transaction Date;Description;Amount;Dr/Cr
2026-12-05;UPI/DR/612345678901/Swiggy/YESB/swiggy@yespay/UPI;320.50;DR
2026-12-06;UPI/CR/612345678902/Bilal Khan/SBIN/bilal@oksbi/UPI;500;CR
"""

SIGNED_AMOUNT_STYLE = b"""Date,Description,Amount
07-Dec-2026,Uber India Systems,-245.00
08-Dec-2026,Refund AMAZON,1299.00
not a date,Opening balance,0
"""


class StatementParserTests(SimpleTestCase):
    def test_hdfc_style_with_header_rows_above(self):
        rows, skipped = parse_statement(HDFC_STYLE)
        self.assertEqual(len(rows), 4)
        self.assertEqual(skipped, 2)  # blank line + summary line
        r = rows[0]
        self.assertEqual((r.date, r.amount, r.direction, r.merchant), (date(2026, 12, 1), D("450.00"), "debit", "Zomato Ltd"))
        self.assertEqual((rows[1].direction, rows[1].amount), ("credit", D("85000.00")))
        self.assertEqual(rows[2].merchant, "Amazon Pay In")
        self.assertEqual(rows[3].merchant, "Cash withdrawal")

    def test_amount_plus_dr_cr_column_and_semicolons(self):
        rows, _ = parse_statement(AMOUNT_TYPE_STYLE)
        self.assertEqual([(r.merchant, r.amount, r.direction) for r in rows],
                         [("Swiggy", D("320.50"), "debit"), ("Bilal Khan", D("500.00"), "credit")])

    def test_signed_amounts(self):
        rows, skipped = parse_statement(SIGNED_AMOUNT_STYLE)
        self.assertEqual([(r.date, r.direction) for r in rows], [(date(2026, 12, 7), "debit"), (date(2026, 12, 8), "credit")])
        self.assertEqual(skipped, 1)

    def test_bad_files(self):
        with self.assertRaises(StatementError):
            parse_statement(b"hello,world\n1,2\n")
        with self.assertRaises(StatementError):
            parse_statement(b"Date,Narration,Amount\n")
        with self.assertRaises(StatementError):
            parse_statement(b"x" * (2 * 1024 * 1024 + 1))

    def test_helpers(self):
        self.assertEqual(parse_amount("1,234.50 Dr"), (D("1234.50"), "debit"))
        self.assertEqual(parse_amount("(200.00)"), (D("-200.00"), None))
        self.assertEqual(parse_amount("₹ 500"), (D("500"), None))
        self.assertEqual(parse_date("15/12/2026 10:45:00"), date(2026, 12, 15))
        self.assertEqual(parse_date("15 Dec 2026"), date(2026, 12, 15))
        self.assertIsNone(parse_date("Opening Balance"))
        self.assertEqual(clean_merchant("IMPS/P2A/612345678901/RAHUL SHARMA/HDFC0001234"), "Rahul Sharma")

    def test_fingerprint_is_stable(self):
        a, _ = parse_statement(SIGNED_AMOUNT_STYLE)
        b, _ = parse_statement(SIGNED_AMOUNT_STYLE)
        self.assertEqual([r.fingerprint for r in a], [r.fingerprint for r in b])
