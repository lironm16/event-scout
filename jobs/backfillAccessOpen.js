#!/usr/bin/env node
/**
 * Set access = ['open'] on event rows that have no access array (Firestore/SQL shim).
 * Safe to run repeatedly. Does not overwrite community classifications.
 *
 *   npm run backfill-access-open
 */

require("dotenv").config();

const { loadTable, replaceTable, withLock } = require("../lib/store/core");

async function main() {
  let n = 0;
  await withLock(async () => {
    const rows = await loadTable("events", { force: true });
    const next = rows.map((row) => {
      const has =
        Array.isArray(row.access) && row.access.length > 0;
      if (has) return row;
      n += 1;
      return { ...row, access: ["open"] };
    });
    if (n) await replaceTable("events", next);
  });
  console.log(n ? `Backfilled access=['open'] on ${n} event(s).` : "All events already have access set.");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});