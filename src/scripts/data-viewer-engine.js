// DuckDB-WASM wrapper for the Data Viewer. This module is loaded on demand,
// so the database engine downloads only when someone opens a file.
import * as duckdb from "@duckdb/duckdb-wasm";
import mvpModule from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import mvpWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import ehModule from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import ehWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import {
  TABLE, cellText, isRelaxedAttempt, nextCsvAttempt, countSql, exportSql, isQuerySql, pageSql, previewSql, sourceSql,
} from "./data-viewer-core.js";

const BUNDLES = {
  mvp: { mainModule: mvpModule, mainWorker: mvpWorker },
  eh: { mainModule: ehModule, mainWorker: ehWorker },
};

// Errors that a more forgiving CSV reading attempt can fix.
const RECOVERABLE = /Conversion Error|Could not convert|Invalid unicode|not valid UTF-8|unicode|CSV Error|Expected Number of Columns|sniff/i;

const SAMPLE_SQL = `CREATE OR REPLACE TABLE ${TABLE} AS
SELECT
  range + 1 AS order_id,
  DATE '2024-01-01' + CAST(range % 730 AS INTEGER) AS order_date,
  ['North', 'South', 'East', 'West'][CAST(range % 4 AS INTEGER) + 1] AS region,
  ['Notebook', 'Pencil set', 'Desk lamp', 'Backpack', 'Headphones', 'Water bottle'][CAST(hash(range) % 6 AS INTEGER) + 1] AS product,
  CAST(hash(range * 7) % 20 AS INTEGER) + 1 AS quantity,
  round(CAST(hash(range * 13) % 50000 AS DOUBLE) / 100 + 2, 2) AS unit_price
FROM range(1000000)`;

function extensionOf(name) {
  return (String(name).toLowerCase().match(/(\.[a-z0-9]+(?:\.gz)?)$/)?.[1]) || "";
}

function rowsOf(table, width) {
  const vectors = Array.from({ length: width }, (_, index) => table.getChildAt(index));
  return Array.from({ length: table.numRows }, (_, row) => vectors.map((vector) => cellText(vector?.get(row))));
}

export async function createEngine() {
  const bundle = await duckdb.selectBundle(BUNDLES);
  const worker = new Worker(bundle.mainWorker);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  const conn = await db.connect();

  let source = null; // { kind, path, materialize, attempt }
  let objectType = null; // "TABLE" or "VIEW"
  let registered = [];
  let schemaListener = () => {};

  async function dropCurrent() {
    if (objectType) await conn.query(`DROP ${objectType} IF EXISTS ${TABLE}`);
    objectType = null;
    for (const path of registered) {
      try { await db.dropFile(path); } catch { /* Already released. */ }
    }
    registered = [];
  }

  async function describe() {
    const result = await conn.query(`DESCRIBE ${TABLE}`);
    return result.toArray().map((row) => ({ name: String(row.column_name), type: String(row.column_type) }));
  }

  async function total() {
    const result = await conn.query(`SELECT count(*) AS total FROM ${TABLE}`);
    return Number(result.getChildAt(0).get(0));
  }

  async function createSource(next) {
    await conn.query(sourceSql(next.kind, next.path, next));
    objectType = next.materialize ? "TABLE" : "VIEW";
    source = next;
  }

  // Load a source, retrying CSV with more forgiving options when the first read fails.
  async function open(next) {
    for (let attempt = next.attempt || 0; ;) {
      try {
        await createSource({ ...next, attempt });
        const columns = await describe();
        return { columns, total: await total(), relaxed: isRelaxedAttempt(attempt) };
      } catch (error) {
        const retry = next.kind === "csv" && RECOVERABLE.test(String(error?.message)) ? nextCsvAttempt(attempt, next.materialize) : -1;
        if (retry < 0) throw error;
        attempt = retry;
      }
    }
  }

  // A CSV read directly from disk may only reveal a bad value while paging.
  // Rebuild it with relaxed options once, and tell the page the schema changed.
  async function query(sql) {
    try {
      return await conn.query(typeof sql === "function" ? sql() : sql);
    } catch (error) {
      const retry = source?.kind === "csv" && !source.materialize && RECOVERABLE.test(String(error?.message))
        ? nextCsvAttempt(source.attempt, false) : -1;
      if (retry < 0) throw error;
      await createSource({ ...source, attempt: retry });
      const columns = await describe();
      schemaListener(columns);
      throw Object.assign(new Error("schema-changed"), { schemaChanged: true, columns });
    }
  }

  return {
    onSchemaChange(listener) { schemaListener = listener; },

    async loadFile(file, format, materialize) {
      await dropCurrent();
      const path = `source${extensionOf(file.name)}`;
      await db.registerFileHandle(path, file, duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
      registered.push(path);
      return open({ kind: format.kind, path, materialize, attempt: 0 });
    },

    async loadText(bytes) {
      await dropCurrent();
      const path = "sheet.csv";
      await db.registerFileBuffer(path, bytes);
      registered.push(path);
      return open({ kind: "csv", path, materialize: true, attempt: 0 });
    },

    async loadSample() {
      await dropCurrent();
      await conn.query(SAMPLE_SQL);
      objectType = "TABLE";
      source = { kind: "sample", materialize: true, attempt: 0 };
      return { columns: await describe(), total: await total(), relaxed: false };
    },

    async page(view) {
      const result = await query(() => pageSql(view));
      return rowsOf(result, view.columns.length);
    },

    async count(view) {
      const result = await query(() => countSql(view));
      return Number(result.getChildAt(0).get(0));
    },

    async summarize() {
      const result = await query(`SELECT CAST(COLUMNS(*) AS VARCHAR) FROM (SUMMARIZE ${TABLE}) AS summary`);
      return result.toArray().map((row) => row.toJSON());
    },

    async runSql(sql, limit) {
      const readOnly = isQuerySql(sql);
      // Fetch one extra row to know whether the preview is cut short.
      const result = await query(readOnly ? previewSql(sql, limit + 1) : sql);
      const columns = result.schema.fields.map((field) => field.name);
      const rows = rowsOf(result, columns.length);
      return { columns, rows: rows.slice(0, limit), truncated: rows.length > limit, readOnly };
    },

    async exportQuery(sql, format) {
      const path = `export.${format}`;
      await query(exportSql(sql, path, format));
      try {
        return await db.copyFileToBuffer(path);
      } finally {
        try { await db.dropFile(path); } catch { /* Nothing to release. */ }
      }
    },

    async terminate() {
      try { await conn.close(); } catch { /* Worker may already be gone. */ }
      try { await db.terminate(); } catch { /* Worker may already be gone. */ }
      worker.terminate();
    },
  };
}
