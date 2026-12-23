// Firebase Admin bootstrap — patterns aligned with my-hollaween-app.
const { cert, getApp, getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

let firestore = null;
let resolvePromise = null;

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (!projectId || !clientEmail || !privateKey) return null;
  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, "\n"),
  };
}

function ensureFirebaseApp() {
  const account = parseServiceAccount();
  if (!account) throw new Error("FIRESTORE_NOT_CONFIGURED");
  if (!getApps().length) {
    initializeApp({ credential: cert(account) });
  }
  return getApp();
}

function candidateDatabaseIds() {
  const explicit = process.env.FIRESTORE_DATABASE_ID?.trim();
  if (explicit) return [explicit];
  return ["(default)", "default"];
}

function firestoreRemoteConfigured() {
  if (process.env.DATA_DIR?.trim()) return false;
  return parseServiceAccount() !== null;
}

function firestoreConfigured() {
  return firestoreRemoteConfigured() || Boolean(process.env.DATA_DIR?.trim());
}

function scopeDocId() {
  return process.env.FIRESTORE_SCOPE_ID?.trim() || "default";
}

function isNotFoundError(error) {
  const code = error?.code;
  return code === 5 || code === "not-found" || code === "NOT_FOUND";
}

async function probeDatabase() {
  ensureFirebaseApp();
  for (const id of candidateDatabaseIds()) {
    const db = getFirestore(getApp(), id);
    try {
      await db.collection("_es_firestore_probe").limit(1).get();
      firestore = db;
      return db;
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
  }
  throw new Error("FIRESTORE_NOT_FOUND");
}

async function resolveAdminFirestore() {
  if (firestore) return firestore;
  if (!resolvePromise) resolvePromise = probeDatabase();
  return resolvePromise;
}

function getAdminFirestore() {
  if (firestore) return firestore;
  ensureFirebaseApp();
  firestore = getFirestore(getApp(), candidateDatabaseIds()[0]);
  return firestore;
}

function scopeRoot() {
  return getAdminFirestore().collection("eventScoutScopes").doc(scopeDocId());
}

function tableCollection(table) {
  return scopeRoot().collection("tables").doc(table).collection("rows");
}

function metaDoc(name) {
  return scopeRoot().collection("meta").doc(name);
}

module.exports = {
  firestoreConfigured,
  firestoreRemoteConfigured,
  scopeDocId,
  ensureFirebaseApp,
  resolveAdminFirestore,
  getAdminFirestore,
  scopeRoot,
  tableCollection,
  metaDoc,
};