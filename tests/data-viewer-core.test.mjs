import assert from "node:assert/strict";
import test from "node:test";
import {
  ACCEPT, MAX_SCROLL_HEIGHT, blocksFor, cellText, clampLogicalTop, cleanSql, countSql, detectFormat, exportName, exportSql, formatBytes,
  isNumericType, isQuerySql, isRelaxedAttempt, nextCsvAttempt, nextSort, pageSql, previewSql, quoteIdent, quoteString,
  readerSql, rowWindow, scrollScale, shouldMaterialize, sourceSql, viewSql, whereSql,
} from "../src/scripts/data-viewer-core.js";

const columns = [{ name: "id", type: "BIGINT" }, { name: 'say "hi"', type: "VARCHAR" }];

test("detects formats from file names, including compressed text", () => {
  assert.deepEqual(detectFormat("Sales.CSV"), { kind: "csv", label: "CSV", compressed: false });
  assert.deepEqual(detectFormat("big.csv.gz"), { kind: "csv", label: "CSV", compressed: true });
  assert.equal(detectFormat("t.tsv").label, "TSV");
  assert.equal(detectFormat("events.jsonl").label, "NDJSON");
  assert.equal(detectFormat("x.parquet").kind, "parquet");
  assert.equal(detectFormat("book.xls").kind, "spreadsheet");
  assert.equal(detectFormat("book.ods").label, "OpenDocument");
  assert.equal(detectFormat("frame.pkl"), null);
  assert.equal(detectFormat("photo.png"), null);
  assert.equal(detectFormat("archive.gz"), null);
  assert.match(ACCEPT, /\.parquet/);
  assert.match(ACCEPT, /\.xlsx/);
  assert.doesNotMatch(ACCEPT, /\.csv\.gz/);
});

test("reads Parquet in place and keeps large CSV files on disk", () => {
  assert.equal(shouldMaterialize(detectFormat("a.parquet"), 10), false);
  assert.equal(shouldMaterialize(detectFormat("a.csv"), 500 * 1024 ** 2), true);
  assert.equal(shouldMaterialize(detectFormat("a.csv"), 2 * 1024 ** 3), false);
  assert.equal(shouldMaterialize(detectFormat("a.csv.gz"), 300 * 1024 ** 2), false);
  assert.equal(shouldMaterialize(detectFormat("a.json"), 2 * 1024 ** 3), true);
});

test("quotes identifiers and strings safely", () => {
  assert.equal(quoteIdent('a"b'), '"a""b"');
  assert.equal(quoteString("it's"), "'it''s'");
});

test("builds readers with progressively forgiving CSV options", () => {
  assert.equal(readerSql("csv", "f.csv"), "read_csv('f.csv')");
  assert.equal(readerSql("csv", "f.csv", 1), "read_csv('f.csv', sample_size=-1)");
  assert.equal(readerSql("csv", "f.csv", 2), "read_csv('f.csv', all_varchar=true, null_padding=true)");
  assert.equal(readerSql("csv", "f.csv", 9), "read_csv('f.csv', all_varchar=true, null_padding=true, encoding='latin-1')");
  assert.equal(readerSql("parquet", "o'k.parquet"), "read_parquet('o''k.parquet')");
  assert.equal(sourceSql("parquet", "f", { materialize: false }), "CREATE OR REPLACE VIEW data AS SELECT * FROM read_parquet('f')");
  assert.equal(sourceSql("json", "f"), "CREATE OR REPLACE TABLE data AS SELECT * FROM read_json_auto('f')");
});

test("retries CSV with a whole-file type scan only when the data is in memory", () => {
  assert.equal(nextCsvAttempt(0, true), 1);
  assert.equal(nextCsvAttempt(0, false), 2);
  assert.equal(nextCsvAttempt(2, false), 3);
  assert.equal(nextCsvAttempt(3, true), -1);
  assert.equal(isRelaxedAttempt(1), false);
  assert.equal(isRelaxedAttempt(2), true);
});

test("searches every column as text, with the term escaped", () => {
  assert.equal(whereSql(columns, "  "), "");
  const where = whereSql(columns, "O'Neil");
  assert.match(where, /contains\(lower\(CAST\("id" AS VARCHAR\)\), lower\('O''Neil'\)\)/);
  assert.match(where, /CAST\("say ""hi""" AS VARCHAR\)/);
  assert.equal(countSql({ columns, search: "" }), "SELECT count(*) AS total FROM data");
});

test("sorts on real types, then casts one page to text", () => {
  const sort = { column: "id", direction: "desc" };
  assert.equal(viewSql({ columns, search: "", sort }), 'SELECT * FROM data ORDER BY "id" DESC NULLS LAST');
  const sql = pageSql({ columns, search: "", sort, limit: 100, offset: 200 });
  assert.equal(sql, 'SELECT CAST("id" AS VARCHAR) AS c0, CAST("say ""hi""" AS VARCHAR) AS c1 FROM (SELECT * FROM data ORDER BY "id" DESC NULLS LAST LIMIT 100 OFFSET 200) AS page');
  assert.match(pageSql({ columns, search: "", sort: null, limit: 0, offset: -5 }), /LIMIT 1 OFFSET 0/);
});

