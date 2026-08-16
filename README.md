# Kara — Karamci Calendar & Hausa Historical Archive

Created by **Yahaya Karamci Dawanau**.

A standalone React + Vite web app: the Karamci Calendar, a Gregorian ↔ Karamci ↔
Hijri date converter, a Hausa historical archive (Tarihi: timeline, states,
chronicles), search, personal events (Al'amura), and an 18-language framework
— offline-first, with favorites and personal events persisted in the browser.

## Project structure

```
kara-app/
├── index.html          # Vite entry HTML
├── package.json
├── vite.config.js
├── src/
│   ├── main.jsx         # React entry point
│   ├── App.jsx          # The Kara app (all screens + calendar engine)
│   ├── index.css        # Minimal global reset
│   └── lib/
│       ├── storage.js   # localStorage-backed persistence
│       └── native.js    # Web equivalents for share/export/connectivity
└── public/
    ├── favicon-16.png, favicon-32.png, apple-touch-icon.png, icon-512.png
    └── manifest.json    # Installable web-app manifest
```

## Run it locally

Requires [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

## Build for production

```bash
npm run build
```

This outputs a static site to `dist/`. Preview the production build with:

```bash
npm run preview
```

Deploy the contents of `dist/` to any static host (Vercel, Netlify, GitHub
Pages, S3, etc.).

Includes a `manifest.json` and icons, so most browsers will also offer
"Install app" / "Add to Home Screen" for a standalone, app-like window —
no Android build step required for that.

## Android app (real APK)

See **[README-ANDROID.md](./README-ANDROID.md)**. Short version: push this
repo to GitHub and `.github/workflows/android-apk.yml` builds a real,
installable debug APK automatically — download it from the workflow run's
artifacts.

## Notes

- Favorites and personal events (Al'amura) are stored in the browser via
  `localStorage`, so they persist per device/browser but aren't synced across
  devices in this build.
- Hijri dates use the standard tabular (arithmetic) Islamic calendar, which
  may differ by a day from local moon-sighting.
- Reference point for the Karamci Calendar: **3 Nagarta 1614 = 28 July 2026**,
  with leap years following the Gregorian rule exactly.
