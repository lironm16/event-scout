// In-memory + file (DATA_DIR) table store; Firestore sync when configured remotely.
const fs = require("fs/promises");
const path = require("path");
const { firestoreRemoteConfigured, tableCollection, metaDoc, resolveAdminFirestore } = require("../firestore-admin");

const MEM_TTL_MS = 120_000;
const tableMem = new Map(); // table -> { rows, at }

let chain = Promise.resolve();
let lockDepth = 0;

function withLock(fn) {
  if (lockDepth > 0) return fn();
  lockDepth += 1;
  const run = chain.then(async () => {
    try {
      return await fn();
    } finally {
      lockDepth -= 1;
    }
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function dbFilePath() {
  const dir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), "data");
  return path.join(dir, "event-scout-db.json");
}

async function readFileDb() {
  const file = dbFilePath();
  try {
    const text = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(text);
    return parsed.tables || {};
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
}

async function writeFileDb(tables) {
  const file = dbFilePath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(
    file,
    JSON.stringify({ updatedAt: new Date().toISOString(), tables }, null, 2),
    "utf8",
  );
}

function docIdForRow(table, row) {
  if (table === "profiles" && row.telegram_id != null) return String(row.telegram_id);
  if (table === "events" && row.id != null) return String(row.id);
  if (table === "locations" && row.key != null) return String(row.key);
  if (table === "labels" && row.id != null) return String(row.id);
  if (table === "saved_events" && row.telegram_id != null && row.event_id != null) {
    return `${row.telegram_id}_${row.event_id}`;
  }
  if (row.id != null) return String(row.id);
  if (row.endpoint != null) return String(row.endpoint).slice(0, 1200);
  return `${table}_${Math.random().toString(36).slice(2)}`;
}

async function loadTableFromFirestore(table) {
  await resolveAdminFirestore();
  const snap = await tableCollection(table).get();
  return snap.docs.map((d) => ({ ...d.data(), _docId: d.id }));
}

async function persistTableToFirestore(table, rows) {
  await resolveAdminFirestore();
  const col = tableCollection(table);
  const batchSize = 400;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = (await resolveAdminFirestore()).batch();
    const slice = rows.slice(i, i + batchSize);
    for (const row of slice) {
      const id = docIdForRow(table, row);
      const { _docId, ...data } = row;
      batch.set(col.doc(id), data, { merge: true });
    }
    await batch.commit();
  }
  await metaDoc("catalog").set({ updatedAt: new Date().toISOString(), table }, { merge: true });
}

async function loadTable(table, { force } = {}) {
  const hit = tableMem.get(table);
  if (!force && hit && Date.now() - hit.at < MEM_TTL_MS) return hit.rows;

  let rows;
  if (firestoreRemoteConfigured()) {
    rows = await loadTableFromFirestore(table);
  } else {
    const tables = await readFileDb();
    rows = tables[table] || [];
  }
  tableMem.set(table, { rows, at: Date.now() });
  return rows;
}

function invalidateTable(table) {
  tableMem.delete(table);
}

async function replaceTable(table, rows) {
  return withLock(async () => {
    tableMem.set(table, { rows: [...rows], at: Date.now() });
    if (firestoreRemoteConfigured()) {
      await persistTableToFirestore(table, rows);
    } else {
      const tables = await readFileDb();
      tables[table] = rows;
      await writeFileDb(tables);
    }
  });
}

async function upsertRows(table, newRows, { onConflict }) {
  return withLock(async () => {
    const existing = await loadTable(table, { force: true });
    const conflictCols = (onConflict || "id").split(",").map((s) => s.trim());
    const keyOf = (row) => conflictCols.map((c) => String(row[c] ?? "")).join("\0");
    const map = new Map(existing.map((r) => [keyOf(r), r]));
    for (const row of newRows) {
      map.set(keyOf(row), { ...map.get(keyOf(row)), ...row });
    }
    const merged = [...map.values()];
    await replaceTable(table, merged);
    return merged;
  });
}

module.exports = {
  withLock,
  loadTable,
  replaceTable,
  upsertRows,
  invalidateTable,
  docIdForRow,
  readFileDb,
};