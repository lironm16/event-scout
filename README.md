# Event Scout

Standalone **web PWA** for family events in Israel: Firebase sign-in, preferences and saved events in **Firestore**, hosted on **Vercel**. **Ingest is separate from the catalog** — a long-running **scrape worker** (Railway) updates Firestore on the same schedule the Telegram bot used.

### Firestore

1. Firebase Console → **Firestore** → create DB (e.g. Tel Aviv `me-west1`).
2. Vercel env: `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` (or split `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`), plus web app vars (`FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_APP_ID`, …).

### Scheduled ingest (Railway — primary)

Deploy the repo on **Railway** using the root `Dockerfile`. The container runs `worker/scrapeLoop.js`:

| Phase | What |
|--------|------|
| **Window** | **08:00–22:00** Israel (env `SCRAPE_ACTIVE_*`) |
| **Interval** | **60–300 s** jitter (`SCRAPE_MIN_INTERVAL_S` / `SCRAPE_MAX_INTERVAL_S`) |
| **Each cycle** | `api/check` → `api/enrich` → Gemini batch (`enrichPendingEvents`) |

**Railway env** on the **scrape worker service** (not Vercel — Railway does not inherit Vercel vars):

| Variable | Required |
|----------|----------|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | **Yes** — paste the full JSON from Firebase → Project settings → Service accounts (same value as on Vercel) |
| `GEMINI_API_KEY` | Recommended (enrichment) |

Or split: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (`\n` in the key as literal `\n`).

Old Railway vars such as `SUPABASE_URL` are **not** used anymore.

Optional timing — see `.env.example` (`SCRAPE_*`).

**Smarticket date range:** from **today** forward with **no 45-day cap**. The API still requires an `end` date; default is **~3 years** ahead (`SCRAPE_LOOKAHEAD_DAYS=0` or unset). Set `SCRAPE_LOOKAHEAD_DAYS=90` only if you want a shorter fetch.

Health: `GET /health` on Railway `PORT`.

**Fallback:** Vercel Cron hits `GET /api/cron/scrape` hourly (check only, ~5 min max). GitHub Actions workflow is optional.

**One-off:** `npm run check` locally with Firebase in `.env`.

### Map view

The catalog map uses **Leaflet + OpenStreetMap** (no Google Maps key for tiles). Pins need event coordinates from scraping/geocoding. Optional **`GOOGLE_PLACES_API_KEY`** on Vercel and Railway improves venue geocoding (more pins); without it, Nominatim/Gemini fallbacks still run.

### Web push (optional)

`npx web-push generate-vapid-keys` → `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` on **Vercel**. Users tap 🔔 after sign-in.

### Local

```bash
npm install
cp .env.example .env   # fill Firebase; optional DATA_DIR=./data for offline tables
npm run worker         # long-running scrape loop (like Railway)
npm run check          # single scrape pass
npm start              # catalog on http://localhost:3000
```

### Deploy (Vercel)

`vercel.json` + `api/index.js`. Framework: **Node**. Diagnostics: `GET /api/setup-check` on your deployment (no secrets in response).

### Web auth

Firebase Console → **Authentication** → Google / Facebook / Email link. Add your Vercel host under **Authorized domains**.