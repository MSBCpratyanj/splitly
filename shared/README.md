# shared

Code used by both the website (`frontend/`) and the mobile app (`mobile/`), so the two can't drift apart:

- `money.ts`: formatting and the split preview (largest-remainder rounding, as on the server)
- `categories.ts`: the category tree, labels, your own categories
- `types.ts`: the shapes the API returns

Each app has a one-line `src/money.ts` etc. that re-exports from here, so imports inside the apps stay the same.
The tests run with the website's tests (`cd frontend; npx vitest run`).
Plain TypeScript only: no React, no imports from either app.
