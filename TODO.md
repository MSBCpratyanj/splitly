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

### Phase 2: imports
- [x] Bank / card statement import (CSV): finds the columns, cleans UPI names, guesses categories, flags duplicates; you review every row
- [ ] PDF statement import (every bank's layout differs; after CSV)
- [x] "Was this shared?": split an imported transaction, or move a personal expense into a group/friend expense
- [x] Income entries and a monthly cash-flow view (money in, spent, left over)

### Phase 3: needs business decisions first
- [ ] Bank linking through RBI's Account Aggregator system (needs an aggregator partner)
- [ ] Android app (reading bank SMS is heavily restricted by Google Play; most finance apps aren't allowed)
- [ ] Credit offers only through a licensed partner (Splitly must never lend or hold money itself)

## Left to do

### Features
- [ ] 3. Receipt scanning (OCR): read amount and items from a photo (needs an OCR service)
- [ ] 18. Mobile app (React Native or installable web app)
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
