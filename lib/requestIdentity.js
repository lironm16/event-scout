const webAuth = require("./webAuth");

/**
 * Firebase Bearer token (web PWA). No Telegram Mini App auth.
 * @param {import("express").Request} req
 * @param {"query"|"body"|"either"} _source — kept for call-site compatibility
 */
async function identityFromRequest(req, _source) {
  const auth = req.headers?.authorization;
  if (auth && /^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    return webAuth.verifyAccessToken(token);
  }
  throw new Error("התחברו כדי להמשיך");
}

module.exports = { identityFromRequest };