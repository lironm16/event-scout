// Web sign-in (Firebase Auth) — profiles stored in Firestore like Telegram users.
const supabase = require("./supabase");
const { verifyIdToken } = require("./db/auth");

function parseServiceAccount() {
  const { firestoreRemoteConfigured } = require("./firestore-admin");
  if (firestoreRemoteConfigured()) return true;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) return true;
  return Boolean(
    process.env.FIREBASE_PROJECT_ID?.trim() &&
      process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
      process.env.FIREBASE_PRIVATE_KEY?.trim(),
  );
}

function syntheticTelegramId(authUid) {
  return `web_${String(authUid).replace(/-/g, "").slice(0, 24)}`;
}

function publicWebConfig() {
  const apiKey = process.env.FIREBASE_WEB_API_KEY?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const authDomain =
    process.env.FIREBASE_AUTH_DOMAIN?.trim() ||
    (projectId ? `${projectId}.firebaseapp.com` : "");
  if (!apiKey || !projectId || !authDomain) {
    return { enabled: false };
  }
  return {
    enabled: true,
    firebase: {
      apiKey,
      authDomain,
      projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET?.trim() || `${projectId}.appspot.com`,
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID?.trim() || "",
      appId: process.env.FIREBASE_WEB_APP_ID?.trim() || "",
    },
  };
}

async function findProfileByAuthUid(authUid) {
  const { data, error } = await supabase
    .from("profiles")
    .select("telegram_id, first_name, email, auth_uid")
    .eq("auth_uid", authUid)
    .maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  return data;
}

async function findProfileByEmail(email) {
  const { data, error } = await supabase
    .from("profiles")
    .select("telegram_id, first_name, email, auth_uid")
    .eq("email", email)
    .maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  return data;
}

async function ensureProfileForDecodedUser(decoded) {
  const authUid = decoded.uid;
  const email = decoded.email?.trim().toLowerCase() || null;
  const firstName =
    decoded.name?.split(/\s+/)[0] ||
    (email ? email.split("@")[0] : null) ||
    "אורח";

  const byUid = await findProfileByAuthUid(authUid);
  if (byUid?.telegram_id) {
    return {
      telegramId: String(byUid.telegram_id),
      firstName: byUid.first_name || firstName,
      source: "web",
    };
  }

  if (email) {
    const byEmail = await findProfileByEmail(email);
    if (byEmail?.telegram_id && !byEmail.auth_uid) {
      await supabase
        .from("profiles")
        .update({ auth_uid: authUid })
        .eq("telegram_id", String(byEmail.telegram_id));
      return {
        telegramId: String(byEmail.telegram_id),
        firstName: byEmail.first_name || firstName,
        source: "web",
      };
    }
  }

  const telegramId = syntheticTelegramId(authUid);
  const row = {
    telegram_id: telegramId,
    auth_uid: authUid,
    email,
    first_name: firstName,
    user_context: {},
    last_seen: new Date().toISOString(),
  };
  const { error: ins } = await supabase.from("profiles").upsert(row, { onConflict: "telegram_id" });
  if (ins) throw new Error(ins.message);

  return { telegramId, firstName, source: "web" };
}

async function verifyAccessToken(accessToken) {
  if (!parseServiceAccount()) {
    throw new Error("Web sign-in is not configured on the server");
  }
  const decoded = await verifyIdToken(accessToken);
  return ensureProfileForDecodedUser(decoded);
}

module.exports = {
  publicWebConfig,
  verifyAccessToken,
  ensureProfileForDecodedUser,
  syntheticTelegramId,
};