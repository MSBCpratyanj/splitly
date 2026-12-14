# Splitly mobile (React Native + Expo)

Native Android and iPhone app for Splitly, using the same back end as the website. Screen list and progress: see
`../TODO.md` (Mobile app section).

## Run it

1. Start the back end (`../backend`, `manage.py runserver`). For a **real phone**, run it so the phone can reach it and
   allow your computer's Wi-Fi address:
   ```powershell
   $env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,10.0.2.2,192.168.1.50"   # use your own LAN IP
   .venv\Scripts\python.exe manage.py runserver 0.0.0.0:8000
   ```
2. Tell the app where the server is (a phone can't use `localhost`): copy `.env.example` to `.env` and set
   `EXPO_PUBLIC_API_URL=http://192.168.1.50:8000`. The Android emulator works with no setting (it uses `10.0.2.2`).
3. Start the app:
   ```powershell
   cd mobile
   npm install
   npx expo start
   ```
   Press `a` for an Android emulator, or scan the QR code with the Expo Go app on your phone.

Later features (push notifications, biometric lock, camera) need a *development build* instead of Expo Go.

## Preview in a browser (development only)

```powershell
npx expo start --web --port 8081
```

Same screens, rendered in the browser; good for quick checks. The back end must allow `http://localhost:8081`
(it does by default in development). Native-only bits (date picker dialogs, secure storage) use simple web stand-ins.

## Checks

```powershell
npm run typecheck
npx expo export --platform android --output-dir ../.mobile-export   # does the whole app bundle?
```

## Layout

- `src/app/` - screens (Expo Router: each file is a route). `(auth)` = signed out, `(app)` = signed in.
- `src/ui/` - shared pieces (Text, Button, Input, Screen).
- `src/api.ts`, `src/auth.tsx` - server calls and login state; the token is kept in the phone's secure storage.
- `src/theme.ts` - same palette and fonts as the website, light and dark.

## Deep links

`splitly://reset-password?uid=..&token=..`, `splitly://magic-login?uid=..&token=..`, `splitly://register?invite=..`.
Emails currently link to the website. Opening them in the app needs app links on a real domain (after deployment).
