const webAuth = require("./webAuth");

/**
 * Telegram Mini App initData OR Firebase Bearer token (web PWA).
 * @param {import("express").Request} req
 * @param {"query"|"body"|"either"} source
 * @param {(initData: string) => object} verifyInitData
 */
async function identityFromRequest(req, source, verifyInitData) {
  const auth = req.headers?.authorization;
  if (auth && /^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    return webAuth.verifyAccessToken(token);
  }
  const raw =
    source === "query"
      ? req.query?.initData
      : source === "body"
        ? req.body?.initData
        : req.query?.initData ||
          req.body?.initData ||
          req.headers?.["x-telegram-init-data"];
  if (raw) return verifyInitData(String(raw));
  throw new Error("התחברו או פתחו מתוך טלגרם");
}

module.exports = { identityFromRequest };