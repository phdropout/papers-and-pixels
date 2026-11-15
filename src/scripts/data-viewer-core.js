// Pure helpers for the Data Viewer: format detection, SQL building, and display text.
// Everything here is free of DOM and DuckDB so it can be tested in Node.

export const TABLE = "data";

const FORMATS = [
  { kind: "csv", label: "CSV", extensions: ["csv", "csv.gz"] },
  { kind: "csv", label: "TSV", extensions: ["tsv", "tsv.gz", "tab"] },
  { kind: "csv", label: "Delimited text", extensions: ["txt", "txt.gz", "psv", "dat"] },
  { kind: "parquet", label: "Parquet", extensions: ["parquet", "parq", "pq"] },
  { kind: "json", label: "JSON", extensions: ["json", "json.gz"] },
  { kind: "json", label: "NDJSON", extensions: ["ndjson", "jsonl", "ndjson.gz", "jsonl.gz"] },
  { kind: "spreadsheet", label: "Excel", extensions: ["xlsx", "xlsm", "xlsb", "xls"] },
  { kind: "spreadsheet", label: "OpenDocument", extensions: ["ods"] },
];

export const ACCEPT = FORMATS.flatMap((format) => format.extensions)
  .filter((extension) => !extension.includes("."))
  .map((extension) => `.${extension}`)
  .concat(".gz")
  .join(",");

// Text formats above this size are read straight from the file instead of
// being copied into memory first. Compressed files expand, so their limit is lower.
export const MATERIALIZE_LIMIT = 1024 ** 3;
export const MATERIALIZE_LIMIT_COMPRESSED = 256 * 1024 ** 2;
// Spreadsheets have to be unpacked whole; larger ones should be saved as CSV.
export const SPREADSHEET_LIMIT = 200 * 1024 ** 2;

export function detectFormat(fileName) {
  const name = String(fileName || "").toLowerCase();
  // Prefer the longest match so "data.csv.gz" is CSV rather than unknown ".gz".
  const matches = FORMATS.flatMap((format) =>
    format.extensions.filter((extension) => name.endsWith(`.${extension}`)).map((extension) => ({ format, extension })));
  if (!matches.length) return null;
  const { format, extension } = matches.sort((a, b) => b.extension.length - a.extension.length)[0];
  return { kind: format.kind, label: format.label, compressed: extension.endsWith(".gz") };
}

export function shouldMaterialize(format, size) {
  if (format.kind === "parquet") return false; // Parquet is already columnar and seekable.
  if (format.kind !== "csv") return true;
  return size <= (format.compressed ? MATERIALIZE_LIMIT_COMPRESSED : MATERIALIZE_LIMIT);
}

