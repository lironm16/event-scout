const { createClient: createSupabaseClient } = require("@supabase/supabase-js");
const { firestoreConfigured } = require("../firestore-admin");
const { QueryBuilder } = require("./query-builder");
const { runRpc } = require("./rpc-handlers");
const { verifyIdToken } = require("./auth");

function useFirestoreBackend() {
  if (process.env.EVENT_SCOUT_DB === "supabase") return false;
  if (process.env.EVENT_SCOUT_DB === "firestore") return true;
  return firestoreConfigured();
}

function createFirestoreShim() {
  return {
    from(table) {
      return new QueryBuilder(table);
    },
    async rpc(name, params) {
      try {
        const data = await runRpc(name, params);
        return { data, error: null };
      } catch (err) {
        return { data: null, error: { message: err.message } };
      }
    },
    auth: {
      async getUser(accessToken) {
        try {
          const user = await verifyIdToken(accessToken);
          return { data: { user }, error: null };
        } catch (err) {
          return { data: { user: null }, error: { message: err.message } };
        }
      },
    },
  };
}

function createLegacySupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Database not configured: set Firestore (FIREBASE_* or DATA_DIR) or Supabase (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).",
    );
  }
  return createSupabaseClient(url, key);
}

let cached = null;

function getDbClient() {
  if (cached) return cached;
  cached = useFirestoreBackend() ? createFirestoreShim() : createLegacySupabase();
  const mode = useFirestoreBackend() ? "firestore" : "supabase";
  console.log(`[DB] Using ${mode} backend`);
  return cached;
}

module.exports = { getDbClient, useFirestoreBackend };