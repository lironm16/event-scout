#!/usr/bin/env node
/**
 * Copy all rows from Supabase (PostgREST) into Firestore / DATA_DIR tables.
 * Run once before cutting over: EVENT_SCOUT_DB=firestore (default when Firebase configured).
 *
 * Requires: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and Firestore creds or DATA_DIR.
 */
require("dotenv").config({ path: require("path").resolve(__dirname, "..", ".env") });

const { createClient } = require("@supabase/supabase-js");
const { replaceTable } = require("../lib/store/core");
const { firestoreConfigured } = require("../lib/firestore-admin");

const TABLES = [
  "profiles",
  "events",
  "locations",
  "labels",
  "umbrellas",
  "tickets",
  "event_watchers",
  "saved_events",
  "saved_searches",
  "saved_search_notifications",
  "event_feedback",
  "event_interests",
  "muted_notifications",
  "user_newsletter_state",
  "google_oauth_tokens",
  "pending_notifications",
  "low_stock_notifications",
  "event_reports",
  "reviews",
  "review_prompts",
  "request_traces",
  "web_push_subscriptions",
];

async function fetchAll(supabase, table) {
  const page = 1000;
  let from = 0;
  const out = [];
  for (;;) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + page - 1);
    if (error) {
      if (/does not exist|42P01|PGRST205/i.test(error.message)) return [];
      throw new Error(`${table}: ${error.message}`);
    }
    const rows = data || [];
    out.push(...rows);
    if (rows.length < page) break;
    from += page;
  }
  return out;
}

async function main() {
  if (!firestoreConfigured()) {
    console.error("Configure Firestore (FIREBASE_* or DATA_DIR) before migrating.");
    process.exit(1);
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the source export.");
    process.exit(1);
  }
  const supabase = createClient(url, key);
  for (const table of TABLES) {
    const rows = await fetchAll(supabase, table);
    if (!rows.length) {
      console.log(`[migrate] ${table}: (skip, 0 rows)`);
      continue;
    }
    await replaceTable(table, rows);
    console.log(`[migrate] ${table}: ${rows.length} rows`);
  }
  console.log("[migrate] done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});