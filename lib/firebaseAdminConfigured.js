// Lightweight check — does not initialize Firestore or load lib/supabase.js.
function firebaseAdminConfigured() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) return true;
  const project = process.env.FIREBASE_PROJECT_ID?.trim();
  const email = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const key = process.env.FIREBASE_PRIVATE_KEY?.trim();
  return !!(project && email && key);
}

module.exports = { firebaseAdminConfigured };