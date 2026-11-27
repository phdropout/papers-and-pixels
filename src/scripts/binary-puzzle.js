import { EMPTY, SIZES, generatePuzzle, isComplete, violations } from "./binary-core.js";
import { createHistory, createRng, createTicker, dailyNumber, formatDuration, loadPreferences, loadSaved, randomSeed, savePreferences, saveProgress, shelvePuzzle, takeShelved, todayKey } from "./puzzle-common.js";
import { bindSolvedDialog, celebrate } from "./puzzle-dialog.js";

const root = document.querySelector("[data-binary-puzzle]");
if (root) setUp(root);

function setUp(root) {
  const STORAGE_KEY = "papers-pixels-binary-v1";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const NAMES = { 1: "filled", 0: "open" };
  const find = (name) => root.querySelector(`[data-${name}]`);
  const board = find("board");
  const sizeButtons = [...root.querySelectorAll("[data-size]")];
  const el = {
    clock: find("clock"), label: find("label"), status: find("status"), solved: find("solved"), solvedDetail: find("solved-detail"),
    undo: find("undo"), mistakes: find("mistakes"), clockWrap: find("clock-wrap"), showTimer: find("show-timer"),
  };
  const history = createHistory();
  const dialog = bindSolvedDialog(el.solved);
  let game = null; // { seed, size, daily, puzzle, solution, cells, elapsed, solved }
  let cellButtons = [];
  let selected = 0;
  let chosenSize = 8;
  const ticker = createTicker(tick);
  const preferences = loadPreferences();

  // ---- Game lifecycle ---------------------------------------------------

  function start(size, daily = false) {
    const seed = daily ? `binary-${size}-${todayKey()}` : randomSeed();
    const { puzzle, solution } = generatePuzzle(size, createRng(seed));
    game = { seed, size, daily: daily ? todayKey() : null, puzzle, solution, cells: [...puzzle], elapsed: 0, solved: false };
    history.clear();
    buildBoard();
    selected = Math.max(0, puzzle.indexOf(EMPTY));
    setSize(size);
    announce(daily ? `Today’s ${SIZES[size].label} puzzle is ready.` : `New ${SIZES[size].label} puzzle.`);
    ticker.stop();
    persist();
    render();
  }

  function restore(saved = loadSaved(STORAGE_KEY)) {
    const size = Number(saved?.size);
    const valid = saved && SIZES[size] && [saved.puzzle, saved.solution, saved.cells].every((list) => Array.isArray(list) && list.length === size * size);
    if (!valid) return false;
    game = { ...saved, size, elapsed: Number(saved.elapsed) || 0, solved: Boolean(saved.solved) };
    history.clear();
    ticker.stop();
    buildBoard();
    setSize(size);
    selected = Math.max(0, game.puzzle.indexOf(EMPTY));
    if (game.solved) {
      announce("Your last puzzle is solved. Start a new one when you are ready.");
    } else {
      announce("Welcome back. Your puzzle is where you left it.");
    }
    render();
    return true;
  }

  // Picking a size shows it at once: the puzzle you left there, or a new one.
  function switchSize(size) {
    if (!SIZES[size] || game?.size === size) return;
    if (game) shelvePuzzle(STORAGE_KEY, String(game.size), game);
    const parked = takeShelved(STORAGE_KEY, String(size));
    if (parked && !parked.solved && Number(parked.size) === size && restore(parked)) {
      persist();
      announce(`Back to your ${SIZES[size].label} puzzle.`);
    } else {
      start(size);
    }
  }

  // Links from the homepage end in #today: open today's puzzle, picking up
  // where the player left it if they already started it.
  function openToday() {
    const today = todayKey();
    const saved = loadSaved(STORAGE_KEY);
    if (saved?.daily === today && restore(saved)) return;
    if (saved && SIZES[Number(saved.size)]) shelvePuzzle(STORAGE_KEY, String(saved.size), saved);
    const parked = takeShelved(STORAGE_KEY, String(chosenSize));
    if (parked?.daily === today && restore(parked)) return persist();
    start(chosenSize, true);
  }

  function persist() {
    if (game) saveProgress(STORAGE_KEY, game);
  }

  function setSize(size) {
    chosenSize = size;
    sizeButtons.forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.size) === size)));
  }

  function buildBoard() {
    board.style.setProperty("--size", String(game.size));
    cellButtons = game.cells.map((_, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "pz-cell";
      button.dataset.cell = String(index);
      return button;
    });
    board.replaceChildren(...cellButtons);
  }

  // ---- Clock --------------------------------------------------------------

  // The clock is optional and starts on the first move, not when the page opens.
  function tick() {
    if (!game || game.solved) return ticker.stop();
    game.elapsed += 1;
    el.clock.textContent = formatDuration(game.elapsed);
    if (game.elapsed % 5 === 0) persist();
  }

  function showTimer(on) {
    preferences.showTimer = on;
    savePreferences(preferences);
    render();
  }

  // ---- Moves ----------------------------------------------------------------

  function place(value) {
    if (!game || game.solved || game.puzzle[selected] !== EMPTY) return;
    if (game.cells[selected] === value) return;
    history.push([...game.cells]);
    game.cells[selected] = value;
    afterMove();
  }

  // Empty, then filled, then open, then empty again.
  function cycle() {
    const current = game.cells[selected];
    place(current === EMPTY ? 1 : current === 1 ? 0 : EMPTY);
  }

  function undo() {
    const snapshot = history.pop();
    if (!snapshot || !game || game.solved) return;
    game.cells = snapshot;
    afterMove(false);
    announce("Undone.");
  }

  function restart() {
    if (!game) return;
    if (game.cells.some((value, index) => value !== game.puzzle[index])) history.push([...game.cells]);
    game.cells = [...game.puzzle];
    game.solved = false;
    game.elapsed = 0;
    announce("Started over. Undo brings your circles back.");
    ticker.stop();
    persist();
    render();
  }

  function afterMove(clearStatus = true) {
    const justSolved = !game.solved && isComplete(game.cells, game.solution);
    if (isComplete(game.cells, game.solution)) {
      game.solved = true;
      ticker.stop();
      announce("Solved.");
    } else {
      ticker.start();
      if (clearStatus) el.status.textContent = "";
    }
    persist();
    render();
    if (justSolved) {
      celebrate(board);
      dialog.show();
    }
  }

  // ---- Rendering ----------------------------------------------------------

  function announce(text) {
    el.status.textContent = text;
  }

  function symbol(value) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", value === 1 ? "10" : "9");
    circle.setAttribute("class", value === 1 ? "bn-filled" : "bn-open");
    svg.append(circle);
    return svg;
  }

  function render() {
    if (!game) return;
    const n = game.size;
    const broken = violations(game.cells);
    const showMistakes = el.mistakes.checked;
    cellButtons.forEach((button, index) => {
      const value = game.cells[index];
      const given = game.puzzle[index] !== EMPTY;
      const wrong = broken.has(index) || (showMistakes && !given && value !== EMPTY && value !== game.solution[index]);
      button.className = "pz-cell";
      button.classList.toggle("is-given", given);
      button.classList.toggle("is-entry", !given && value !== EMPTY);
      button.classList.toggle("is-selected", index === selected);
      button.classList.toggle("is-wrong", Boolean(wrong));
      button.tabIndex = index === selected ? 0 : -1;
      if (button.dataset.value !== String(value)) {
        button.dataset.value = String(value);
        button.replaceChildren(...(value === EMPTY ? [] : [symbol(value)]));
      }
      const place = `Row ${Math.floor(index / n) + 1}, column ${(index % n) + 1}`;
      button.setAttribute("aria-label", `${place}, ${value === EMPTY ? "empty" : NAMES[value]}${given ? ", given" : ""}${wrong ? ", breaks a rule" : ""}`);
    });
    el.label.textContent = `${SIZES[n].label}, ${SIZES[n].level.toLowerCase()}${game.daily ? `, today’s puzzle #${dailyNumber(game.daily)}` : ""}`;
    el.clock.textContent = formatDuration(game.elapsed);
    el.clockWrap.hidden = !preferences.showTimer;
    if (game.solved) el.label.textContent += " · Solved";
    el.showTimer.checked = preferences.showTimer;
    el.undo.disabled = !history.size || game.solved;
    if (game.solved) {
      el.solvedDetail.textContent = [`${SIZES[n].label} grid`, game.daily && `Today’s puzzle #${dailyNumber(game.daily)}`, preferences.showTimer && `Time ${formatDuration(game.elapsed)}`].filter(Boolean).join(" · ");
    }
  }

  function select(index, focus = true) {
    selected = Math.min(game.cells.length - 1, Math.max(0, index));
    render();
    if (focus) cellButtons[selected].focus();
  }

  // ---- Events -------------------------------------------------------------

  board.addEventListener("click", (event) => {
    const cell = event.target.closest("[data-cell]");
    if (!cell) return;
    const index = Number(cell.dataset.cell);
    if (index === selected || event.detail > 0) {
      select(index);
      cycle();
    } else {
      select(index);
    }
  });

  board.addEventListener("keydown", (event) => {
    if (!game) return;
    const n = game.size;
    const row = Math.floor(selected / n), col = selected % n;
    const moves = {
      ArrowUp: row === 0 ? selected + n * (n - 1) : selected - n,
      ArrowDown: row === n - 1 ? selected - n * (n - 1) : selected + n,
      ArrowLeft: col === 0 ? selected + n - 1 : selected - 1,
      ArrowRight: col === n - 1 ? selected - n + 1 : selected + 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      return select(moves[event.key]);
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        undo();
      }
      return;
    }
    if (event.key === "1") { event.preventDefault(); place(1); }
    else if (event.key === "0") { event.preventDefault(); place(0); }
    else if (event.key === "Backspace" || event.key === "Delete") { event.preventDefault(); place(EMPTY); }
    else if (event.key === " " || event.key === "Enter") { event.preventDefault(); cycle(); }
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !root.contains(button) || button.matches("[data-cell]")) return;
    if (button.matches("[data-size]")) {
      switchSize(Number(button.dataset.size));
    } else if (button.matches("[data-new]")) {
      start(chosenSize);
    } else if (button.matches("[data-daily]")) {
      start(chosenSize, true);
    } else if (button.matches("[data-undo]")) {
      undo();
    } else if (button.matches("[data-restart]")) {
      restart();
    }
  });

  el.mistakes.addEventListener("change", render);
  el.showTimer.addEventListener("change", () => showTimer(el.showTimer.checked));
  window.addEventListener("pagehide", persist);

  if (location.hash === "#today") openToday();
  else if (!restore()) start(chosenSize);
}
