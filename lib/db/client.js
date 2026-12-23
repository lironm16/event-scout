const { firestoreConfigured } = require("../firestore-admin");
const { QueryBuilder } = require("./query-builder");
const { runRpc } = require("./rpc-handlers");
const { verifyIdToken } = require("./auth");

function useFirestoreBackend() {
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

let cached = null;

function getDbClient() {
  if (cached) return cached;
  if (!useFirestoreBackend()) {
    throw new Error(
      "Database not configured: set Firebase Admin (FIREBASE_* or FIREBASE_SERVICE_ACCOUNT_JSON) or DATA_DIR for local file-backed tables.",
    );
  }
  cached = createFirestoreShim();
  console.log("[DB] Using firestore backend");
  return cached;
}

module.exports = { getDbClient, useFirestoreBackend };