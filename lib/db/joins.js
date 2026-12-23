// PostgREST-style embed parsing: locations:location_key(cols), umbrella_parent:umbrella_id(cols)
function parseSelect(select) {
  if (!select || select === "*") return { cols: ["*"], embeds: [] };
  const parts = String(select)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const cols = [];
  const embeds = [];
  for (const part of parts) {
    const m = part.match(/^([a-zA-Z0-9_]+):([a-zA-Z0-9_]+)\(([^)]*)\)$/);
    if (m) {
      embeds.push({
        alias: m[1],
        fk: m[2],
        cols: m[3].split(",").map((c) => c.trim()).filter(Boolean),
      });
    } else {
      cols.push(part);
    }
  }
  return { cols, embeds };
}

function pickCols(row, cols) {
  if (!row) return row;
  if (cols.includes("*") || cols.length === 0) return { ...row };
  const out = {};
  for (const c of cols) {
    if (Object.prototype.hasOwnProperty.call(row, c)) out[c] = row[c];
  }
  return out;
}

async function resolveEmbeds(rows, embeds, { loadTable }) {
  if (!embeds.length || !rows.length) return rows;
  const outRows = rows.map((r) => ({ ...r }));

  for (const emb of embeds) {
    let foreignTable = "locations";
    let fkOnRow = emb.fk;
    if (emb.fk === "location_key") {
      foreignTable = "locations";
      fkOnRow = "location_key";
    } else if (emb.fk === "umbrella_id") {
      foreignTable = "umbrellas";
      fkOnRow = "umbrella_id";
    }
    const foreign = await loadTable(foreignTable);
    const byKey = new Map();
    for (const f of foreign) {
      if (foreignTable === "locations") byKey.set(String(f.key), f);
      else if (f.id != null) byKey.set(String(f.id), f);
      else if (f.slug != null) byKey.set(String(f.slug), f);
    }
    for (const row of outRows) {
      const ref = row[fkOnRow];
      const hit = ref != null ? byKey.get(String(ref)) : null;
      row[emb.alias] = hit ? pickCols(hit, emb.cols) : null;
    }
  }
  return outRows;
}

module.exports = { parseSelect, pickCols, resolveEmbeds };