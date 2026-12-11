"""Bank / card statement CSV parsing.

Indian bank exports differ a lot: account details above the table, "Withdrawal Amt." and
"Deposit Amt." columns, or one "Amount" column with "Dr/Cr", day-first dates in several
formats, and long UPI narrations. This module turns any of those into plain rows:
date, description, merchant, amount (always positive) and direction (debit/credit).
Pure functions only, so it's easy to test.
"""
import csv
import hashlib
import io
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 3000


class StatementError(ValueError):
    pass


HEADER_ALIASES = {
    # Earlier names win, e.g. the transaction date over the value date.
    "date": ["txn date", "transaction date", "tran date", "date", "posting date", "value date", "value dt", "txn dt"],
    "description": ["narration", "description", "particulars", "transaction remarks", "remarks", "transaction details",
                    "details", "merchant"],
    "debit": ["withdrawal amt", "withdrawal amount", "withdrawal", "withdrawals", "debit amount", "debit amt", "debit", "dr",
              "amount dr", "dr amount"],
    "credit": ["deposit amt", "deposit amount", "deposit", "deposits", "credit amount", "credit amt", "credit", "cr",
               "amount cr", "cr amount"],
    "amount": ["amount", "transaction amount", "txn amount", "amt", "amount inr", "inr amount"],
    "type": ["dr cr", "cr dr", "debit credit", "type", "transaction type", "txn type"],
}

DATE_FORMATS = ["%d/%m/%Y", "%d/%m/%y", "%d-%m-%Y", "%d-%m-%y", "%d.%m.%Y", "%d-%b-%Y", "%d-%b-%y", "%d %b %Y",
                "%d %b %y", "%d %B %Y", "%Y-%m-%d", "%b %d, %Y", "%d/%b/%Y"]


@dataclass
class Row:
    date: date
    description: str
    merchant: str
    amount: Decimal  # always > 0
    direction: str  # "debit" (money out) or "credit" (money in)

    @property
    def fingerprint(self):
        norm = re.sub(r"\s+", " ", self.description.lower()).strip()
        return hashlib.sha1(f"{self.date}|{self.amount}|{norm}".encode()).hexdigest()


def _key(cell):
    return re.sub(r"[^a-z]+", " ", (cell or "").lower()).strip()


def decode(data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise StatementError("The file is bigger than 2 MB. Export a shorter date range.")
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise StatementError("Couldn't read the file's text.")


def read_table(text: str):
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    return [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), dialect)]


def find_header(table):
    """Find the header row (banks often put account details above it) and map our fields to column indexes."""
    for i, row in enumerate(table[:40]):
        keys = [_key(c) for c in row]
        mapping = {}
        for field, aliases in HEADER_ALIASES.items():
            for alias in aliases:
                if alias in keys:
                    mapping[field] = keys.index(alias)
                    break
        if "date" in mapping and "description" in mapping and ({"debit", "credit"} & mapping.keys() or "amount" in mapping):
            return i, mapping
    raise StatementError("Couldn't find the columns. The file needs a date, a description and an amount "
                         "(or withdrawal/deposit) column.")


def parse_date(text):
    text = (text or "").strip()
    if not text:
        return None
    text = re.split(r"\s+\d{1,2}:\d{2}", text)[0].strip()  # drop a time part
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def parse_amount(text):
    """'1,234.50' / '₹ 500' / '(200.00)' / '300.00 Dr' -> (Decimal, hint) where hint is 'debit', 'credit' or None."""
    t = (text or "").strip()
    if not t:
        return None, None
    hint = None
    m = re.search(r"\b(dr|cr)\.?$", t, re.I)
    if m:
        hint = "debit" if m.group(1).lower() == "dr" else "credit"
        t = t[: m.start()]
    neg = t.startswith("(") and t.endswith(")")
    t = re.sub(r"[^\d.\-]", "", t)
    if t in ("", "-", ".", "-."):
        return None, hint
    try:
        value = Decimal(t)
    except InvalidOperation:
        return None, hint
    if neg:
        value = -abs(value)
    return value, hint


NOISE = {"upi", "dr", "cr", "imps", "neft", "rtgs", "pos", "p2m", "p2a", "ach", "nach", "mmt", "inb", "ib", "to", "by",
         "from", "transfer", "payment", "paytm", "ref", "txn", "upiintent", "collect", "pay", "na", "null", "mob", "ecom",
         "int", "intl", "debit", "credit", "card", "visa", "mastercard", "rupay", "bil", "onl"}