test("cycles sort direction per column", () => {
  assert.deepEqual(nextSort(null, "a"), { column: "a", direction: "asc" });
  assert.deepEqual(nextSort({ column: "a", direction: "asc" }, "a"), { column: "a", direction: "desc" });
  assert.equal(nextSort({ column: "a", direction: "desc" }, "a"), null);
  assert.deepEqual(nextSort({ column: "a", direction: "desc" }, "b"), { column: "b", direction: "asc" });
});

test("keeps short tables at their natural height and scales very long ones", () => {
  assert.deepEqual(scrollScale(1000, 34, 500), { bodyHeight: 34000, ratio: 1 });
  const long = scrollScale(18_000_000, 34, 500);
  assert.equal(long.bodyHeight, MAX_SCROLL_HEIGHT);
  assert.ok(long.ratio > 70);
  // At the end of the scrollbar, the last row is in view.
  const lastTop = clampLogicalTop((MAX_SCROLL_HEIGHT - 500) * long.ratio, 18_000_000, 34, 500);
  assert.equal(lastTop, 18_000_000 * 34 - 500);
  assert.equal(clampLogicalTop(-5, 10, 34, 500), 0);
});

test("draws only the rows in view, plus a margin", () => {
  assert.deepEqual(rowWindow({ total: 0, rowHeight: 34, viewHeight: 500, scrollTop: 0, logicalTop: 0, overscan: 5 }), { start: 0, end: 0, offset: 0 });
  assert.deepEqual(rowWindow({ total: 1000, rowHeight: 34, viewHeight: 340, scrollTop: 0, logicalTop: 0, overscan: 5 }), { start: 0, end: 15, offset: 0 });
  // Unscaled: offset equals the real position of the first drawn row.
  assert.deepEqual(rowWindow({ total: 1000, rowHeight: 34, viewHeight: 340, scrollTop: 3400 + 17, logicalTop: 3400 + 17, overscan: 5 }), { start: 95, end: 116, offset: 95 * 34 });
  // Scaled: rows are drawn at the browser's scroll position, shifted by the fraction of a row.
  const scaled = rowWindow({ total: 18_000_000, rowHeight: 34, viewHeight: 340, scrollTop: 1000, logicalTop: 9_000_000 * 34 + 10, overscan: 5 });
  assert.deepEqual(scaled, { start: 8_999_995, end: 9_000_016, offset: 1000 - 10 - 5 * 34 });
  // The window never runs past the last row.
  assert.equal(rowWindow({ total: 20, rowHeight: 34, viewHeight: 340, scrollTop: 340, logicalTop: 340, overscan: 5 }).end, 20);
});

test("groups rows into fetch blocks", () => {
  assert.deepEqual(blocksFor(0, 0, 200), []);
  assert.deepEqual(blocksFor(0, 16, 200), [0]);
  assert.deepEqual(blocksFor(195, 216, 200), [0, 1]);
});

test("recognizes read-only SQL that can be previewed and exported", () => {
  assert.equal(cleanSql(" SELECT 1;; "), "SELECT 1");
  assert.equal(isQuerySql("select * from data;"), true);
  assert.equal(isQuerySql("-- note\nWITH x AS (SELECT 1) SELECT * FROM x"), true);
  assert.equal(isQuerySql("SUMMARIZE data"), true);
  assert.equal(isQuerySql("CREATE TABLE t AS SELECT 1"), false);
  assert.equal(isQuerySql("SELECT 1; DROP TABLE data"), false);
  assert.equal(previewSql("SELECT 1;", 1001), "SELECT CAST(COLUMNS(*) AS VARCHAR) FROM (SELECT 1) AS query LIMIT 1001");
  assert.equal(exportSql("SELECT 1", "out.parquet", "parquet"), "COPY (SELECT 1) TO 'out.parquet' (FORMAT parquet, COMPRESSION zstd)");
  assert.equal(exportSql("SELECT 1", "out.csv", "csv"), "COPY (SELECT 1) TO 'out.csv' (FORMAT csv, HEADER true)");
});

test("formats names, sizes, types, and cell values", () => {
  assert.equal(exportName("sales 2024.csv.gz", "parquet"), "sales 2024.parquet");
  assert.equal(exportName("a:b.xlsx", "csv"), "a-b.csv");
  assert.equal(exportName("", "csv"), "data.csv");
  assert.equal(formatBytes(1), "1 byte");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(3 * 1024 ** 3), "3.0 GB");
  assert.equal(isNumericType("DECIMAL(18,3)"), true);
  assert.equal(isNumericType("BIGINT"), true);
  assert.equal(isNumericType("VARCHAR"), false);
  assert.equal(cellText(null), null);
  assert.equal(cellText(12n), "12");
  assert.equal(cellText({ a: 1n }), '{"a":"1"}');
  assert.equal(cellText(new Uint8Array(4)), "<4 bytes>");
});

