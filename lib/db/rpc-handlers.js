// Replaces Supabase SQL RPCs with in-memory implementations on Firestore-backed tables.
const { loadTable } = require("../store/core");

async function topLocationsPage({ p_offset = 0, p_limit = 11 }) {
  const events = await loadTable("events");
  const locations = await loadTable("locations");
  const locByKey = new Map(locations.map((l) => [String(l.key), l]));
  const counts = new Map();
  for (const ev of events) {
    if (ev.archived) continue;
    const key = ev.location_key;
    if (!key) continue;
    counts.set(String(key), (counts.get(String(key)) || 0) + 1);
  }
  const ranked = [...counts.entries()]
    .map(([location_key, events_count]) => {
      const loc = locByKey.get(location_key) || {};
      return {
        location_key,
        events_count,
        raw_address: loc.raw_address || null,
        display_name: loc.display_name || null,
      };
    })
    .sort((a, b) => b.events_count - a.events_count || a.location_key.localeCompare(b.location_key));
  const offset = Math.max(0, Number(p_offset) || 0);
  const limit = Math.max(1, Number(p_limit) || 10);
  return ranked.slice(offset, offset + limit);
}

async function countTopLocations() {
  const events = await loadTable("events");
  const keys = new Set();
  for (const ev of events) {
    if (!ev.archived && ev.location_key) keys.add(String(ev.location_key));
  }
  return keys.size;
}

async function refreshLabelCounts() {
  const events = await loadTable("events");
  const labels = await loadTable("labels");
  const counts = new Map();
  for (const ev of events) {
    const ids = ev.tag_ids || ev.tags || [];
    for (const id of ids) counts.set(String(id), (counts.get(String(id)) || 0) + 1);
  }
  const next = labels.map((l) => ({
    ...l,
    events_count: counts.get(String(l.id)) || 0,
  }));
  const { replaceTable } = require("../store/core");
  await replaceTable("labels", next);
  return null;
}

async function pruneZeroLabels() {
  const labels = await loadTable("labels");
  return labels.filter((l) => (l.events_count || 0) > 0).map((l) => l.id);
}

const RPC = {
  top_locations_page: topLocationsPage,
  count_top_locations: countTopLocations,
  refresh_label_counts: refreshLabelCounts,
  prune_zero_labels: pruneZeroLabels,
};

async function runRpc(name, params) {
  const fn = RPC[name];
  if (!fn) throw new Error(`RPC ${name} not implemented for Firestore`);
  return fn(params || {});
}

module.exports = { runRpc };