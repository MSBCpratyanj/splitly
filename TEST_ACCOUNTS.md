# Test accounts (local development only)

These exist only in the local SQLite database (`backend/db.sqlite3`). They are not real people and must never be
used on a deployed server.

| Account | Password | Status | How to log in |
|---|---|---|---|
| `asha@demo.test` (Asha Demo) | `demo-pass-123` | Registered; test UPI ID `asha.demo@oktest` (made up, not a real account) | Email + password at http://localhost:5174/login |
| `bilal@demo.test` (Bilal) | none | Invited placeholder (added to Goa trip) | See below |
| `chen@demo.test` (Chen) | none | Invited placeholder (added to Goa trip) | See below |

There is **no admin (superuser)** account. To make one for http://127.0.0.1:8000/admin/:

```powershell
cd backend; .venv\Scripts\python.exe manage.py createsuperuser
```

## Logging in as Bilal or Chen

They have no password yet. Either:

- **Claim the account:** open http://localhost:5174/register and sign up with `bilal@demo.test` (or `chen@demo.test`).
  Because friends already added that email, Splitly doesn't create the account straight away: it emails a
  "Finish setting up" link (printed in the back-end console in development). Open that link and sign up again;
  the account is claimed and their expenses and balances are kept.
- **One-time link:** on the login page choose "Forgot password?" → "Email me a one-time login link". In development
  the email is printed in the back-end server's console; open the link from there.

## Accounts made by the automated tests

The test suite (`manage.py test`) creates people like `asha@example.com` in a temporary database that is deleted when
the tests finish. They don't exist in your local app.
