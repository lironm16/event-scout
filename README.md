# Event Scout

Monitors Smarticket events, syncs ticket data, and alerts families via Telegram and (optionally) a standalone web PWA with push notifications. **Primary database:** Firestore (file-backed `DATA_DIR` for local dev) — same style as [my-hollaween-app](https://github.com/lironm16/my-hollaween-app). Legacy Supabase remains supported via `EVENT_SCOUT_DB=supabase`.

### Firestore + local dev

1. **Create the database (once):** Firebase Console → **Build → Firestore Database → Create database** (production mode is fine). Choose **Tel Aviv** (`me-west1`) — good latency for Israel and fine for Vercel. **Location cannot be changed later.** Until the DB exists, the catalog cannot load events.
2. **Production / Vercel:** set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (or `FIREBASE_SERVICE_ACCOUNT_JSON`).
3. **Event data (no Supabase migration):** on a machine with Firebase Admin env vars, run `npm run check` once (and keep the **bot** or a cron running it on a schedule). That scrapes Smarticket/city APIs and writes into Firestore. Sign-in on the site only creates **user** profiles.
4. **Local:** `DATA_DIR=./data` in `.env.local` — file-backed tables without cloud Firestore.

### Deploy web catalog on Vercel

The repo includes `vercel.json` + `api/index.js` (Express serverless). Connect the GitHub repo, set **Framework preset: Node / Other** (not Container). Add Firebase (and any DB) env vars in the Vercel dashboard. The catalog is at `/`; APIs at `/api/*` (`/miniapp/*` is a legacy alias).

### Web sign-in (sync profile & saved events across devices)

The public catalog is a **standalone website** (like my-hollaween-app): users sign in with **Google**, **Facebook**, or an **email magic link** (Firebase Auth). Profiles live in Firestore with `auth_uid` and an internal user id (`web_…`). JSON APIs are under **`/api/*`** (`/miniapp/*` remains a legacy alias).

1. [Firebase Console](https://console.firebase.google.com/) → **Authentication** → **Sign-in method**: enable **Google**, **Facebook**, and **Email link** (passwordless).
   - **Facebook:** app at [developers.facebook.com](https://developers.facebook.com/) with **Facebook Login** → paste **App ID** and **App secret** into Firebase’s Facebook provider. In Meta **Facebook Login → Settings**, add **Valid OAuth Redirect URIs** from Firebase (e.g. `https://event-scout-9ae39.firebaseapp.com/__/auth/handler`).
2. **Authentication** → **Settings** → **Authorized domains**: your Vercel host (+ custom domain).
3. Vercel env: `FIREBASE_PROJECT_ID`, service account, **`FIREBASE_WEB_API_KEY`**, **`FIREBASE_WEB_APP_ID`**, etc.
4. Users tap **🔐**; preferences, saves, and profile persist server-side.

The Telegram **bot** can still run for alerts and chat; the web catalog no longer uses Telegram Mini App `initData`.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

3. Create an `events` table in your Supabase project:

```sql
create table events (
  id          text primary key,
  name        text not null,
  date        timestamptz,
  venue       text,
  tickets_left integer not null default 0,
  url         text,
  updated_at  timestamptz default now()
);
```

4. Run the checker:

```bash
npm run check
```

## Hosting split (Vercel + bot)

| Piece | Where | Notes |
|--------|--------|--------|
| **Web catalog + `/api` + Google OAuth callback** | **Vercel** | `api/index.js`, env vars in Vercel project settings |
| **Telegram bot** (optional) | Any **long-running** Node host, or local | `npm run bot` — **not** Vercel serverless (Telegraf long-polling) |

**Bot env when the site is on Vercel:**

- `SITE_URL=https://<your-app>.vercel.app` — menu button + newsletter links
- `SKIP_EMBEDDED_HTTP=1` — do not bind `PORT` in the bot process (HTTP lives on Vercel)
- Same Firestore/Supabase + `TELEGRAM_TOKEN` as needed for alerts

**Test vs production bots** — two `@BotFather` tokens, env-only (no code branches):

| Var | Production | Test |
|---|---|---|
| `TELEGRAM_TOKEN` | prod token | test token |
| `SITE_URL` | prod Vercel URL | test preview URL or shared prod URL |

**Rules:**

- **One `getUpdates` poll per token.** Never run two processes with the same `TELEGRAM_TOKEN` (409 conflict).
- **Local dev:** `.env.local` overrides `.env`. Full stack locally: leave `SKIP_EMBEDDED_HTTP` unset and use `dev.sh` (ngrok) or `vercel dev` for the web half.

## Newsletter + Google Calendar

The bot delivers personalised event alerts on an **immediate-with-5-min-buffer**
cadence: as soon as a newly-discovered event qualifies for a user
(audience/age/access/proximity/no series-suppression), it lands in
that user's buffer. After 5 minutes the buffer flushes — as a single
card (1 event) or as a multi-select newsletter (≥ 2 events).
Low-stock alerts (≤9 tickets) bypass the buffer entirely. Users can
mark batches for bulk actions and add them straight into Google
Calendar.

### Database migrations

Apply (in order) before the newsletter / calendar features start working:

```sql
-- sql/047_newsletter_state.sql — newsletter delivery state,
-- low-stock dedup, events.first_seen_at column.
-- sql/048_google_oauth.sql — google_oauth_tokens table for the
-- per-user Calendar integration.
```

### Google Calendar OAuth

To enable the "📅 הוסיפי ליומן" bulk action in the newsletter:

1. In [Google Cloud Console](https://console.cloud.google.com):
   - Enable the **Google Calendar API**.
   - Create an **OAuth 2.0 Client ID** (type: Web application).
   - Add an **Authorized redirect URI** matching your deployment:
     - Vercel: `https://<your-app>.vercel.app/oauth/google/callback`
     - Local embedded server: `http://localhost:3000/oauth/google/callback` (or ngrok URL)
2. Set on **Vercel** (or local `.env` if not using Vercel for OAuth):
   - `GOOGLE_OAUTH_CLIENT_ID`
   - `GOOGLE_OAUTH_CLIENT_SECRET`
   - `GOOGLE_OAUTH_REDIRECT_URI`
3. With the site on Vercel, OAuth runs there automatically — no bot restart needed for the callback URL.
4. In Telegram: `/connect_calendar` → tap the **Google התחברות** button
   → grant access. The bot replies with a ✅ confirmation once tokens
   land.

### Newsletter commands

- `/newsletter_off` — pause delivery for your account (low-stock
  alerts continue independently).
- `/newsletter_on` — re-enable it.
- `/newsletter_now` — admin only (`TELEGRAM_CHAT_ID`). Forces an
  immediate digest delivery to the caller across the
  "new-since-`last_sent_at`" window, useful for testing copy /
  content. Bumps `last_sent_at` like a normal delivery would.

### Filtering: "I know this event" (recurring suppression)

Tapping `❌ לא מתאים → 🔁 מכירה — אירוע חוזר` on any card writes the
event's series identity (`name + location_key`) into
`profile.user_context.known_series`. Future buffers + digests
suppress every event whose series key matches. Cap is FIFO 100 per
user — the most recent suppressions stay; the oldest get evicted
when the list overflows.

### Low-stock alerts

Independent of the weekly digest: any event whose stock crosses to
**≤ 9 tickets** triggers an immediate push to interested users
(per-event watchers + saved-search topic matches). Dedup is per
`(event_id, telegram_id)` so a stock value bouncing around the
threshold never re-pings the same user.
