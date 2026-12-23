# Event Scout

Standalone **web PWA** for family events in Israel: Firebase sign-in, preferences and saved events in **Firestore**, hosted on **Vercel**. **Ingest is separate from the website:** Smarticket + city data are updated by a scheduled scrape (not when users open the app).

### Firestore

1. Firebase Console → **Firestore** → create DB (e.g. Tel Aviv `me-west1`).
2. Vercel env: `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` (or split `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`), plus web app vars (`FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_APP_ID`, …).
3. **Events (scheduled ingest):**
   - **GitHub Actions (recommended):** add repo secret `FIREBASE_SERVICE_ACCOUNT_JSON` (same JSON as Vercel). Workflow `.github/workflows/scrape-hourly.yml` runs **`npm run check` every hour** — fully independent of Vercel.
   - **Vercel Cron:** `vercel.json` calls `GET /api/cron/scrape` hourly (needs Firebase env on Vercel; max ~5 min per run on Pro). Optional `CRON_SECRET` for manual triggers: `Authorization: Bearer …`.
   - **One-time / manual:** `npm run check` locally with Firebase in `.env`.

4. **Web push (optional):** `npx web-push generate-vapid-keys` → set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` on Vercel. Users tap 🔔 after sign-in.

### Local

```bash
npm install
cp .env.example .env   # fill Firebase; optional DATA_DIR=./data for offline tables
npm run check          # scrape into Firestore / DATA_DIR
npm start              # catalog on http://localhost:3000
```

### Deploy (Vercel)

`vercel.json` + `api/index.js`. Framework: **Node**. Diagnostics: `GET /api/setup-check` on your deployment (no secrets in response).

### Web auth

Firebase Console → **Authentication** → Google / Facebook / Email link. Add your Vercel host under **Authorized domains**.

Legacy **Telegram bot** and **Supabase** backends have been removed from this repo.