# Splitly

A bill-splitting web app (groups, friends, expenses, balances, settle up), inspired by how
Splitwise works. Our own code, name and design; see `../splitwise-re/FINDINGS.md` for the analysis.

- `backend/` - Django 5.2 + Django REST Framework, token auth
- `frontend/` - React 19 + TypeScript + Vite

**Put it online for free:** see [DEPLOY.md](DEPLOY.md) (Render + Neon, step by step).

## Run it (Windows / PowerShell)

Back end (http://127.0.0.1:8000):

```powershell
cd backend
.venv\Scripts\python.exe manage.py migrate
.venv\Scripts\python.exe manage.py runserver
```

Front end (http://localhost:5173, proxies `/api` to the back end):

```powershell
cd frontend
npm install
npm run dev
```

### Database

SQLite (`backend/db.sqlite3`) is used by default. To use PostgreSQL, create a database and set:

```powershell
$env:DATABASE_URL = "postgres://USER:PASSWORD@localhost:5432/splitly"
```

Other settings from the environment: `DJANGO_SECRET_KEY`, `DJANGO_DEBUG` (`1`/`0`), `CORS_ALLOWED_ORIGINS`.

## Tests

```powershell
cd backend; .venv\Scripts\python.exe manage.py test core
cd frontend; npx vitest run
```

## Local test accounts

See [TEST_ACCOUNTS.md](TEST_ACCOUNTS.md).

## How the money works

- All amounts are `Decimal` (server) or integer cents (browser preview), never floats.
- `backend/core/splits.py` holds the math, with unit tests:
  - `divide_by_weight`: largest-remainder rounding, so shares always add up to the total exactly.
    Ties go to the lowest user id, so results are repeatable.
  - Split types: equal, exact amounts, percentages, shares, adjustment.
  - `simplify_debts`: greedy, biggest debtor pays biggest creditor; at most n-1 payments.
- Every expense stores one row per person with `paid_share` and `owed_share`. All balances come from those.
- A settle-up is an expense with `is_payment = true`: payer paid X, receiver owes X.
- Friend balances use each group's debts (simplified if the group has that on), so the dashboard
  and group pages always agree.
- Deleting is a soft delete (`deleted_at`); deleted expenses can be restored.

## API (all under `/api/`, `Authorization: Token <token>`)

| Method | Path | What |
|---|---|---|
| POST | `auth/register/`, `auth/login/` | returns `{token, user}` |
| GET | `auth/me/`, `dashboard/` | current user; totals you owe / are owed |
| GET/POST | `groups/` | list / create (`new_members: [{email, name}]`) |
| GET/PATCH | `groups/{id}/` | detail with `balances`, `debts`, `saved_payments` / rename, `simplify_debts` |
| POST | `groups/{id}/members/` | add person by email |
| GET/POST | `friends/`, GET `friends/{id}/` | friends with balances |
| GET/POST | `expenses/?group=&friend=&include_deleted=1` | list / create |
| GET/PUT/DELETE | `expenses/{id}/` | detail / edit / soft delete |
| POST | `expenses/{id}/restore/` | undo delete |
| GET/POST | `expenses/{id}/comments/` | comments |
| POST | `payments/` | record a settle-up |
| GET | `activity/?group=&limit=` | activity feed (only events you're involved in) |
| POST | `groups/{id}/remove-member/`, `groups/{id}/leave/` | only when that person is settled up |
| DELETE | `groups/{id}/` | only when everyone is settled up |
| GET | `groups/{id}/export/` | all expenses as CSV, one net column per member |
| GET/POST/DELETE | `expenses/{id}/receipt/` | view / upload (`multipart`, field `file`) / remove |

Create-expense body:

```json
{
  "group": 1, "description": "Dinner", "cost": "900", "currency": "INR", "date": "2026-12-11",
  "category": "food", "split_type": "shares",
  "splits": [{"user": 1, "value": "2"}, {"user": 2, "value": "1"}],
  "paid_by": 1
}
```

Use `"payers": [{"user": 1, "amount": "500"}, {"user": 2, "amount": "400"}]` instead of `paid_by` for multiple payers.

## Recurring expenses

Set `repeat_interval` (`weekly`, `monthly`, `yearly`) on an expense. When a copy is due, it is created
the next time anyone involved opens the app, and the series continues from the newest copy. Monthly
series keep their day (31 Jan -> 28 Feb -> 31 Mar). For copies to appear without anyone visiting,
schedule this once a day:

```powershell
cd backend; .venv\Scripts\python.exe manage.py process_recurring
```

## Receipts

JPG, PNG, WEBP or PDF up to 5 MB, checked by file signature (not just the name). Stored in
`backend/media/receipts/` with random names and only served through the API after a permission check.

## Google sign-in

1. In Google Cloud Console, create an OAuth client of type **Web application**.
2. Add your site to **Authorised JavaScript origins** (for dev: `http://localhost:5173`).
3. Start the back end with the client ID:

```powershell
$env:GOOGLE_CLIENT_ID = "1234-abc.apps.googleusercontent.com"
```

The "Continue with Google" button appears on the login page only when this is set.

## Notifications

- The bell in the top bar counts new activity from other people.
- Activity emails (expense added, edited, deleted, payments, comments) go to registered people who leave
  them on (Profile page). Reminders are always emailed. Emails print to the server console until SMTP is set.

## Splitly Money

Personal finance next to splitting: personal expenses, tags, budgets, income and cash flow on the Money page.
Import a bank or card statement as CSV (Money > Import statement): the parser in `backend/core/statements.py` handles
the common Indian layouts (account details above the table, Withdrawal/Deposit columns or Amount + Dr/Cr, day-first
dates, UPI narrations). Nothing is saved until you review the rows.

## Not built yet

See TODO.md.
