// Non-secret deployment checklist for Vercel / hosted catalog (operator-only diagnostics).
const { firestoreRemoteConfigured } = require("./firestore-admin");
const { useFirestoreBackend } = require("./db/client");
const webAuth = require("./webAuth");

function envSet(name) {
  const v = process.env[name];
  return typeof v === "string" ? v.trim().length > 0 : Boolean(v);
}

function buildSetupCheckBase() {
  const hasJson = envSet("FIREBASE_SERVICE_ACCOUNT_JSON");
  const hasParts =
    envSet("FIREBASE_PROJECT_ID") &&
    envSet("FIREBASE_CLIENT_EMAIL") &&
    envSet("FIREBASE_PRIVATE_KEY");
  const firebaseAdmin = hasJson || hasParts;
  const dataDir = envSet("DATA_DIR");
  const onVercel = process.env.VERCEL === "1";

  const webCfg = webAuth.publicWebConfig();
  const issues = [];
  const warnings = [];

  if (onVercel && dataDir) {
    issues.push(
      "DATA_DIR is set on Vercel — each function is ephemeral; remove DATA_DIR and use Firebase Admin only.",
    );
  }

  const dbMode = process.env.EVENT_SCOUT_DB?.trim() || "(auto)";
  let dbBackend = "unknown";
  try {
    if (process.env.EVENT_SCOUT_DB === "supabase") dbBackend = "supabase";
    else if (useFirestoreBackend()) dbBackend = "firestore";
    else if (dataDir) dbBackend = "file";
    else dbBackend = "unconfigured";
  } catch {
    dbBackend = "unconfigured";
  }

  if (dbBackend === "supabase") {
    if (!envSet("SUPABASE_URL") || !envSet("SUPABASE_SERVICE_ROLE_KEY")) {
      issues.push("EVENT_SCOUT_DB=supabase (or auto fell back) but Supabase env vars are missing.");
    }
  } else if (dbBackend === "firestore") {
    if (!firebaseAdmin) {
      issues.push("Firestore backend selected but Firebase Admin credentials are missing.");
    }
    if (hasParts && !process.env.FIREBASE_PRIVATE_KEY.includes("BEGIN")) {
      warnings.push(
        "FIREBASE_PRIVATE_KEY may be malformed — paste the PEM with literal \\n newlines in Vercel.",
      );
    }
  } else if (dbBackend === "unconfigured") {
    issues.push(
      "Database not configured — set Firebase Admin env vars (or SUPABASE_* with EVENT_SCOUT_DB=supabase).",
    );
  }

  if (!webCfg.enabled) {
    issues.push(
      "Web sign-in / Firebase client: set FIREBASE_WEB_API_KEY and FIREBASE_PROJECT_ID (FIREBASE_WEB_APP_ID recommended).",
    );
  }

  if (!envSet("FIREBASE_WEB_APP_ID")) {
    warnings.push("FIREBASE_WEB_APP_ID is empty — some Firebase features expect it; Auth usually still works.");
  }

  if (!envSet("GOOGLE_OAUTH_CLIENT_ID")) {
    warnings.push("Google Calendar OAuth vars unset — catalog works; newsletter calendar connect will not.");
  }

  if (!envSet("VAPID_PUBLIC_KEY")) {
    warnings.push("VAPID keys unset — browser push notifications disabled.");
  }

  return {
    time: new Date().toISOString(),
    vercel: onVercel,
    vercelEnv: process.env.VERCEL_ENV || null,
    dbBackend,
    eventScoutDbMode: dbMode,
    webAuthEnabled: webCfg.enabled,
    firebaseAdminConfigured: firebaseAdmin,
    envPresent: {
      FIREBASE_PROJECT_ID: envSet("FIREBASE_PROJECT_ID"),
      FIREBASE_CLIENT_EMAIL: envSet("FIREBASE_CLIENT_EMAIL"),
      FIREBASE_PRIVATE_KEY: envSet("FIREBASE_PRIVATE_KEY"),
      FIREBASE_SERVICE_ACCOUNT_JSON: hasJson,
      FIREBASE_WEB_API_KEY: envSet("FIREBASE_WEB_API_KEY"),
      FIREBASE_AUTH_DOMAIN: envSet("FIREBASE_AUTH_DOMAIN"),
      FIREBASE_WEB_APP_ID: envSet("FIREBASE_WEB_APP_ID"),
      FIREBASE_MESSAGING_SENDER_ID: envSet("FIREBASE_MESSAGING_SENDER_ID"),
      FIREBASE_STORAGE_BUCKET: envSet("FIREBASE_STORAGE_BUCKET"),
      FIRESTORE_DATABASE_ID: envSet("FIRESTORE_DATABASE_ID"),
      FIRESTORE_SCOPE_ID: envSet("FIRESTORE_SCOPE_ID"),
      EVENT_SCOUT_DB: envSet("EVENT_SCOUT_DB"),
      DATA_DIR: dataDir,
      SUPABASE_URL: envSet("SUPABASE_URL"),
      SUPABASE_SERVICE_ROLE_KEY: envSet("SUPABASE_SERVICE_ROLE_KEY"),
      GOOGLE_OAUTH_CLIENT_ID: envSet("GOOGLE_OAUTH_CLIENT_ID"),
      VAPID_PUBLIC_KEY: envSet("VAPID_PUBLIC_KEY"),
      TELEGRAM_TOKEN: envSet("TELEGRAM_TOKEN"),
    },
    issues,
    warnings,
    firestoreRemote: firestoreRemoteConfigured(),
  };
}

async function enrichSetupCheckAsync(base) {
  const out = { ...base, firestoreReachable: null, eventsInDb: null };

  if (base.dbBackend === "firestore" && base.firebaseAdminConfigured) {
    try {
      const { resolveAdminFirestore } = require("./firestore-admin");
      await resolveAdminFirestore();
      out.firestoreReachable = true;
    } catch (err) {
      out.firestoreReachable = false;
      out.issues = [...out.issues, `Firestore connection failed: ${err.message}`];
    }
  }

  try {
    const { getAllEvents } = require("../bot/matchingService");
    const all = await getAllEvents({ futureOnly: false });
    out.eventsInDb = Array.isArray(all) ? all.length : 0;
    if (out.eventsInDb === 0) {
      out.warnings = [
        ...out.warnings,
        "events table is empty — run npm run check locally (Firebase creds) or keep the bot scraping; sign-in does not import events.",
      ];
    }
  } catch (err) {
    out.eventsInDb = null;
    out.issues = [...out.issues, `Could not read events: ${err.message}`];
  }

  out.ready = out.issues.length === 0;
  return out;
}

async function runSetupCheck() {
  return enrichSetupCheckAsync(buildSetupCheckBase());
}

module.exports = { runSetupCheck, buildSetupCheckBase };