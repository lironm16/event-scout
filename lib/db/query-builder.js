const { loadTable, replaceTable, upsertRows, withLock, invalidateTable } = require("../store/core");
const { parseSelect, pickCols, resolveEmbeds } = require("./joins");

function compareValues(a, op, b) {
  if (op === "eq") return a === b || String(a) === String(b);
  if (op === "neq") return !compareValues(a, "eq", b);
  if (op === "gte") return a != null && b != null && String(a) >= String(b);
  if (op === "lte") return a != null && b != null && String(a) <= String(b);
  if (op === "gt") return a != null && b != null && String(a) > String(b);
  if (op === "lt") return a != null && b != null && String(a) < String(b);
  if (op === "in") return Array.isArray(b) && b.map(String).includes(String(a));
  if (op === "overlaps") {
    // Match Postgres `events.access` DEFAULT '{open}': missing or empty array
    // means public/open. Without this, Firestore rows that omit `access` on
    // upsert (classifier had no signal) vanish from every catalog query.
    let left;
    if (a == null) left = ["open"];
    else if (Array.isArray(a)) left = a.length ? a : ["open"];
    else left = [a];
    const right = Array.isArray(b) ? b : [b];
    const set = new Set(left.map(String));
    return right.some((x) => set.has(String(x)));
  }
  if (op === "is") return b === null ? a == null : a === b;
  if (op === "not") return false;
  return true;
}

function matchOrFilter(row, orExpr) {
  const parts = String(orExpr).split(",");
  return parts.some((part) => {
    const isNull = part.match(/^([a-zA-Z0-9_]+)\.is\.null$/);
    if (isNull) return row[isNull[1]] == null;
    const gte = part.match(/^([a-zA-Z0-9_]+)\.gte\.(.+)$/);
    if (gte) return compareValues(row[gte[1]], "gte", gte[2]);
    return false;
  });
}

class QueryBuilder {
  constructor(table) {
    this.table = table;
    this._select = "*";
    this._filters = [];
    this._or = null;
    this._order = [];
    this._limit = null;
    this._range = null;
    this._head = false;
    this._count = false;
    this._mode = "select"; // select | update | delete | upsert | insert
    this._payload = null;
    this._onConflict = null;
    this._single = false;
    this._maybeSingle = false;
    this._notFilter = null;
    this._isFilter = null;
  }

  select(cols, opts) {
    if (opts?.count === "exact" && opts?.head) {
      this._count = true;
      this._head = true;
      return this;
    }
    this._select = cols || "*";
    return this;
  }

  eq(col, val) {
    this._filters.push({ op: "eq", col, val });
    return this;
  }

  neq(col, val) {
    this._filters.push({ op: "neq", col, val });
    return this;
  }

  gte(col, val) {
    this._filters.push({ op: "gte", col, val });
    return this;
  }

  lte(col, val) {
    this._filters.push({ op: "lte", col, val });
    return this;
  }

  gt(col, val) {
    this._filters.push({ op: "gt", col, val });
    return this;
  }

  lt(col, val) {
    this._filters.push({ op: "lt", col, val });
    return this;
  }

  in(col, val) {
    this._filters.push({ op: "in", col, val });
    return this;
  }

  overlaps(col, val) {
    this._filters.push({ op: "overlaps", col, val });
    return this;
  }

  is(col, val) {
    this._isFilter = { col, val };
    return this;
  }

  not(col, op, val) {
    if (op === "is" && val === null) this._notFilter = { col };
    return this;
  }

  or(expr) {
    this._or = expr;
    return this;
  }

  order(col, { ascending = true, nullsFirst = false } = {}) {
    this._order.push({ col, ascending, nullsFirst });
    return this;
  }

  limit(n) {
    this._limit = n;
    return this;
  }

  range(from, to) {
    this._range = { from, to };
    return this;
  }

  single() {
    this._single = true;
    return this;
  }

  maybeSingle() {
    this._maybeSingle = true;
    return this;
  }

  insert(rows) {
    this._mode = "insert";
    this._payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch) {
    this._mode = "update";
    this._payload = patch;
    return this;
  }

  upsert(rows, { onConflict } = {}) {
    this._mode = "upsert";
    this._payload = Array.isArray(rows) ? rows : [rows];
    this._onConflict = onConflict || "id";
    return this;
  }

  delete() {
    this._mode = "delete";
    return this;
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }

  async execute() {
    try {
      const result = await this._run();
      return { data: result.data, error: null, count: result.count };
    } catch (err) {
      const code = err.code || "PGRST000";
      return { data: null, error: { message: err.message, code }, count: null };
    }
  }

  async _run() {
    if (this._mode === "insert") return this._runInsert();
    if (this._mode === "update") return this._runUpdate();
    if (this._mode === "upsert") return this._runUpsert();
    if (this._mode === "delete") return this._runDelete();
    return this._runSelect();
  }

