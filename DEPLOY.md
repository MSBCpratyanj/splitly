# Put Splitly online for free (Render + Neon)

This puts the **API** and the **website** on [Render](https://render.com) and the **database** on
[Neon](https://neon.com), all on free plans with no credit card. The phone app then talks to it over HTTPS
from anywhere, not just your Wi-Fi.

```
 Phone app ─┐
            ├──>  splitly-api.onrender.com (Django)  ──>  Neon Postgres
 Browser  ──┘        ^
   │                 │ the website calls the API
   └──>  splitly-web.onrender.com (React)
```

Time: about 30 minutes. You need a GitHub account with this repository (it already is:
`MSBCpratyanj/splitly`).

> **Free plans change.** These steps match the plans as checked in December 2026. If a screen looks different,
> the idea stays the same.

## What "free" means here

| | Free limit | What you'll notice |
|---|---|---|
| Render API | 750 hours a month, 512 MB; **sleeps after 15 minutes without visits** | The first request after a quiet spell takes about a minute. The app waits up to 75 seconds and says so. Repeating expenses and bill reminders catch up as soon as it wakes. |
| Render website | Static site, free | Nothing |
| Neon database | 1 GB, sleeps after 5 minutes idle, wakes in under a second | Nothing; it isn't deleted when idle |
| Uploaded files | **Not kept** on Render's disk: it's wiped on every restart | Receipts and profile photos disappear unless you do [step 6](#6-optional-keep-receipts-and-photos) |
| Email | Printed to Render's log unless you do [step 7](#7-optional-real-email) | Invites, password resets and magic links won't arrive until then |

Fine for testing with friends. For real users, a paid Render instance ($7/month) removes the sleeping.

---

## 1. Create the database on Neon

1. Sign up at **neon.com** (GitHub login works).
2. **Create project**: name `splitly`, Postgres version: the default, **region: the same as Render's** in
   step 2 (for India, **AWS Asia Pacific (Singapore)**).
3. On the project dashboard, click **Connect**. Turn **Connection pooling off** (Django keeps its own
   connections), and copy the connection string. It looks like:
   ```
   postgresql://neondb_owner:abc123@ep-cool-name-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
   Keep it secret: it's the password to your data.

## 2. Create the API and the website on Render

1. Sign up at **render.com** with GitHub, and allow it to see the `splitly` repository.
2. **New > Blueprint**, pick the `splitly` repository. Render reads [`render.yaml`](render.yaml) and shows two
   services: **splitly-api** and **splitly-web**. Pick the region you chose for Neon (Singapore).
3. It asks for the values marked secret. You don't know the two addresses yet, so use the names Render will
   give them (`https://<service-name>.onrender.com`). If a name is taken, Render adds letters; fix it in step 4.

   | Service | Setting | Value |
   |---|---|---|
   | splitly-api | `DATABASE_URL` | the Neon string from step 1 |
   | splitly-api | `FRONTEND_URL` | `https://splitly-web.onrender.com` |
   | splitly-api | `CORS_ALLOWED_ORIGINS` | `https://splitly-web.onrender.com` |
   | splitly-web | `VITE_API_URL` | `https://splitly-api.onrender.com` |
   | splitly-web | `VITE_SITE_URL` | `https://splitly-web.onrender.com` (its own address, for link previews in WhatsApp etc.) |

4. **Apply**. The first build takes a few minutes. The API's build also creates all the tables in Neon
   (`migrate`). `DJANGO_SECRET_KEY` is generated for you.
5. When both show **Live**, open each one and check the real address at the top. If it differs from what you
   typed (e.g. `splitly-api-x7k2.onrender.com`), change the setting under **Environment** and save:
   the service redeploys by itself. The website must be rebuilt after changing `VITE_API_URL` or `VITE_SITE_URL`
   (**Manual Deploy > Deploy latest commit**), because the address is built into it.

## 3. Check it works

- Open `https://<your-api>.onrender.com/api/health/`. It should show `{"ok":true}`. (The first visit may
  take a minute while it wakes up.)
- Open the website, **Create an account**, add a group and an expense.
- If the website shows "Something went wrong" on every page, the two addresses don't match: see
  [Troubleshooting](#troubleshooting).

## 4. Point the phone app at it

In `mobile/.env`:

```
EXPO_PUBLIC_API_URL=https://splitly-api.onrender.com
```

Then `npx expo start` and open it in Expo Go. Your phone no longer needs to be on the same Wi-Fi,
and nothing on your computer needs to keep running except Expo itself.

(To give friends an installable app without Expo Go, build it with EAS: `npx eas-cli build -p android
--profile preview`, with the same `EXPO_PUBLIC_API_URL` set in `eas.json` or as an EAS environment variable.)

## 5. Your existing local data (optional)

The hosted database starts empty. To copy your local test data across, on your computer:

```powershell
cd backend
.venv\Scripts\python.exe manage.py dumpdata --natural-foreign --natural-primary -e contenttypes -e auth.permission -e admin.logentry -e sessions -o local.json
$env:DATABASE_URL = "<the Neon string>"
.venv\Scripts\python.exe manage.py loaddata local.json
Remove-Item Env:DATABASE_URL
Remove-Item local.json
```

Receipt and photo files aren't included (they're files, not database rows).

## 6. Optional: keep receipts and photos

Render wipes its disk on every restart, so uploads need outside storage. Any S3-compatible service works.
**Supabase Storage** is free without a card (1 GB):

1. supabase.com > **New project** (same region). **Storage > New bucket**: name `splitly`, **private**.
2. **Storage > Settings > S3 connection**: turn it on, note the **Endpoint** and **Region**, and
   **New access key** (copy both parts).
3. On Render, splitly-api > **Environment**, add:

   | Setting | Value |
   |---|---|
   | `S3_BUCKET` | `splitly` |
   | `S3_ENDPOINT_URL` | the endpoint, e.g. `https://abcd.storage.supabase.co/storage/v1/s3` |
   | `S3_REGION` | the region, e.g. `ap-southeast-1` |
   | `S3_ACCESS_KEY_ID` | access key ID |
   | `S3_SECRET_ACCESS_KEY` | secret access key |

The bucket stays private: Splitly only ever hands files out through the API, after checking who's asking.
Supabase pauses a free project after 7 days with no activity; open its dashboard now and then.
(Cloudflare R2 also works and doesn't pause, but asks for a card: endpoint
`https://<account-id>.r2.cloudflarestorage.com`, region `auto`.)

## 7. Optional: real email

Render's free plan blocks normal email (SMTP), so Splitly sends through **Brevo**'s web API instead
(free: 300 emails a day):

1. brevo.com > sign up > **Senders & IPs**: add and verify the address you'll send from.
2. **SMTP & API > API keys > Generate**.
3. On Render, splitly-api > **Environment**: `BREVO_API_KEY` = the key, and `DEFAULT_FROM_EMAIL` =
   `Splitly <the address you verified>`.

Until then, every email is printed in splitly-api's **Logs** on Render, so you can still copy a reset or
login link from there while testing.

## 8. Optional: Google sign-in

Set `GOOGLE_CLIENT_ID` on splitly-api, and in Google Cloud Console add the website's address
(`https://splitly-web.onrender.com`) to the OAuth client's **Authorized JavaScript origins**. See the
Google sign-in section of [README.md](README.md).

---

## Updating

Push to `main` on GitHub. Render rebuilds both services automatically and runs any new database
migrations as part of the API's build.

## Troubleshooting

| Problem | Fix |
|---|---|
| Website: every request fails, browser console says **CORS** | `CORS_ALLOWED_ORIGINS` on the API must be exactly the website's address: `https://`, no slash at the end. |
| Website calls the wrong address | `VITE_API_URL` is built in: change it, then **Manual Deploy** the website. |
| API log: **DisallowedHost** | Using your own domain? Add it to `DJANGO_ALLOWED_HOSTS` (comma-separated). The `.onrender.com` name is allowed automatically. |
| API log: **Set DATABASE_URL to a Postgres database** | `DATABASE_URL` is missing or empty on splitly-api. |
| API log: **connection ... SSL** or **timeout** to Neon | Use the connection string with `?sslmode=require`, and pooling **off**. |
| The app says it can't reach Splitly | The server was asleep: try again after a minute. Check `/api/health/` in a browser. |
| Emails links point to localhost | Set `FRONTEND_URL` on the API to the website's address. |
| Receipts vanished after a while | Expected without step 6: the free server's disk is wiped on restart. |

## What's in the repository for this

- [`render.yaml`](render.yaml): the two services, build and start commands, settings.
- `backend/config/settings.py`: reads `DATABASE_URL`, turns on HTTPS-only security when `DJANGO_DEBUG=0`,
  serves the admin's static files (WhiteNoise), and switches to S3 storage / Brevo email when their settings
  are present.
- `/api/health/`: the address Render checks to know the API is up.
- The website reads `VITE_API_URL`; the app reads `EXPO_PUBLIC_API_URL`.
