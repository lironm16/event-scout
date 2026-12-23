// Full ingest cycle (Railway worker): same pipeline the Telegram bot ran after
// each jittered tick — check → homepage enrich → Gemini batch → catalog cache bust.

async function runScrapeCycle() {
  const { enrichPendingEvents } = require("./eventEnricher");
  try {
    const labelStore = require("./labelStore");
    labelStore._clearCache();
  } catch (err) {
    console.warn("[ScrapeCycle] labelStore cache clear failed:", err.message);
  }

  let checkResult = null;
  try {
    const check = require("../api/check");
    checkResult = await check();
    console.log(
      `[ScrapeCycle] check synced=${checkResult.synced} archived=${checkResult.cleanup?.archived || 0} ` +
        `deleted=${checkResult.cleanup?.deleted || 0} back-in-stock=${checkResult.backInStock?.length || 0}`,
    );
  } catch (err) {
    console.error("[ScrapeCycle] check failed:", err.message);
    throw err;
  }

  try {
    const enrich = require("../api/enrich");
    const result = await enrich();
    if (result?.updated) {
      console.log(
        `[ScrapeCycle] enrich processed=${result.processed} updated=${result.updated} archived=${result.archived}`,
      );
      try {
        const { resolvePending } = require("./locationResolver");
        const stats = await resolvePending();
        if (stats.pending) {
          console.log(
            `[ScrapeCycle] geocoded new venues: ${stats.resolved}/${stats.pending} resolved`,
          );
        }
      } catch (err) {
        console.error("[ScrapeCycle] resolvePending failed:", err.message);
      }
    }
  } catch (err) {
    console.error("[ScrapeCycle] enrich failed:", err.message);
  }

  try {
    const stats = await enrichPendingEvents();
    if (stats?.processed) {
      console.log(
        `[ScrapeCycle] enricher processed=${stats.processed} classified=${stats.classified} ` +
          `cache_hits=${stats.cacheHits || 0} errors=${stats.errors}`,
      );
    }
  } catch (err) {
    if (String(err.message || "").includes("Daily Gemini limit reached")) {
      console.warn("[ScrapeCycle] enricher daily limit:", err.message);
    } else {
      console.error("[ScrapeCycle] enrichPendingEvents failed:", err.message);
    }
  }

  try {
    const { clearEventsCache } = require("../bot/matchingService");
    clearEventsCache();
  } catch (_) {
    /* non-fatal */
  }

  return checkResult;
}

module.exports = { runScrapeCycle };