# Short bank codes that appear inside UPI/IMPS narrations (not merchant names).
BANK_CODES = {"YESB", "HDFC", "ICIC", "SBIN", "UTIB", "KKBK", "PUNB", "BARB", "CNRB", "UBIN", "IDFB", "INDB", "FDRL",
              "AIRP", "PYTM", "IBKL", "CIUB", "KARB", "MAHB", "IOBA", "BKID", "CBIN", "UCBA", "AUBL", "ESFB", "JIOP"}


def _is_code(p):
    return p.upper() in BANK_CODES or re.fullmatch(r"[A-Z]{4}0[A-Z0-9]{6}", p) is not None  # IFSC, e.g. HDFC0001234


def clean_merchant(desc: str) -> str:
    """Pull a readable merchant/person name out of a bank narration."""
    d = re.sub(r"\s+", " ", desc or "").strip()
    low = d.lower()
    if low.startswith(("atm", "nwd", "cash withdrawal")) or " atm " in f" {low} ":
        return "Cash withdrawal"
    parts = re.split(r"[/\-|:*]+|\s{2,}", d)
    if len(parts) == 1:
        # Space-separated narration, e.g. "POS 416021XXXXXX1234 AMAZON PAY IN": keep the merchant words together.
        prefixes = {"pos", "upi", "ecom", "dr", "cr", "int", "intl", "imps", "neft"}  # only transaction-type words here
        words = [w for w in d.split(" ") if w.lower() not in prefixes and not re.fullmatch(r"[0-9X*]{4,}", w) and not _is_code(w)]
        name = " ".join(words).strip()
        return (name.title() if name.isupper() else name) if len(name) >= 3 else (d[:80] or "Bank transaction")
    for p in parts:
        p = p.strip()
        word = p.lower()
        if (len(p) < 3 or word in NOISE or "@" in p or not re.search(r"[A-Za-z]{3}", p)
                or _is_code(p)                                              # bank / IFSC codes like YESB, HDFC0001234
                or re.fullmatch(r"[0-9X*]{6,}", p.replace(" ", ""))):     # card or reference numbers
            continue
        # Drop card-number words inside a part, e.g. "416021XXXXXX1234 AMAZON PAY IN"
        words = [w for w in p.split() if not re.fullmatch(r"[0-9X*]{4,}", w) and w.lower() not in NOISE]
        name = " ".join(words).strip()
        if len(name) >= 3:
            return name.title() if name.isupper() else name
    return d[:80] or "Bank transaction"


def parse_statement(data: bytes):
    """bytes of a CSV -> (rows, skipped_count). Raises StatementError with a readable message."""
    table = read_table(decode(data))
    if not table:
        raise StatementError("The file is empty.")
    start, cols = find_header(table)
    rows, skipped = [], 0
    for raw in table[start + 1:]:
        if len(rows) >= MAX_ROWS:
            raise StatementError(f"More than {MAX_ROWS} transactions. Export a shorter date range.")

        def cell(field):
            i = cols.get(field)
            return raw[i] if i is not None and i < len(raw) else ""

        d = parse_date(cell("date"))
        if not d:
            skipped += 1  # blank lines, "Opening balance", footers
            continue
        direction, amount = None, None
        if "debit" in cols or "credit" in cols:
            dr, _ = parse_amount(cell("debit"))
            cr, _ = parse_amount(cell("credit"))
            if dr:
                direction, amount = "debit", abs(dr)
            elif cr:
                direction, amount = "credit", abs(cr)
        if amount is None and "amount" in cols:
            value, hint = parse_amount(cell("amount"))
            if value:
                kind = _key(cell("type"))
                if hint:
                    direction = hint
                elif kind:
                    direction = "debit" if kind.startswith(("d", "w")) else "credit"
                else:
                    direction = "debit" if value < 0 else "credit"
                amount = abs(value)
        if not amount:
            skipped += 1
            continue
        desc = re.sub(r"\s+", " ", cell("description")).strip()[:300] or "Bank transaction"
        rows.append(Row(d, desc, clean_merchant(desc)[:120], amount.quantize(Decimal("0.01")), direction))
    if not rows:
        raise StatementError("No transactions found in the file.")
    return rows, skipped
