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

  let dbBackend = "unknown";
  try {
    if (useFirestoreBackend()) dbBackend = dataDir && !firestoreRemoteConfigured() ? "file" : "firestore";
    else dbBackend = "unconfigured";
  } catch {
    dbBackend = "unconfigured";
  }

  if (dbBackend === "firestore") {
    if (!firebaseAdmin) {
      issues.push("Firestore backend selected but Firebase Admin credentials are missing.");
    }
    if (hasParts && !process.env.FIREBASE_PRIVATE_KEY.includes("BEGIN")) {
      warnings.push(
        "FIREBASE_PRIVATE_KEY may be malformed — paste the PEM with literal \\n newlines in Vercel.",
      );
    }
  } else if (dbBackend === "unconfigured") {
    issues.push("Database not configured — set Firebase Admin env vars or DATA_DIR for local dev.");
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

  if (!envSet("VAPID_PUBLIC_KEY") || !envSet("VAPID_PRIVATE_KEY")) {
    warnings.push("Web push (VAPID) not configured — push subscribe API returns 503 until VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY are set.");
  }

  return {
    time: new Date().toISOString(),
    vercel: onVercel,
    vercelEnv: process.env.VERCEL_ENV || null,
    dbBackend,
    codeVersion: "web-firestore-only-2",
    gitSha: process.env.VERCEL_GIT_COMMIT_SHA || null,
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
      DATA_DIR: dataDir,
      GOOGLE_OAUTH_CLIENT_ID: envSet("GOOGLE_OAUTH_CLIENT_ID"),
      VAPID_PUBLIC_KEY: envSet("VAPID_PUBLIC_KEY"),
      VAPID_PRIVATE_KEY: envSet("VAPID_PRIVATE_KEY"),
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
    const { todayISO } = require("./timeContext");
    const { parseLookaheadDays } = require("./scrapeDateRange");
    const { loadTable } = require("./store/core");
    const { groupIntoSeries } = require("./eventSeries");
    const all = await getAllEvents({ futureOnly: false });
    out.eventsInDb = Array.isArray(all) ? all.length : 0;

    const raw = await loadTable("events", { force: true });
    const today = todayISO();
    const to = require("./timeContext").addDaysISO(today, parseLookaheadDays());
    const future = raw.filter((r) => r.date && r.date >= today && !r.archived);
    const inWindow = future.filter((r) => r.date <= to);
    const seriesReps = groupIntoSeries(
      future.map((r) => ({ name: r.name, date: r.date, umbrella_slug: r.umbrella_slug, min_months: r.min_months, max_months: r.max_months })),
    ).length;
    out.catalogDiagnostics = {
      rawEventRows: raw.length,
      futureNonArchived: future.length,
      inScrapeHorizonWindow: inWindow.length,
      distinctSeriesInFuture: seriesReps,
      matcherFutureNonArchived: out.eventsInDb,
    };

    if (out.eventsInDb === 0) {
      out.warnings = [
        ...out.warnings,
        "events table is empty — wait for Railway scrape worker (or Vercel Cron / npm run check once); sign-in does not import events.",
      ];
    } else if (seriesReps < 10 && future.length > seriesReps * 3) {
      out.warnings = [
        ...out.warnings,
        `catalog used to show only ${seriesReps} series cards for ${future.length} occurrence rows — deploy catalog-occurrences build if the site still looks empty.`,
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