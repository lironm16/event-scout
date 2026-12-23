#!/usr/bin/env node
/**
 * Flat CSV export of the catalog (no Firestore path layout).
 *
 * Usage (same env as Vercel/Railway):
 *   node jobs/exportCatalogCsv.js
 *   node jobs/exportCatalogCsv.js ./my-export
 *
 * Writes UTF-8 CSV with BOM (Excel-friendly):
 *   events.csv     — one row per event occurrence
 *   locations.csv  — one row per venue
 *   labels.csv     — tag dictionary (optional, if present)
 */

require("dotenv").config();

const fs = require("fs/promises");
const path = require("path");

const EVENT_COLUMNS = [
  "id",
  "source",
  "name",
  "date",
  "start_time",
  "end_time",
  "archived",
  "tickets_left",
  "location_key",
  "location",
  "lat",
  "lng",
  "category",
  "audience",
  "umbrella_slug",
  "external_slug",
  "price",
  "registration_required",
  "free_entrance",
];

function csvEscape(val) {
  if (val == null) return "";
  const s = String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(rows, columns) {
  const lines = [columns.join(",")];
  for (const row of rows) {
    lines.push(columns.map((c) => csvEscape(row[c])).join(","));
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

async function main() {
  const outDir = path.resolve(process.argv[2] || path.join(process.cwd(), "export"));
  await fs.mkdir(outDir, { recursive: true });

  const { flattenEvent } = require("../bot/matchingService");
  const { loadTable } = require("../lib/store/core");

  // Full table export (includes archived + past) — not the catalog filter.
  let rows = await loadTable("events", { force: true });
  if (!rows.length) {
    console.warn("events table empty in store; trying API query…");
  }

  const locByKey = new Map(
    (await loadTable("locations", { force: true })).map((l) => [l.key, l]),
  );

  const flat = rows.map((row) => {
    const withJoin = {
      ...row,
      locations: row.location_key ? locByKey.get(row.location_key) || null : null,
    };
    const e = flattenEvent(withJoin);
    return {
    id: e.id,
    source: e.source,
    name: e.name,
    date: e.date,
    start_time: e.start_time,
    end_time: e.end_time,
    archived: "",
    tickets_left: e.tickets_left,
    location_key: e.location_key,
    location: e.location,
    lat: e._coords?.lat ?? "",
    lng: e._coords?.lng ?? "",
    category: e.category,
    audience: e.audience,
    umbrella_slug: e.umbrella_slug,
    external_slug: e.external_slug,
    price: e.price ?? "",
    registration_required: e.registration_required ?? "",
    free_entrance: e.free_entrance ?? "",
    };
  });

  const locations = await loadTable("locations", { force: true });
  const locRows = (locations || []).map((r) => ({
    key: r.key,
    raw_address: r.raw_address,
    lat: r.lat ?? "",
    lng: r.lng ?? "",
    found: r.found ?? "",
    kind: r.kind ?? "",
    city: r.city ?? "",
  }));

  const stamp = new Date().toISOString().slice(0, 10);
  const eventsPath = path.join(outDir, `events-${stamp}.csv`);
  const locPath = path.join(outDir, `locations-${stamp}.csv`);
  await fs.writeFile(eventsPath, toCsv(flat, EVENT_COLUMNS), "utf8");
  await fs.writeFile(
    locPath,
    toCsv(locRows, ["key", "raw_address", "lat", "lng", "found", "kind", "city"]),
    "utf8",
  );

  let labelsPath = null;
  try {
    const labels = await loadTable("labels", { force: true });
    if (labels?.length) {
      labelsPath = path.join(outDir, `labels-${stamp}.csv`);
      await fs.writeFile(
        labelsPath,
        toCsv(labels, ["id", "name", "category"]),
        "utf8",
      );
    }
  } catch {
    /* optional table */
  }

  console.log(`Wrote ${flat.length} events → ${eventsPath}`);
  console.log(`Wrote ${locRows.length} locations → ${locPath}`);
  if (labelsPath) console.log(`Wrote labels → ${labelsPath}`);
  console.log("Open the CSV files in Excel (UTF-8 BOM).");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});