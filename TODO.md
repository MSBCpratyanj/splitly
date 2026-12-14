# Splitly - feature list

Status of every feature, compared with Splitwise. Update this file as work lands.
Legend: [x] done · [~] in progress · [ ] not started

## Done

### Core
- [x] Sign up / log in (email + password, token auth)
- [x] Groups with members added by email; invited people claim the account by signing up
- [x] Friends and non-group expenses
- [x] Split types: equal, exact amounts, percentages, shares, adjustment (largest-remainder rounding, no lost cents)
- [x] Single or multiple payers
- [x] Group balances, suggested payments, "simplify debts" toggle
- [x] Friend balances that agree with group simplification
- [x] Settle up (record a payment)
- [x] Edit, soft delete and restore expenses
- [x] Comments on expenses

### Added in round 2
- [x] Activity feed (global page, per-group tab, dashboard preview)
- [x] Group settings: rename, change type, remove member, leave, delete (all need balances settled)
- [x] Receipt upload (JPG/PNG/WEBP/PDF, 5 MB, signature-checked, private)
- [x] Recurring expenses (weekly / monthly / yearly, month-end safe, race safe)
- [x] CSV export per group
- [x] Search expenses in a group

### Added in round 3
- [x] 1. Currency conversion: estimated total in your default currency (ECB rates, cached, loaded in the background)
- [x] 2. Itemized split: items, who had what, tax/tip/discount shared in proportion
- [x] 4. Default split per group (equal / percentages / shares), pre-filled on new expenses
- [x] 8. Password reset and one-time magic login link by email (expiring, single use, rate limited)
- [x] 9. Email invites to people added who don't have an account (sign-up pre-filled from a signed link)
- [x] 10. Profile settings: name, default currency, change password (logs out other devices)
- [x] 11. Group invite links: copy, join, make a new link to cancel the old one
- [x] 15. Background job: hourly recurring expenses + exchange-rate refresh inside the server (or `manage.py process_recurring` from cron)

### Design polish
- [x] New visual identity (ink / paper / marigold, Bricolage Grotesque + Atkinson Hyperlegible Next, self-hosted); see frontend/DESIGN.md
- [x] Dashboard balance tally bar, initials avatars, ledger-style expense rows, plain-language copy
- [x] All emoji replaced with Lucide icons
- [x] Phone layout (sidebar becomes scrolling chips; toolbar icon buttons)

### Added in round 5
- [x] 14. Payment reminders (email + activity, once a day per person, only when they owe you)
- [x] 7. Remove a friend (only when settled up and not in a shared group)
- [x] 5. Group whiteboard (shared notes, warns instead of overwriting if someone else saved first)
- [x] 20. Dark mode (Match my device / Light / Dark; top-bar switch and profile setting)
- [x] 6. Subcategories (e.g. Food: Groceries) and spending charts by month and category
- [x] 12. Google sign-in (needs GOOGLE_CLIENT_ID; hidden until set)
- [x] 13. Notifications: unread badge on the bell + activity emails (can be turned off)
- [x] Profile photo upload
- [x] 21. Search across all groups (top bar) and a Spending page with charts

### Added in round 6
- [x] Undo after deleting an expense (no more "are you sure?")
- [x] Duplicate an expense (same details, dated today)
- [x] Smart category suggestions (your past expenses first, then common words like Uber, Swiggy, rent)
- [x] Share a group summary (share sheet on phones, clipboard on computers)
- [x] UPI "Pay with UPI" (UPI ID in profile; opens the app on phones, QR code on computers; you record the payment)
- [x] Monthly bills tab: next due date, email reminder N days before, who has paid this month
- [x] Change history on each expense (who changed what, from what to what)

### Security fixes
- [x] Invited people's accounts can only be claimed through a link sent to their email (was: anyone could sign up with their email and take over)

## In progress
- (nothing)

## Splitly Money (personal finance, inspired by expense trackers like Axio; our own design and name)

Goal: one place for everything you spend: private spends plus your share of group expenses.