  _applyFilters(rows) {
    return rows.filter((row) => {
      if (this._notFilter && row[this._notFilter.col] == null) return false;
      if (this._isFilter) {
        const v = row[this._isFilter.col];
        if (this._isFilter.val === null) {
          if (v != null) return false;
        } else if (v !== this._isFilter.val) return false;
      }
      if (this._or && !matchOrFilter(row, this._or)) return false;
      for (const f of this._filters) {
        if (!compareValues(row[f.col], f.op, f.val)) return false;
      }
      return true;
    });
  }

  async _runSelect() {
    let rows = await loadTable(this.table);
    rows = this._applyFilters(rows);
    if (this._count && this._head) {
      return { data: null, count: rows.length };
    }
    for (const o of this._order) {
      rows.sort((a, b) => {
        const av = a[o.col];
        const bv = b[o.col];
        if (av == null && bv == null) return 0;
        if (av == null) return o.nullsFirst ? -1 : 1;
        if (bv == null) return o.nullsFirst ? 1 : -1;
        const cmp = String(av).localeCompare(String(bv));
        return o.ascending ? cmp : -cmp;
      });
    }
    if (this._range) {
      rows = rows.slice(this._range.from, this._range.to + 1);
    } else if (this._limit != null) {
      rows = rows.slice(0, this._limit);
    }
    const parsed = parseSelect(this._select);
    rows = await resolveEmbeds(rows, parsed.embeds, { loadTable });
    if (!parsed.embeds.length && !parsed.cols.includes("*")) {
      rows = rows.map((r) => pickCols(r, parsed.cols));
    }
    if (this._single) {
      if (rows.length !== 1) {
        const err = new Error(rows.length === 0 ? "Row not found" : "Multiple rows");
        err.code = rows.length === 0 ? "PGRST116" : "PGRST111";
        throw err;
      }
      return { data: rows[0] };
    }
    if (this._maybeSingle) {
      if (rows.length > 1) {
        const err = new Error("Multiple rows");
        err.code = "PGRST111";
        throw err;
      }
      return { data: rows[0] || null };
    }
    return { data: rows };
  }

  async _runInsert() {
    return withLock(async () => {
      const rows = await loadTable(this.table, { force: true });
      const merged = [...rows, ...this._payload];
      await replaceTable(this.table, merged);
      invalidateTable(this.table);
      const data = this._single ? merged[merged.length - 1] : this._payload;
      return { data };
    });
  }

  async _runUpdate() {
    return withLock(async () => {
      const rows = await loadTable(this.table, { force: true });
      const next = rows.map((row) => {
        if (!this._applyFilters([row]).length) return row;
        return { ...row, ...this._payload };
      });
      await replaceTable(this.table, next);
      invalidateTable(this.table);
      const updated = next.filter((row, i) => row !== rows[i]);
      if (this._single) {
        if (updated.length !== 1) {
          const err = new Error(updated.length === 0 ? "Row not found" : "Multiple rows");
          err.code = updated.length === 0 ? "PGRST116" : "PGRST111";
          throw err;
        }
        return { data: updated[0] };
      }
      return { data: updated };
    });
  }

  async _runUpsert() {
    await upsertRows(this.table, this._payload, { onConflict: this._onConflict });
    invalidateTable(this.table);
    const conflictCols = (this._onConflict || "id").split(",").map((s) => s.trim());
    const keyOf = (row) => conflictCols.map((c) => String(row[c] ?? "")).join("\0");
    const wanted = new Set(this._payload.map(keyOf));
    let rows = (await loadTable(this.table, { force: true })).filter((r) => wanted.has(keyOf(r)));
    rows = this._applyFilters(rows);
    const parsed = parseSelect(this._select);
    rows = await resolveEmbeds(rows, parsed.embeds, { loadTable });
    if (!parsed.embeds.length && !parsed.cols.includes("*")) {
      rows = rows.map((r) => pickCols(r, parsed.cols));
    }
    if (this._single) {
      if (rows.length !== 1) {
        const err = new Error(rows.length === 0 ? "Row not found" : "Multiple rows");
        err.code = rows.length === 0 ? "PGRST116" : "PGRST111";
        throw err;
      }
      return { data: rows[0] };
    }
    return { data: rows };
  }

  async _runDelete() {
    return withLock(async () => {
      const rows = await loadTable(this.table, { force: true });
      const keep = rows.filter((row) => !this._applyFilters([row]).length);
      const removed = rows.length - keep.length;
      await replaceTable(this.table, keep);
      invalidateTable(this.table);
      if (this._select) return { data: this._applyFilters(rows) };
      return { data: removed ? [{ count: removed }] : [] };
    });
  }
}

module.exports = { QueryBuilder };