import {
  SPREADSHEET_LIMIT, blocksFor, clampLogicalTop, detectFormat, exportName, formatBytes, formatCount, friendlyError,
  isNumericType, nextSort, rowWindow, scrollScale, shouldMaterialize, viewSql,
} from "./data-viewer-core.js";

const root = document.querySelector("[data-data-viewer]");
if (root) setUp(root);

function setUp(root) {
  const find = (name) => root.querySelector(`[data-${name}]`);
  const el = {
    file: find("file"), upload: find("upload"), loading: find("loading"), loadingTitle: find("loading-title"),
    loadingDetail: find("loading-detail"), workspace: find("workspace"), format: find("format"), fileName: find("file-name"),
    facts: find("facts"), sheetWrap: find("sheet-wrap"), sheet: find("sheet"), notice: find("notice"), search: find("search"),
    range: find("range"), count: find("count"), gridWrap: find("grid-wrap"), grid: find("grid"), head: find("head"), body: find("body"),
    empty: find("empty"), cell: find("cell"), cellLabel: find("cell-label"), cellValue: find("cell-value"),
    fullscreen: find("fullscreen"), fullscreenLabel: find("fullscreen-label"),
    summary: find("summary"), sql: find("sql"), run: find("run"), sqlStatus: find("sql-status"), sqlWrap: find("sql-wrap"),
    sqlHead: find("sql-head"), sqlBody: find("sql-body"), exportSummary: find("export-summary"),
    status: find("status"), error: find("error"),
  };
  const tabs = [...root.querySelectorAll("[data-tab]")];
  const panels = Object.fromEntries([...root.querySelectorAll("[data-panel]")].map((panel) => [panel.dataset.panel, panel]));
  const exportButtons = [...root.querySelectorAll("[data-export]")];
  const SQL_PREVIEW_ROWS = 1000;
  const MAX_CELL_CHARS = 240;
  const ROW_HEIGHT = 34; // Matches --dv-row in data-viewer.css.
  const BLOCK = 200; // Rows fetched per query.
  const OVERSCAN = 8; // Extra rows drawn above and below the visible ones.
  const CACHE_BLOCKS = 40;

  let enginePromise = null;
  let sheetWorker = null;
  let loadId = 0; // Ignores results from a load that was cancelled or replaced.
  let searchId = 0;
  let searchTimer = 0;
  let loadingTimer = 0;
  let exporting = false;
  const state = {
    name: "", format: null, size: 0, columns: [], total: 0, matching: 0, search: "", sort: null,
    tab: "table", summaryReady: false, lastSql: null, ready: false,
  };

  // Continuous scrolling: rows load in blocks as they come into view.
  const view = {
    generation: 0, cache: new Map(), needed: [], loading: false, failed: false,
    logicalTop: 0, expectedScrollTop: 0, scale: { bodyHeight: 0, ratio: 1 },
    rendered: new Map(), frame: 0, widthsLocked: false, numeric: [],
  };

  // ---- Engine and workers -------------------------------------------------

  function engine() {
    enginePromise ||= import("./data-viewer-engine.js")
      .then(({ createEngine }) => createEngine())
      .then((instance) => {
        instance.onSchemaChange(() => setNotice("Some values could not be read as numbers or dates, so those columns are shown as text."));
        return instance;
      })
      .catch((error) => { enginePromise = null; throw error; });
    return enginePromise;
  }

  async function stopEngine() {
    const pending = enginePromise;
    enginePromise = null;
    sheetWorker?.terminate();
    sheetWorker = null;
    if (pending) {
      try { await (await pending).terminate(); } catch { /* It never started. */ }
    }
  }

  function askSheets(message) {
    sheetWorker ||= new Worker(new URL("./spreadsheet-worker.js", import.meta.url), { type: "module" });
    return new Promise((resolve, reject) => {
      sheetWorker.onmessage = ({ data }) => (data.type === "error" ? reject(new Error(data.message)) : resolve(data));
      sheetWorker.onerror = (event) => { event.preventDefault(); reject(new Error("The spreadsheet could not be read.")); };
      sheetWorker.postMessage(message);
    });
  }

  // ---- Loading ------------------------------------------------------------

  function showLoading(title, detail = "") {
    el.upload.hidden = true;
    el.workspace.hidden = true;
    el.loading.hidden = false;
    el.loadingTitle.textContent = title;
    const started = performance.now();
    clearInterval(loadingTimer);
    const tick = () => {
      const seconds = Math.round((performance.now() - started) / 1000);
      el.loadingDetail.textContent = [detail, seconds >= 2 ? `${seconds} s` : ""].filter(Boolean).join(" · ");
    };
    tick();
    loadingTimer = setInterval(tick, 1000);
  }

  function hideLoading() {
    clearInterval(loadingTimer);
    el.loading.hidden = true;
  }

  function showError(error) {
    el.error.textContent = typeof error === "string" ? error : friendlyError(error);
    el.error.hidden = false;
  }

  function clearMessages() {
    el.error.hidden = true;
    el.error.textContent = "";
    el.status.textContent = "";
  }

  function backToStart() {
    hideLoading();
    state.ready = false;
    view.generation++;
    el.workspace.hidden = true;
    el.upload.hidden = false;
  }

  async function openFile(file) {
    clearMessages();
    const format = detectFormat(file.name);
    if (!format) {
      showError("This file type is not supported. Choose a CSV, TSV, Excel, OpenDocument, Parquet, or JSON file.");
      return;
    }
    if (format.kind === "spreadsheet" && file.size > SPREADSHEET_LIMIT) {
      showError(`This workbook is ${formatBytes(file.size)}. Spreadsheets are unpacked in full, so save large ones as CSV and open that instead.`);
      return;
    }
    const id = ++loadId;
    try {
      showLoading("Starting the data engine", "This happens once per visit");
      const db = await engine();
      if (id !== loadId) return;
      showLoading(`Reading ${file.name}`, formatBytes(file.size));
      let result, sheets = [];
      const materialize = shouldMaterialize(format, file.size);
      if (format.kind === "spreadsheet") {
        sheets = (await askSheets({ type: "open", file })).names;
        if (id !== loadId) return;
        result = await loadSheet(db, sheets[0]);
      } else {
        result = await db.loadFile(file, format, materialize);
      }
      if (id !== loadId) return;
      Object.assign(state, { name: file.name, format, size: file.size, ...freshView(result) });
      showWorkspace(sheets);
      const notices = [];
      if (format.kind === "csv" && !materialize) notices.push("This large file is read directly from disk to save memory, so scrolling, sorting, and searching can take a few seconds. For faster browsing, download it as Parquet and open that file instead.");
      if (result.relaxed) notices.push("Some values could not be read as numbers or dates, so columns are shown as text.");
      setNotice(notices.join(" "));
    } catch (error) {
      if (id !== loadId) return;
      backToStart();
      showError(error);
    }
  }

  async function loadSheet(db, name) {
    const { bytes } = await askSheets({ type: "sheet", name });
    if (!bytes.length) throw new Error(`The sheet “${name}” is empty.`);
    return db.loadText(bytes);
  }

  async function openSample() {
    clearMessages();
    const id = ++loadId;
    try {
      showLoading("Starting the data engine", "This happens once per visit");
      const db = await engine();
      if (id !== loadId) return;
      showLoading("Creating 1,000,000 sample rows");
      const result = await db.loadSample();
      if (id !== loadId) return;
      Object.assign(state, { name: "sample-orders", format: { kind: "sample", label: "Sample data" }, size: 0, ...freshView(result) });
      showWorkspace([]);
      setNotice("");
    } catch (error) {
      if (id !== loadId) return;
      backToStart();
      showError(error);
    }
  }

  function freshView(result) {
    return {
      columns: result.columns, total: result.total, matching: result.total, search: "", sort: null,
      summaryReady: false, lastSql: null, ready: true,
    };
  }

  // ---- Workspace ----------------------------------------------------------

  function showWorkspace(sheets) {
    hideLoading();
    el.upload.hidden = true;
    el.workspace.hidden = false;
    el.format.textContent = state.format.label;
    el.fileName.textContent = state.name;
    el.search.value = "";
    el.sheetWrap.hidden = sheets.length < 2;
    if (sheets.length) el.sheet.replaceChildren(...sheets.map((name) => new Option(name, name)));
    el.sqlWrap.hidden = true;
    el.sqlStatus.textContent = "";
    el.summary.replaceChildren();
    renderFacts();
    renderHead();
    resetRows({ columnsChanged: true });
    if (state.tab === "columns") loadSummary();
    updateExport();
  }

  function renderFacts() {
    const facts = [`${formatCount(state.total)} rows`, `${formatCount(state.columns.length)} columns`];
    if (state.size) facts.push(formatBytes(state.size));
    el.facts.replaceChildren(...facts.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  }

  function setNotice(text) {
    el.notice.textContent = text;
    el.notice.hidden = !text;
  }

  function renderHead() {
    const row = document.createElement("tr");
    const corner = document.createElement("th");
    corner.scope = "col";
    corner.className = "dv-rownum";
    corner.innerHTML = '<span class="sr-only">Row number</span>#';
    row.append(corner);
    for (const column of state.columns) {
      const th = document.createElement("th");
      th.scope = "col";
      if (isNumericType(column.type)) th.className = "dv-num";
      const active = state.sort?.column === column.name;
      th.setAttribute("aria-sort", active ? (state.sort.direction === "asc" ? "ascending" : "descending") : "none");
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.sortColumn = column.name;
      const name = Object.assign(document.createElement("span"), { className: "dv-col-name", textContent: column.name });
      const type = Object.assign(document.createElement("span"), { className: "dv-col-type", textContent: column.type.toLowerCase() });
      const arrow = Object.assign(document.createElement("span"), { className: "dv-sort", textContent: active ? (state.sort.direction === "asc" ? "↑" : "↓") : "↕" });
      arrow.setAttribute("aria-hidden", "true");
      button.append(name, arrow, type);
      button.title = `Sort by ${column.name}`;
      th.append(button);
      row.append(th);
    }
    el.head.replaceChildren(row);
    view.numeric = state.columns.map((column) => isNumericType(column.type));
  }

  function cellNode(value, numeric) {
    const td = document.createElement("td");
    if (numeric) td.className = "dv-num";
    if (value === null) {
      td.innerHTML = '<span class="dv-null">null</span>';
    } else {
      td.textContent = value.length > MAX_CELL_CHARS ? `${value.slice(0, MAX_CELL_CHARS)}…` : value;
    }
    return td;
  }

  // ---- Continuous scrolling -------------------------------------------------

  function viewHeight() {
    return Math.max(ROW_HEIGHT, el.gridWrap.clientHeight - el.head.offsetHeight);
  }

  // Start over at the top, for a new file, search, or sort.
  function resetRows({ columnsChanged = false } = {}) {
    view.generation++;
    view.cache.clear();
    view.rendered.clear();
    view.needed = [];
    view.failed = false;
    view.logicalTop = 0;
    view.expectedScrollTop = 0;
    if (columnsChanged) unlockWidths();
    el.gridWrap.scrollTop = 0;
    el.cell.hidden = true;
    el.grid.setAttribute("aria-rowcount", String(state.matching + 1));
    el.count.textContent = state.search ? `${formatCount(state.matching)} matching rows` : "";
    render();
  }

  function scheduleRender() {
    if (!view.frame) view.frame = requestAnimationFrame(() => { view.frame = 0; render(); });
  }

  function spacer(height) {
    const tr = document.createElement("tr");
    tr.className = "dv-spacer";
    tr.setAttribute("aria-hidden", "true");
    const td = document.createElement("td");
    td.colSpan = state.columns.length + 1;
    td.style.height = `${height}px`;
    tr.append(td);
    return tr;
  }

  function rowNode(index, values) {
    const tr = document.createElement("tr");
    tr.dataset.row = String(index);
    tr.setAttribute("aria-rowindex", String(index + 2));
    const th = document.createElement("th");
    th.scope = "row";
    th.className = "dv-rownum";
    th.textContent = formatCount(index + 1);
    tr.append(th);
    if (values) {
      tr.dataset.loaded = "";
      values.forEach((value, column) => tr.append(cellNode(value, view.numeric[column])));
    } else {
      tr.className = "dv-placeholder";
      const td = document.createElement("td");
      td.colSpan = state.columns.length;
      td.innerHTML = '<span class="dv-skeleton"></span>';
      tr.append(td);
    }
    return tr;
  }

  function render() {
    if (!state.ready || el.workspace.hidden || panels.table.hidden) return;
    const total = state.matching;
    const height = viewHeight();
    view.scale = scrollScale(total, ROW_HEIGHT, height);
    const scrollTop = el.gridWrap.scrollTop;
    // A scroll we did not start ourselves (scrollbar, touch, find-in-page) sets the position.
    if (Math.abs(scrollTop - view.expectedScrollTop) > 1) view.logicalTop = scrollTop * view.scale.ratio;
    view.logicalTop = clampLogicalTop(view.logicalTop, total, ROW_HEIGHT, height);
    view.expectedScrollTop = scrollTop;

    el.empty.hidden = total > 0;
    const win = rowWindow({ total, rowHeight: ROW_HEIGHT, viewHeight: height, scrollTop, logicalTop: view.logicalTop, overscan: OVERSCAN });
    const rows = [];
    const rendered = new Map();
    for (let index = win.start; index < win.end; index++) {
      const block = Math.floor(index / BLOCK);
      const values = view.cache.get(block)?.[index - block * BLOCK];
      let tr = view.rendered.get(index);
      if (!tr || (values !== undefined) !== tr.hasAttribute("data-loaded")) tr = rowNode(index, values);
      rendered.set(index, tr);
      rows.push(tr);
    }
    view.rendered = rendered;
    const bottom = Math.max(0, view.scale.bodyHeight - win.offset - (win.end - win.start) * ROW_HEIGHT);
    el.body.replaceChildren(spacer(win.offset), ...rows, spacer(bottom));

    if (total) {
      const first = Math.floor(view.logicalTop / ROW_HEIGHT) + 1;
      const last = Math.min(total, Math.floor((view.logicalTop + height - 1) / ROW_HEIGHT) + 1);
      el.range.textContent = `Rows ${formatCount(first)}–${formatCount(last)} of ${formatCount(total)}${state.search ? " matching" : ""}`;
    } else {
      el.range.textContent = state.search ? "No matching rows" : "No rows";
    }

    // Fetch the blocks in view first, then the margin around them.
    const visibleStart = Math.floor(view.logicalTop / ROW_HEIGHT);
    const inView = blocksFor(visibleStart, Math.min(total, visibleStart + Math.ceil(height / ROW_HEIGHT) + 1), BLOCK);
    view.needed = [...new Set([...inView, ...blocksFor(win.start, win.end, BLOCK)])].filter((block) => !view.cache.has(block));
    pump();
  }

  // Fetch one block at a time, always the most useful one for the current view.
  async function pump() {
    if (view.loading || view.failed || !view.needed.length) return;
    const block = view.needed[0];
    const generation = view.generation;
    view.loading = true;
    let rows = null, failure = null;
    try {
      const db = await engine();
      rows = await db.page({ columns: state.columns, search: state.search, sort: state.sort, limit: BLOCK, offset: block * BLOCK });
    } catch (error) {
      failure = error;
    }
    view.loading = false;
    if (generation !== view.generation) { pump(); return; }
    if (failure?.schemaChanged) {
      state.columns = failure.columns;
      state.summaryReady = false;
      if (state.sort && !state.columns.some((column) => column.name === state.sort.column)) state.sort = null;
      renderHead();
      resetRows({ columnsChanged: true });
      return;
    }
    if (failure) {
      view.failed = true;
      showError(failure);
      return;
    }
    view.cache.set(block, rows);
    // Forget the blocks loaded longest ago, keeping the ones in view.
    for (const key of view.cache.keys()) {
      if (view.cache.size <= CACHE_BLOCKS) break;
      if (key !== block && !view.needed.includes(key)) view.cache.delete(key);
    }
    render();
    if (!view.widthsLocked) lockWidths();
  }

  // Fix column widths after the first rows load, so columns do not shift while scrolling.
  function lockWidths() {
    const cells = [...(el.head.rows[0]?.cells || [])];
    if (!cells.length || !el.body.querySelector("tr[data-loaded]")) return;
    const widths = cells.map((cell) => Math.ceil(cell.getBoundingClientRect().width));
    // Row numbers grow as you scroll, so size that column for the last one.
    const rowNumber = el.body.querySelector("tr[data-loaded] th");
    if (rowNumber) {
      const style = getComputedStyle(rowNumber);
      const context = (lockWidths.canvas ||= document.createElement("canvas")).getContext("2d");
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const text = context.measureText(formatCount(state.total)).width;
      widths[0] = Math.max(widths[0], Math.ceil(text + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 10));
    }
    const colgroup = document.createElement("colgroup");
    for (const width of widths) {
      const col = document.createElement("col");
      col.style.width = `${width}px`;
      colgroup.append(col);
    }
    el.grid.querySelector("colgroup")?.remove();
    el.grid.prepend(colgroup);
    el.grid.style.width = `${widths.reduce((sum, width) => sum + width, 0)}px`;
    el.grid.classList.add("dv-fixed");
    view.widthsLocked = true;
  }

  function unlockWidths() {
    el.grid.querySelector("colgroup")?.remove();
    el.grid.style.width = "";
    el.grid.classList.remove("dv-fixed");
    view.widthsLocked = false;
  }

  // Very long tables have a scaled scrollbar. Move row by row for the wheel and keys.
  function scrollLogical(target) {
    const height = viewHeight();
    view.logicalTop = clampLogicalTop(target, state.matching, ROW_HEIGHT, height);
    el.gridWrap.scrollTop = view.logicalTop / view.scale.ratio;
    view.expectedScrollTop = el.gridWrap.scrollTop;
    scheduleRender();
  }

  el.gridWrap.addEventListener("scroll", scheduleRender, { passive: true });
  el.gridWrap.addEventListener("wheel", (event) => {
    if (view.scale.ratio <= 1 || event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? ROW_HEIGHT : event.deltaMode === 2 ? viewHeight() : 1;
    scrollLogical(view.logicalTop + event.deltaY * unit);
  }, { passive: false });
  el.gridWrap.addEventListener("keydown", (event) => {
    if (view.scale.ratio <= 1 || event.target !== el.gridWrap) return;
    const page = viewHeight() - ROW_HEIGHT;
    const moves = {
      ArrowDown: view.logicalTop + ROW_HEIGHT, ArrowUp: view.logicalTop - ROW_HEIGHT,
      PageDown: view.logicalTop + page, PageUp: view.logicalTop - page, " ": view.logicalTop + (event.shiftKey ? -page : page),
      Home: 0, End: Number.MAX_SAFE_INTEGER,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    scrollLogical(moves[event.key]);
  });
  new ResizeObserver(scheduleRender).observe(el.gridWrap);

  async function applySearch() {
    const search = el.search.value.trim();
    if (search === state.search) return;
    const id = ++searchId;
    try {
      el.status.textContent = "Searching…";
      const db = await engine();
      const matching = search ? await db.count({ columns: state.columns, search }) : state.total;
      if (id !== searchId) return;
      Object.assign(state, { search, matching });
      el.status.textContent = "";
      updateExport();
      resetRows();
    } catch (error) {
      if (id !== searchId) return;
      el.status.textContent = "";
      if (error?.schemaChanged) { state.columns = error.columns; renderHead(); resetRows({ columnsChanged: true }); applySearch(); return; }
      showError(error);
    }
  }

  // ---- Columns and SQL ----------------------------------------------------

  async function loadSummary() {
    if (state.summaryReady) return;
    state.summaryReady = true;
    el.summary.innerHTML = '<tr><td colspan="7" class="dv-help">Summarizing every column…</td></tr>';
    try {
      const rows = await (await engine()).summarize();
      const fragment = document.createDocumentFragment();
      for (const row of rows) {
        const tr = document.createElement("tr");
        const name = Object.assign(document.createElement("th"), { scope: "row", textContent: row.column_name });
        const missing = row.null_percentage == null ? "" : `${Number(row.null_percentage).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
        // Dates and times average to a timestamp, which stays as DuckDB writes it.
        const average = Number(row.avg);
        const mean = row.avg == null ? "" : Number.isFinite(average) ? average.toLocaleString("en-US", { maximumFractionDigits: 4 }) : String(row.avg).replace(/\.\d+$/, "");
        const values = [String(row.column_type).toLowerCase(), row.min, row.max, mean, row.approx_unique == null ? "" : formatCount(row.approx_unique), missing];
        tr.append(name, ...values.map((value, index) => {
          const td = document.createElement("td");
          td.textContent = value ?? "";
          if (index >= 4) td.className = "dv-num";
          if (index === 0) td.className = "dv-type";
          return td;
        }));
        fragment.append(tr);
      }
      el.summary.replaceChildren(fragment);
    } catch (error) {
      state.summaryReady = false;
      el.summary.replaceChildren();
      if (error?.schemaChanged) { state.columns = error.columns; renderHead(); resetRows({ columnsChanged: true }); return loadSummary(); }
      showError(error);
    }
  }

  async function runSql() {
    const sql = el.sql.value.trim();
    if (!sql || !state.ready) return;
    clearMessages();
    el.run.disabled = true;
    el.sqlStatus.textContent = "Running…";
    const started = performance.now();
    try {
      const db = await engine();
      const result = await db.runSql(sql, SQL_PREVIEW_ROWS);
      const seconds = ((performance.now() - started) / 1000).toFixed(2);
      state.lastSql = result.readOnly ? sql : null;
      const head = document.createElement("tr");
      head.append(...result.columns.map((name) => Object.assign(document.createElement("th"), { scope: "col", textContent: name })));
      el.sqlHead.replaceChildren(head);
      const fragment = document.createDocumentFragment();
      for (const values of result.rows) {
        const tr = document.createElement("tr");
        tr.append(...values.map((value) => cellNode(value, false)));
        fragment.append(tr);
      }
      el.sqlBody.replaceChildren(fragment);
      el.sqlWrap.hidden = !result.columns.length;
      const shown = `${formatCount(result.rows.length)} ${result.rows.length === 1 ? "row" : "rows"}`;
      el.sqlStatus.textContent = result.truncated
        ? `Showing the first ${shown} in ${seconds} s. Export to get every row.`
        : `${shown} in ${seconds} s.`;
      // A statement may have changed the data table itself.
      if (!result.readOnly) {
        el.sqlStatus.textContent += " The Table tab has been refreshed.";
        await refreshAfterChange(db);
      }
    } catch (error) {
      el.sqlStatus.textContent = "";
      showError(error);
    } finally {
      el.run.disabled = false;
      updateExport();
    }
  }

  async function refreshAfterChange(db) {
    try {
      const result = await db.runSql("DESCRIBE data", 10000);
      state.columns = result.rows.map(([name, type]) => ({ name, type }));
      state.total = state.matching = await db.count({ columns: state.columns, search: "" });
      Object.assign(state, { search: "", sort: null, summaryReady: false });
      el.search.value = "";
      renderFacts();
      renderHead();
      resetRows({ columnsChanged: true });
    } catch {
      // The statement removed the table. Keep showing the rows already loaded.
    }
  }

  // ---- Export -------------------------------------------------------------

  function exportQuery() {
    if (state.tab === "sql") return state.lastSql;
    return viewSql({ columns: state.columns, search: state.search, sort: state.sort });
  }

  function updateExport() {
    let text;
    if (state.tab === "sql") {
      text = state.lastSql ? "Download every row of your latest query." : "Run a query to download its result.";
    } else if (state.search) {
      text = `Download the ${formatCount(state.matching)} rows that match your search${state.sort ? ", in the current order" : ""}.`;
    } else {
      text = `Download all ${formatCount(state.total)} rows${state.sort ? " in the current order" : ""}.`;
    }
    el.exportSummary.textContent = text;
    const unavailable = exporting || !state.ready || !exportQuery();
    exportButtons.forEach((button) => { button.disabled = unavailable; });
  }

  async function download(format) {
    const query = exportQuery();
    if (!query || exporting) return;
    exporting = true;
    updateExport();
    clearMessages();
    el.status.textContent = format === "parquet" ? "Creating your Parquet file…" : "Creating your CSV file…";
    try {
      const bytes = await (await engine()).exportQuery(query, format);
      const type = format === "parquet" ? "application/vnd.apache.parquet" : "text/csv";
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      const link = Object.assign(document.createElement("a"), { href: url, download: exportName(state.tab === "sql" ? `${state.name}-query` : state.name, format) });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      el.status.textContent = `Your ${format === "parquet" ? "Parquet" : "CSV"} file is ready (${formatBytes(bytes.byteLength)}).`;
    } catch (error) {
      el.status.textContent = "";
      showError(error);
    } finally {
      exporting = false;
      updateExport();
    }
  }

  // ---- Full screen --------------------------------------------------------
  // The whole tool goes full screen, so messages and exports stay visible.
  // Browsers without element full screen (such as Safari on iPhone) fill the window instead.

  const isFullscreen = () => document.fullscreenElement === root || root.classList.contains("dv-expanded");

  function syncFullscreen() {
    const on = isFullscreen();
    el.fullscreen.setAttribute("aria-pressed", String(on));
    el.fullscreenLabel.textContent = on ? "Exit full screen" : "Full screen";
    root.classList.toggle("dv-is-fullscreen", on);
    scheduleRender();
  }

  function setExpanded(on) {
    root.classList.toggle("dv-expanded", on);
    document.documentElement.classList.toggle("dv-lock-scroll", on);
    syncFullscreen();
  }

  async function toggleFullscreen() {
    if (isFullscreen()) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      else setExpanded(false);
      return;
    }
    if (document.fullscreenEnabled && root.requestFullscreen) {
      try { await root.requestFullscreen({ navigationUI: "hide" }); return; } catch { /* Fall back to filling the window. */ }
    }
    setExpanded(true);
  }

  document.addEventListener("fullscreenchange", syncFullscreen);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && root.classList.contains("dv-expanded")) setExpanded(false);
  });

  // ---- Tabs ---------------------------------------------------------------

  function selectTab(name, focus = false) {
    state.tab = name;
    for (const tab of tabs) {
      const selected = tab.dataset.tab === name;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    }
    for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
    if (name === "columns") loadSummary();
    if (name === "table") scheduleRender();
    updateExport();
  }

  // ---- Events -------------------------------------------------------------

  root.addEventListener("click", (event) => {
    const target = event.target.closest("button, td");
    if (!target || !root.contains(target)) return;
    if (target.matches("[data-choose]")) el.file.click();
    else if (target.matches("[data-sample]")) openSample();
    else if (target.matches("[data-cancel]")) { loadId++; stopEngine(); backToStart(); el.status.textContent = "Opening was cancelled."; }
    else if (target.matches("[data-fullscreen]")) toggleFullscreen();
    else if (target.matches("[data-sort-column]")) {
      state.sort = nextSort(state.sort, target.dataset.sortColumn);
      renderHead();
      root.querySelector(`[data-sort-column="${CSS.escape(target.dataset.sortColumn)}"]`)?.focus();
      updateExport();
      resetRows();
    }
    else if (target.matches("[data-tab]")) selectTab(target.dataset.tab);
    else if (target.matches("[data-run]")) runSql();
    else if (target.matches("[data-export]")) download(target.dataset.export);
    else if (target.matches("[data-cell-close]")) el.cell.hidden = true;
    else if (target.matches("td") && el.body.contains(target)) showCell(target);
  });

  function showCell(td) {
    const tr = td.parentElement;
    if (!tr.hasAttribute("data-loaded")) return;
    const index = Number(tr.dataset.row);
    const column = td.cellIndex - 1;
    const block = Math.floor(index / BLOCK);
    const value = view.cache.get(block)?.[index - block * BLOCK]?.[column];
    if (column < 0 || value === undefined) return;
    el.cellLabel.textContent = `Row ${formatCount(index + 1)} · ${state.columns[column].name}`;
    el.cellValue.textContent = value === null ? "null" : value;
    el.cell.hidden = false;
  }

  root.querySelector(".dv-tabs").addEventListener("keydown", (event) => {
    const index = tabs.findIndex((tab) => tab.dataset.tab === state.tab);
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    selectTab(tabs[(moves[event.key] + tabs.length) % tabs.length].dataset.tab, true);
  });

  el.file.addEventListener("change", () => {
    const [file] = el.file.files;
    el.file.value = "";
    if (file) openFile(file);
  });

  el.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, 300);
  });
  el.search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { clearTimeout(searchTimer); applySearch(); }
  });

  el.sheet.addEventListener("change", async () => {
    const id = ++loadId;
    clearMessages();
    el.status.textContent = `Opening “${el.sheet.value}”…`;
    root.classList.add("dv-busy");
    try {
      const result = await loadSheet(await engine(), el.sheet.value);
      if (id !== loadId) return;
      Object.assign(state, freshView(result));
      el.search.value = "";
      el.status.textContent = "";
      el.summary.replaceChildren();
      renderFacts();
      renderHead();
      resetRows({ columnsChanged: true });
      if (state.tab === "columns") loadSummary();
      updateExport();
      setNotice(result.relaxed ? "Some values could not be read as numbers or dates, so columns are shown as text." : "");
    } catch (error) {
      if (id !== loadId) return;
      el.status.textContent = "";
      showError(error);
    } finally {
      root.classList.remove("dv-busy");
    }
  });

  el.sql.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      runSql();
    }
  });

  // Drag and drop anywhere on the tool.
  let dragDepth = 0;
  root.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    dragDepth++;
    root.classList.add("dv-file-drag");
  });
  root.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
  root.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) root.classList.remove("dv-file-drag");
  });
  root.addEventListener("drop", (event) => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    dragDepth = 0;
    root.classList.remove("dv-file-drag");
    openFile(event.dataTransfer.files[0]);
  });

  if (navigator.platform?.startsWith("Mac")) root.querySelector(".dv-sql-actions kbd").textContent = "⌘ ↵";
}