### Phase 1: personal space (no outside services)
- [x] Personal expenses (private, only you; cash or card), using the normal expense features (receipts, history, repeats)
- [x] Tags on any expense, and search by tag (#office)
- [x] Monthly budgets per category (and an overall budget), with progress bars, in any currency
- [x] Money page: this month's total = personal + your share of groups, vs last month, by category, upcoming bills
- [x] Personal bills and reminders (repeating personal expenses with "email me before")
- [x] Your own categories (e.g. Pets, Gym), each with an optional monthly limit. Usable on any expense; only you see the name, everyone else sees "Other". Add/rename/delete in the app and on the website (delete moves its expenses to General)

### Phase 2: imports
- [x] Bank / card statement import (CSV): finds the columns, cleans UPI names, guesses categories, flags duplicates; you review every row
- [ ] PDF statement import (every bank's layout differs; after CSV)
- [x] "Was this shared?": split an imported transaction, or move a personal expense into a group/friend expense
- [x] Income entries and a monthly cash-flow view (money in, spent, left over)

### Phase 3: needs business decisions first
- [ ] Bank linking through RBI's Account Aggregator system (needs an aggregator partner)
- [ ] Android app (reading bank SMS is heavily restricted by Google Play; most finance apps aren't allowed)
- [ ] Credit offers only through a licensed partner (Splitly must never lend or hold money itself)

## Mobile app (React Native + Expo, folder `mobile/`)

Goal: a real native-feeling app (Android + iPhone) using the same back end and API as the website.
Legend: **Previewed** = built and checked by hand in the web preview of the app (same code, not yet on a real phone) · **Built** = written, type-checked and bundles for Android, not yet looked at · WIP = in progress · Todo = not started · Later = needs a decision or outside service. (A screen becomes **Done** only after it's been tried on a real phone.)

**Screen table** (Phase = build order; Web = already exists on the website, so the API is ready)

| # | Screen | Area | Phase | Web | Status |
|---|---|---|---|---|---|
| 1 | Splash / loading | Auth | 1 | - | Previewed |
| 2 | Welcome (intro slides) | Auth | 1 | - | Previewed |
| 3 | Login | Auth | 1 | Yes | Previewed |
| 4 | Register (create account) | Auth | 1 | Yes | Built |
| 5 | Register from invite link | Auth | 1 | Yes | Built |
| 6 | Forgot password | Auth | 1 | Yes | Built |
| 7 | Reset password (from email link) | Auth | 1 | Yes | Built |
| 8 | Magic login (from email link) | Auth | 1 | Yes | Built |
| 9 | Check your email (claim invited account) | Auth | 1 | Yes | Built |
| 10 | Google sign-in button (needs Google client IDs + a development build) | Auth | 2 | Yes | Later |
| 11 | Home / Dashboard (balances, you owe / owed) | Tabs | 2 | Yes | Previewed |
| 12 | Groups list | Tabs | 2 | Yes | Previewed |
| 13 | Friends list | Tabs | 2 | Yes | Previewed |
| 14 | Activity feed + unread badge (bell on Home; Money took its tab) | Tabs | 2 | Yes | Built |
| 15 | Money overview | Tabs | 3 | Yes | Previewed |
| 16 | Profile / More menu | Tabs | 2 | Yes | Previewed |
| 17 | New group | Groups | 2 | Yes | Built |
| 18 | Group detail: Expenses | Groups | 2 | Yes | Previewed |
| 19 | Group detail: Balances and suggested payments | Groups | 2 | Yes | Previewed |
| 20 | Group detail: Bills | Groups | 3 | Yes | Previewed |
| 21 | Group detail: Notes (whiteboard) | Groups | 3 | Yes | Previewed |
| 22 | Group detail: Spending charts | Groups | 3 | Yes | Previewed |
| 23 | Group settings (rename, members, default split, leave, delete) | Groups | 3 | Yes | Previewed |
| 24 | Add member to group | Groups | 2 | Yes | Built |
| 25 | Group invite link (share) | Groups | 3 | Yes | Previewed |
| 26 | Join group (from invite link) | Groups | 3 | Yes | Previewed |
| 27 | Add friend | Friends | 2 | Yes | Built |
| 28 | Friend detail (shared expenses, balance) | Friends | 2 | Yes | Built |
| 29 | Add expense (equal / exact / percent / shares / adjustment) | Expenses | 2 | Yes | Previewed |
| 30 | Add expense: itemized split | Expenses | 3 | Yes | Previewed |
| 31 | Pick who paid / multiple payers | Expenses | 2 | Yes | Built |
| 32 | Pick category (with suggestion) | Expenses | 2 | Yes | Previewed |
| 33 | Expense detail (shares, comments, history) | Expenses | 2 | Yes | Previewed |
| 34 | Edit / duplicate expense | Expenses | 3 | Yes | Previewed |
| 35 | Receipt: take photo / attach / view | Expenses | 3 | Yes | Previewed |
| 36 | Settle up (record payment) | Payments | 2 | Yes | Previewed |
| 37 | Pay with UPI (opens UPI app) | Payments | 3 | Yes | Built |
| 38 | Remind someone | Payments | 3 | Yes | Built |
| 39 | Search all expenses | Tools | 3 | Yes | Previewed |
| 40 | Spending charts (all groups) | Tools | 3 | Yes | Built |
| 41 | Add personal expense | Money | 3 | Yes | Built |
| 42 | Budgets (list, set, edit) | Money | 3 | Yes | Built |
| 43 | Income (add, edit) | Money | 3 | Yes | Previewed |
| 44 | Import statement: pick CSV | Money | 4 | Yes | Previewed |
| 45 | Import statement: review rows | Money | 4 | Yes | Previewed |
| 46 | Accounts (banks, cards) and transfers | Money | Later | No | Later |
| 47 | Edit profile (name, currency, UPI ID, photo) | Profile | 2 | Yes | Built |
| 48 | Change password | Profile | 2 | Yes | Built |
| 49 | Notification settings | Profile | 3 | Yes | Built |
| 50 | Appearance (light / dark / system) | Profile | 2 | Yes | Previewed |
| 51 | App lock (phone PIN / fingerprint / face; on-phone only) | Profile | 4 | No | Built |
| 52 | Push notifications (permission + tap to open) | System | 4 | No | Later |
| 53 | Offline banner (keeps loaded screens; no offline saving) | System | 4 | No | Built |
| 54 | Delete account and export my data | Profile | Later | No | Later |
| 55 | About and your data (real privacy policy + terms still to be written before store release) | Profile | 4 | No | Previewed |

**How much is built:** see the count line below; it is updated whenever a screen changes status.

**Mobile build progress:** 51 of 55 screens built (Phases 1-4): 29 previewed by hand in the web preview, 22 built but not yet looked at, 0 tried on a real phone. 4 are Later (Google sign-in needs client IDs, accounts/transfers, push notifications, delete account). Next: try it on a real phone (development build), and write a real privacy policy and terms before any store release.

**Mobile engineering tasks**
- [x] Expo project, TypeScript, Expo Router navigation, secure token storage, API client (`mobile/`)
- [x] Shared look: colours, fonts, dark mode, icons, list rows, sheets, toasts (`mobile/src/theme.ts`, `mobile/src/ui/`)
- [x] Web preview for development (`npx expo start --web`), so screens can be checked without a phone
- [x] One shared copy of the money maths, categories and API types in `shared/`, used by website and app
- [x] App lint + type-check (`cd mobile; npm run check`)
- [ ] Deep links: `splitly://reset-password`, `magic-login`, `register?invite=`, `join/<token>`
- [ ] Point the app at a deployed server (needs hosting + HTTPS; a phone can't reach `localhost`)
- [ ] Development build for real phones (needed for push, biometrics, camera)
- [ ] App icons, splash, store listings (Google Play first, then App Store)
- [ ] Release builds with EAS (Expo Application Services)

## Left to do

### Features
- [ ] 3. Receipt scanning (OCR): read amount and items from a photo (needs an OCR service)
- [~] 18. Mobile app: React Native + Expo (see the Mobile app section and screen table)
- [ ] 19. App lock (PIN / biometrics), mainly for mobile
- [ ] Settle up in a different currency than the debt
- [ ] Push notifications on phones/browsers (in-app badge and email are done)

### Skipped on purpose
- 17. Splitwise Card, bank sync, peer-to-peer payments (need banking licences)

### Production readiness
- [ ] 22. Run on PostgreSQL (supported via DATABASE_URL, not tested yet)
- [ ] 23. Deployment: hosting, HTTPS, production settings, real email provider (SMTP settings are ready via env vars)
- [ ] 24. Stricter password rules (rate limiting on login/register/reset is done)
- [ ] 25. Git repository and CI that runs the tests

## Hardening (Dec 2026 review)
- [x] One login per device: logging out ends only that device, and really ends it on the server (`/auth/logout/`); a password change logs out everywhere
- [x] Payments can be edited (payer or receiver only), with history
- [x] Confirm dialogs work in the web preview (browser confirm boxes were blocked there), with a blurred backdrop
- [x] `DATABASE_URL` is actually used (it was ignored before); production refuses SQLite and turns on HTTPS-only settings when `DJANGO_DEBUG=0`
- [x] Privacy policy and terms: drafts in `docs/` (fill in the [brackets] and get them reviewed before release)
- [ ] Hosting: Render (API) + Neon (Postgres) + object storage for uploads + Cloudflare Pages (website) + Brevo (email, over HTTPS API); needs django-storages, WhiteNoise and an email API backend
- [ ] Account deletion and "export my data" (the privacy policy promises a way)
