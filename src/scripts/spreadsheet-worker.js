// Unpacks Excel and OpenDocument workbooks off the main thread, then hands one
// sheet at a time to the Data Viewer as CSV text.
import * as XLSX from "xlsx";

let workbook = null;
const pad = (value, width = 2) => String(value).padStart(width, "0");

// Date cells are stored as serial numbers. Write them as ISO text, without a
// time zone, so the data engine recognizes them as dates.
function isoDates(sheet) {
  for (const row of sheet["!data"] || []) {
    for (const cell of row || []) {
      if (!cell || cell.t !== "n" || !cell.z || !XLSX.SSF.is_date(cell.z)) continue;
      const parts = XLSX.SSF.parse_date_code(cell.v);
      if (!parts) continue;
      const date = `${pad(parts.y, 4)}-${pad(parts.m)}-${pad(parts.d)}`;
      const time = parts.H || parts.M || parts.S ? ` ${pad(parts.H)}:${pad(parts.M)}:${pad(Math.floor(parts.S))}` : "";
      cell.t = "s";
      cell.v = cell.w = date + time;
    }
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "open") {
      workbook = XLSX.read(await data.file.arrayBuffer(), { type: "array", dense: true, cellNF: true });
      self.postMessage({ type: "sheets", names: workbook.SheetNames });
    } else if (data.type === "sheet") {
      const sheet = workbook?.Sheets[data.name];
      if (!sheet) throw new Error("That sheet is no longer available.");
      isoDates(sheet);
      const bytes = new TextEncoder().encode(XLSX.utils.sheet_to_csv(sheet, { blankrows: false, rawNumbers: true }));
      self.postMessage({ type: "csv", bytes }, [bytes.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: "error", message: String(error?.message || error) });
  }
};
