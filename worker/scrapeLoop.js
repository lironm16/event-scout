#!/usr/bin/env node
// Long-running scrape worker for Railway (or any always-on host).
// Replaces the periodic scrape loop from bot/telegramBot.js — no Telegram.

require("dotenv").config({
  path: require("path").resolve(__dirname, "..", ".env.local"),
  override: true,
});
require("dotenv").config({
  path: require("path").resolve(__dirname, "..", ".env"),
});

const sentry = require("../lib/sentry");
sentry.init();

const http = require("http");
const { DateTime } = require("luxon");
const { firebaseAdminConfigured } = require("../lib/firebaseAdminConfigured");

function runScrapeCycle() {
  const { runScrapeCycle: cycle } = require("../lib/scrapeCycle");
  return cycle();
}

const SCRAPE_MIN_S = parseInt(process.env.SCRAPE_MIN_INTERVAL_S || "60", 10);
const SCRAPE_MAX_S = parseInt(process.env.SCRAPE_MAX_INTERVAL_S || "300", 10);
const ACTIVE_START_HOUR = parseInt(process.env.SCRAPE_ACTIVE_START_HOUR || "8", 10);
const ACTIVE_END_HOUR = parseInt(process.env.SCRAPE_ACTIVE_END_HOUR || "22", 10);
const STARTUP_DELAY_MS = parseInt(process.env.SCRAPE_STARTUP_DELAY_MS || "15000", 10);

function isInActiveWindow() {
  const hour = DateTime.now().setZone("Asia/Jerusalem").hour;
  return hour >= ACTIVE_START_HOUR && hour < ACTIVE_END_HOUR;
}

function msUntilActiveWindow() {
  const now = DateTime.now().setZone("Asia/Jerusalem");
  if (isInActiveWindow()) return 0;
  let target = now.set({
    hour: ACTIVE_START_HOUR,
    minute: 0,
    second: 0,
    millisecond: 0,
  });
  if (now.hour >= ACTIVE_END_HOUR) target = target.plus({ days: 1 });
  return Math.max(0, target.diff(now).milliseconds);
}

function pickJitteredDelayMs() {
  const wait = msUntilActiveWindow();
  if (wait > 0) return wait + Math.floor(Math.random() * 30 * 60 * 1000);
  const range = Math.max(1, SCRAPE_MAX_S - SCRAPE_MIN_S);
  return (SCRAPE_MIN_S + Math.floor(Math.random() * range)) * 1000;
}

function humanizeMs(ms) {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 90) return `${m}m${s % 60 ? ` ${s % 60}s` : ""}`;
  const h = Math.floor(m / 60);
  return `${h}h${m % 60 ? ` ${m % 60}m` : ""}`;
}

function scheduleNextScrape() {
  const ms = pickJitteredDelayMs();
  const at = DateTime.now()
    .setZone("Asia/Jerusalem")
    .plus({ milliseconds: ms })
    .toFormat("HH:mm:ss");
  console.log(`[Worker] Next scrape in ~${humanizeMs(ms)} (at ${at} Jerusalem)`);
  setTimeout(async () => {
    try {
      await runScrapeCycle();
    } catch (err) {
      console.error("[Worker] scrape cycle error:", err.message);
    }
    scheduleNextScrape();
  }, ms);
}

function startHealthServer() {
  const port = parseInt(process.env.PORT || "8080", 10);
  const server = http.createServer((req, res) => {
    if (req.url === "/health" || req.url === "/") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          role: "scrape-worker",
          time: new Date().toISOString(),
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port, () => {
    console.log(`[Worker] Health on :${port}/health`);
  });
  if (server.unref) server.unref();
}

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Worker] ${signal} — exiting`);
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startHealthServer();

if (!firebaseAdminConfigured()) {
  console.error(
    "[Worker] Missing Firebase Admin on Railway — add variable FIREBASE_SERVICE_ACCOUNT_JSON " +
      "(full JSON, same as Vercel) or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY. " +
      "Variables must be on this service (Worker), not only on Vercel.",
  );
  process.exit(1);
}

console.log(
  `[Worker] Scrape window ${ACTIVE_START_HOUR}:00–${ACTIVE_END_HOUR}:00 Jerusalem, ` +
    `interval ${SCRAPE_MIN_S}–${SCRAPE_MAX_S}s (jittered)`,
);

setTimeout(async () => {
  if (isInActiveWindow()) {
    try {
      await runScrapeCycle();
    } catch (err) {
      console.error("[Worker] initial scrape failed:", err.message);
    }
  }
  scheduleNextScrape();
}, STARTUP_DELAY_MS);