export function quoteIdent(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

export function quoteString(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

// CSV reading gets more forgiving with each attempt: types guessed from a
// sample, then from the whole file, then everything as text with short rows
// padded, then Latin-1 text.
export const CSV_ATTEMPTS = [
  {},
  { sample_size: -1 },
  { all_varchar: true, null_padding: true },
  { all_varchar: true, null_padding: true, encoding: "latin-1" },
];

// The next attempt to try, or -1. A view is re-read on every query, so it
// skips the whole-file type scan, which would read the file twice each time.
export function nextCsvAttempt(attempt, materialize = true) {
  for (let next = attempt + 1; next < CSV_ATTEMPTS.length; next++) {
    if (materialize || !("sample_size" in CSV_ATTEMPTS[next])) return next;
  }
  return -1;
}

export function isRelaxedAttempt(attempt) {
  return Boolean(CSV_ATTEMPTS[attempt]?.all_varchar);
}

export function readerSql(kind, path, attempt = 0) {
  const file = quoteString(path);
  if (kind === "parquet") return `read_parquet(${file})`;
  if (kind === "json") return `read_json_auto(${file})`;
  const options = CSV_ATTEMPTS[Math.min(attempt, CSV_ATTEMPTS.length - 1)];
  const extra = Object.entries(options).map(([key, value]) => `, ${key}=${typeof value === "string" ? quoteString(value) : value}`).join("");
  return `read_csv(${file}${extra})`;
}

export function sourceSql(kind, path, { materialize = true, attempt = 0 } = {}) {
  const object = materialize ? "TABLE" : "VIEW";
  return `CREATE OR REPLACE ${object} ${TABLE} AS SELECT * FROM ${readerSql(kind, path, attempt)}`;
}

const NUMERIC = /^(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|FLOAT|DOUBLE|REAL|DECIMAL(\(\d+,\s*\d+\))?)$/i;

export function isNumericType(type) {
  return NUMERIC.test(String(type || "").trim());
}

export function whereSql(columns, search) {
  const term = String(search || "").trim();
  if (!term || !columns.length) return "";
  const needle = `lower(${quoteString(term)})`;
  const tests = columns.map((column) => `contains(lower(CAST(${quoteIdent(column.name)} AS VARCHAR)), ${needle})`);
  return ` WHERE (${tests.join(" OR ")})`;
}

export function orderSql(sort) {
  if (!sort?.column) return "";
  return ` ORDER BY ${quoteIdent(sort.column)} ${sort.direction === "desc" ? "DESC" : "ASC"} NULLS LAST`;
}

// The full current view (search and sort applied), used for counts and exports.
export function viewSql({ columns, search, sort }) {
  return `SELECT * FROM ${TABLE}${whereSql(columns, search)}${orderSql(sort)}`;
}

export function countSql({ columns, search }) {
  return `SELECT count(*) AS total FROM ${TABLE}${whereSql(columns, search)}`;
}

// One page of rows as text. The cast happens outside the sorted subquery so
// sorting uses the real column types, and positional aliases avoid name clashes.
export function pageSql({ columns, search, sort, limit, offset }) {
  const size = Math.max(1, Math.floor(limit));
  const start = Math.max(0, Math.floor(offset));
  const casts = columns.map((column, index) => `CAST(${quoteIdent(column.name)} AS VARCHAR) AS c${index}`).join(", ");
  return `SELECT ${casts} FROM (${viewSql({ columns, search, sort })} LIMIT ${size} OFFSET ${start}) AS page`;
}

export function nextSort(current, column) {
  if (current?.column !== column) return { column, direction: "asc" };
  if (current.direction === "asc") return { column, direction: "desc" };
  return null;
}

// ---- Continuous scrolling ----------------------------------------------
// Browsers cap element heights (Firefox near 17.9 million pixels), so very
// long tables scale the scrollbar: one scrolled pixel then covers several
// pixels of rows. Wheel and keyboard scrolling still move row by row.
export const MAX_SCROLL_HEIGHT = 8_000_000;

export function scrollScale(total, rowHeight, viewHeight, maxHeight = MAX_SCROLL_HEIGHT) {
  const content = Math.max(0, total) * rowHeight;
  if (content <= maxHeight) return { bodyHeight: content, ratio: 1 };
  return { bodyHeight: maxHeight, ratio: Math.max(1, (content - viewHeight) / Math.max(1, maxHeight - viewHeight)) };
}

export function clampLogicalTop(value, total, rowHeight, viewHeight) {
  return Math.min(Math.max(0, value), Math.max(0, total * rowHeight - viewHeight));
}

// Which rows to draw for a scroll position, and where the first one sits.
// logicalTop is the position within the full-length table; scrollTop is the
// browser's (possibly scaled) position. offset is the space above the first row.
export function rowWindow({ total, rowHeight, viewHeight, scrollTop, logicalTop, overscan = 0 }) {
  if (total <= 0) return { start: 0, end: 0, offset: 0 };
  const first = Math.min(total - 1, Math.floor(logicalTop / rowHeight));
  const fraction = logicalTop - first * rowHeight;
  const above = Math.min(overscan, first, Math.floor(Math.max(0, scrollTop - fraction) / rowHeight));
  const end = Math.min(total, first + Math.ceil((viewHeight + fraction) / rowHeight) + overscan);
  return { start: first - above, end, offset: Math.max(0, scrollTop - fraction - above * rowHeight) };
}

export function blocksFor(start, end, size) {
  if (end <= start) return [];
  const blocks = [];
  for (let block = Math.floor(start / size); block <= Math.floor((end - 1) / size); block++) blocks.push(block);
  return blocks;
}

export function cleanSql(sql) {
  return String(sql || "").trim().replace(/;+\s*$/, "").trim();
}

// Read-only statements can be wrapped to cap the rows shown and to export.
export function isQuerySql(sql) {
  const text = cleanSql(sql).replace(/^(\s*(--[^\n]*\n|\/\*[\s\S]*?\*\/))+/, "").trimStart();
  if (!text || text.includes(";")) return false;
  return /^(select|with|from|values|table|describe|summarize|show|pivot|unpivot|\()/i.test(text);
}

export function previewSql(sql, limit) {
  return `SELECT CAST(COLUMNS(*) AS VARCHAR) FROM (${cleanSql(sql)}) AS query LIMIT ${Math.max(1, Math.floor(limit))}`;
}

export function exportSql(query, path, format) {
  const options = format === "parquet" ? "FORMAT parquet, COMPRESSION zstd" : "FORMAT csv, HEADER true";
  return `COPY (${query}) TO ${quoteString(path)} (${options})`;
}

export function exportName(fileName, extension) {
  const base = String(fileName || "data")
    .replace(/\.gz$/i, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .trim() || "data";
  return `${base}.${extension}`;
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return unit === 0 ? `${value} ${value === 1 ? "byte" : "bytes"}` : `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

const numberFormat = new Intl.NumberFormat("en-US");
export function formatCount(value) {
  return numberFormat.format(Number(value) || 0);
}

// Text for values that did not come through a VARCHAR cast (raw SQL statements).
export function cellText(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (typeof value === "bigint" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (ArrayBuffer.isView(value)) return `<${value.byteLength} bytes>`;
  try {
    return JSON.stringify(value?.toJSON ? value.toJSON() : value, (key, item) => (typeof item === "bigint" ? item.toString() : item));
  } catch {
    return String(value);
  }
}

export function friendlyError(error) {
  const message = String(error?.message || error || "Something went wrong.");
  if (/out of memory|memory limit|could not allocate|Cannot enlarge memory/i.test(message)) {
    return "This file needs more memory than the browser allows. Close other tabs and try again, or save the data as Parquet for the best performance with very large files.";
  }
  if (/failed to fetch|NetworkError|extension/i.test(message) && /parquet|json|install|load/i.test(message)) {
    return "The reader for this format could not be downloaded. Check your connection and try again.";
  }
  // Keep DuckDB's own first line, which usually names the line or column at fault.
  return message.split("\n")[0];
}
