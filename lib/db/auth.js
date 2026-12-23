const { getAuth } = require("firebase-admin/auth");
const { ensureFirebaseApp, firestoreRemoteConfigured } = require("../firestore-admin");

function authAdminReady() {
  return firestoreRemoteConfigured() || Boolean(process.env.FIREBASE_PROJECT_ID?.trim());
}

async function verifyIdToken(token) {
  if (!authAdminReady()) {
    throw new Error("Firebase Auth is not configured on the server");
  }
  ensureFirebaseApp();
  return getAuth().verifyIdToken(token);
}

module.exports = { verifyIdToken };