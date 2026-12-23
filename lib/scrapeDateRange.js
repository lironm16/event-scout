const { todayISO, addDaysISO } = require("./timeContext");

// Smarticket's calendar endpoint needs both `start` and `end`; `start` alone
// returns almost nothing. "Unlimited" means no short cap (we used to use 45d).
// Default: ~3 years ahead; override with SCRAPE_LOOKAHEAD_DAYS=N if needed.
const DEFAULT_FAR_DAYS = 365 * 3;

function parseLookaheadDays() {
  const raw = process.env.SCRAPE_LOOKAHEAD_DAYS;
  if (raw === undefined || raw === "" || raw === "0") return DEFAULT_FAR_DAYS;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_FAR_DAYS;
}

/** Inclusive Israel-calendar window for Smarticket calendar JSON fetches. */
function buildDateRange() {
  const start = todayISO();
  const end = addDaysISO(start, parseLookaheadDays());
  return { start, end };
}

module.exports = { buildDateRange, DEFAULT_FAR_DAYS, parseLookaheadDays };