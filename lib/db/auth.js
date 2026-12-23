const { getAuth } = require("firebase-admin/auth");
const { firestoreRemoteConfigured, ensureFirebaseApp } = require("../firestore-admin");

async function verifyIdToken(token) {
  if (!firestoreRemoteConfigured()) {
    throw new Error("Firebase Auth requires Firestore remote credentials");
  }
  ensureFirebaseApp();
  return getAuth().verifyIdToken(token);
}

module.exports = { verifyIdToken };