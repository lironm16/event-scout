# Event Scout

Monitors Smarticket events, syncs ticket data, and alerts families via Telegram and (optionally) a standalone web PWA with push notifications. **Primary database:** Firestore (file-backed `DATA_DIR` for local dev) — same style as [my-hollaween-app](https://github.com/lironm16/my-hollaween-app). Legacy Supabase remains supported via `EVENT_SCOUT_DB=supabase`.

### Firestore + local dev

1. **Production / Vercel:** set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (or `FIREBASE_SERVICE_ACCOUNT_JSON`).
2. **Local:** `DATA_DIR=./data` in `.env.local` — tables persist under `data/event-scout-db.json` without touching cloud Firestore.
3. **Migrate from Supabase once:** `npm run migrate:firestore` (requires both Supabase and Firestore/DATA_DIR).

### Deploy web catalog on Vercel

The repo includes `vercel.json` + `api/index.js` (Express serverless). Connect the GitHub repo; set the same env vars as Railway for Supabase/Firebase, Gemini, VAPID keys, etc. The catalog is served at `/` and `/miniapp` (Telegram Mini App path unchanged).

### Web sign-in (sync profile & saved events across devices)

The public catalog is a **standalone website** (like my-hollaween-app): users sign in with **Google** or an **email magic link** (Firebase Auth). Profiles live in Firestore with `auth_uid` and an internal user id (`web_…`). JSON APIs are under **`/api/*`** (`/miniapp/*` remains a legacy alias).

1. In [Firebase Console](https://console.firebase.google.com/) → **Authentication** → Sign-in method: enable **Google** and **Email link**.
2. Add your Vercel domain under **Authorized domains**.
3. Set server env: `FIREBASE_PROJECT_ID`, service account creds, plus **`FIREBASE_WEB_API_KEY`** and **`FIREBASE_WEB_APP_ID`** (Project settings → Web app). Optional: `FIREBASE_AUTH_DOMAIN`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_STORAGE_BUCKET`.
4. Users tap **🔐** in the header; preferences, saves, and profile edits persist server-side instead of only in `localStorage`.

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

## Test bot vs Production bot

Two independent Telegram bots run from this one codebase — a **test** bot and a
**production** bot. The split is entirely env-var driven; there are no
code branches per environment.

Per-environment env vars:

| Var | Production | Test |
|---|---|---|
| `TELEGRAM_TOKEN` | prod bot token (@BotFather) | test bot token |
| `MINIAPP_URL` | `https://<prod-host>/miniapp` | `https://<test-host>/miniapp` |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | prod project | **separate** test project (recommended — otherwise test actions mutate prod profiles/watches) |

Recommended Railway setup — **two services**:

- **Production service** deploys from `main`, with the prod token + prod
  `MINIAPP_URL`.
- **Test service** deploys from `development`, with the test token + test
  `MINIAPP_URL`.

Workflow: push to `development` → verified on the test bot → merge `development`
into `main` → goes live on production.

Hard rules / gotchas:

- **One process per token.** Two processes polling the same
  `TELEGRAM_TOKEN` cause a `409: terminated by other getUpdates` crash.
  Never run Railway + local on the same token.
- Each bot's `MINIAPP_URL` host must be registered in **@BotFather →
  Bot Settings → Mini App / Domain** for THAT bot, or the Mini App won't
  open / won't receive `initData`.
- **Shared web deployment (optional):** to avoid a second web deploy, point
  the test bot's `MINIAPP_URL` at the production host and add the test bot
  token to **`TELEGRAM_MINIAPP_EXTRA_TOKENS`** (comma-separated) on the
  production service — `lib/miniAppAuth.js` validates `initData` against
  every listed token. (Trade-off: the test bot then uses prod code + prod
  DB for the Mini App.)
- **Local dev:** `bot/telegramBot.js` loads `.env.local` before `.env`, so
  put the test token + a tunnel `MINIAPP_URL` in `.env.local`. The Mini App
  needs HTTPS + a @BotFather-registered domain (e.g. cloudflared/ngrok) —
  `localhost` won't inject `initData`.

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
     - Production (Railway): `https://<your-app>.up.railway.app/oauth/google/callback`
     - Local dev (via ngrok / cloudflared): `https://<your-tunnel>/oauth/google/callback`
2. Set the three env vars in `.env` (or Railway variables):
   - `GOOGLE_OAUTH_CLIENT_ID`
   - `GOOGLE_OAUTH_CLIENT_SECRET`
   - `GOOGLE_OAUTH_REDIRECT_URI`
3. Restart the bot. `lib/oauthServer.js` will boot on `$PORT` (Railway
   provides this automatically; local default is `3000`).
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
