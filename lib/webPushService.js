// Web Push (VAPID) — adapted from my-hollaween-app patterns for Event Scout.
const webpush = require("web-push");
const supabase = require("./supabase");

const MAX_TITLE = 80;
const MAX_BODY = 280;
const SEND_CONCURRENCY = 8;

function clip(text, max) {
  const t = String(text || "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
  if (t.length <= max) return t;
  return `${t.slice(0, Math.max(0, max - 1)).trim()}…`;
}

function pushEnabled() {
  return process.env.WEB_PUSH_ENABLED !== "false";
}

function vapidKeys() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: process.env.VAPID_SUBJECT?.trim() || "mailto:event-scout@localhost",
  };
}

function configureWebPush() {
  const keys = vapidKeys();
  if (!keys) return null;
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  return keys;
}

function sanitizePayload(input) {
  const url = input.url && String(input.url).startsWith("/") ? input.url : "/";
  return {
    title: clip(input.title, MAX_TITLE) || "Event Scout",
    body: clip(input.body, MAX_BODY),
    url,
    topic: input.topic || "digest",
  };
}

function isDeadSubscription(statusCode) {
  return statusCode === 404 || statusCode === 410;
}

async function mapPool(items, limit, fn) {
  if (!items.length) return;
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

function parseSubscription(body) {
  if (!body || typeof body.endpoint !== "string" || !body.keys?.p256dh || !body.keys?.auth) {
    return null;
  }
  const topics = Array.isArray(body.topics)
    ? body.topics.map(String).filter(Boolean)
    : ["digest", "low_stock", "reminder"];
  return {
    endpoint: body.endpoint,
    keys: { p256dh: String(body.keys.p256dh), auth: String(body.keys.auth) },
    topics,
  };
}

async function saveSubscription(telegramId, sub) {
  if (!pushEnabled()) return 0;
  const row = {
    telegram_id: String(telegramId),
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    topics: sub.topics,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from("web_push_subscriptions")
    .upsert(row, { onConflict: "endpoint" });
  if (error) throw new Error(error.message);
  const { count } = await supabase
    .from("web_push_subscriptions")
    .select("*", { count: "exact", head: true })
    .eq("telegram_id", String(telegramId));
  return count ?? 0;
}

async function removeSubscription(endpoint) {
  if (!endpoint) return;
  await supabase.from("web_push_subscriptions").delete().eq("endpoint", endpoint);
}

async function listSubscriptionsForUser(telegramId) {
  const { data, error } = await supabase
    .from("web_push_subscriptions")
    .select("endpoint, p256dh, auth, topics")
    .eq("telegram_id", String(telegramId));
  if (error) throw new Error(error.message);
  return data || [];
}

async function sendToUser(telegramId, payloadInput, { topic } = {}) {
  if (!pushEnabled()) return { sent: 0, failed: 0 };
  const keys = configureWebPush();
  if (!keys) return { sent: 0, failed: 0, skipped: "no_vapid" };

  const payload = sanitizePayload(payloadInput);
  const subs = await listSubscriptionsForUser(telegramId);
  const filtered = subs.filter((s) => {
    if (!topic) return true;
    const topics = Array.isArray(s.topics) ? s.topics : [];
    return topics.length === 0 || topics.includes(topic);
  });

  let sent = 0;
  let failed = 0;
  const dead = [];

  await mapPool(filtered, SEND_CONCURRENCY, async (row) => {
    const subscription = {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    };
    try {
      await webpush.sendNotification(subscription, JSON.stringify({ ...payload, topic: topic || payload.topic }));
      sent++;
    } catch (err) {
      failed++;
      const code = err?.statusCode;
      if (isDeadSubscription(code)) dead.push(row.endpoint);
    }
  });

  if (dead.length) {
    await supabase.from("web_push_subscriptions").delete().in("endpoint", dead);
  }
  return { sent, failed };
}

module.exports = {
  pushEnabled,
  vapidKeys,
  configureWebPush,
  parseSubscription,
  saveSubscription,
  removeSubscription,
  listSubscriptionsForUser,
  sendToUser,
  sanitizePayload,
  publicVapidPublicKey() {
    return vapidKeys()?.publicKey || "";
  },
};