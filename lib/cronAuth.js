// Auth for scheduled scrape — not tied to catalog users.
function authorizeCronRequest(req) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers?.authorization || "";
  if (secret && auth === `Bearer ${secret}`) return true;
  // Vercel Cron invokes with this header (see Vercel cron docs).
  if (req.headers["x-vercel-cron"] === "1") return true;
  return false;
}

module.exports = { authorizeCronRequest };