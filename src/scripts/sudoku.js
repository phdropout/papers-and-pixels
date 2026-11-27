import { CELLS, DIFFICULTIES, PEERS, boxOf, colOf, conflicts, generatePuzzle, isComplete, remainingCounts, rowOf } from "./sudoku-core.js";
import { createHistory, createRng, createTicker, dailyNumber, formatDuration, loadPreferences, loadSaved, randomSeed, savePreferences, saveProgress, shelvePuzzle, takeShelved, todayKey } from "./puzzle-common.js";
import { bindSolvedDialog, celebrate } from "./puzzle-dialog.js";

const root = document.querySelector("[data-sudoku]");
if (root) setUp(root);

function setUp(root) {
  const STORAGE_KEY = "papers-pixels-sudoku-v1";
  const find = (name) => root.querySelector(`[data-${name}]`);
  const board = find("board");
  const cellButtons = [...root.querySelectorAll("[data-cell]")];
  const levelButtons = [...root.querySelectorAll("[data-level]")];
  const padButtons = [...root.querySelectorAll("[data-number]")];
  const el = {
    clock: find("clock"), label: find("label"), status: find("status"), solved: find("solved"), solvedDetail: find("solved-detail"),
    notes: find("notes"), undo: find("undo"), mistakes: find("mistakes"), clockWrap: find("clock-wrap"), showTimer: find("show-timer"),
  };
  const history = createHistory();
  const dialog = bindSolvedDialog(el.solved);
  let game = null; // { seed, difficulty, daily, puzzle, solution, entries, notes, elapsed, solved }
  let selected = 0;
  let notesMode = false;
  let level = "medium";
  const ticker = createTicker(tick);
  const preferences = loadPreferences();

  // ---- Game lifecycle ---------------------------------------------------

  function start(difficulty, daily = false) {
    const seed = daily ? `sudoku-${difficulty}-${todayKey()}` : randomSeed();
    const { puzzle, solution } = generatePuzzle(difficulty, createRng(seed));
    game = {
      seed, difficulty, daily: daily ? todayKey() : null, puzzle, solution,
      entries: new Array(CELLS).fill(0), notes: new Array(CELLS).fill(0), elapsed: 0, solved: false,
    };
    history.clear();
    selected = puzzle.findIndex((value) => !value);
    setLevel(difficulty);
    announce(daily ? `Today’s ${DIFFICULTIES[difficulty].label.toLowerCase()} puzzle is ready.` : `New ${DIFFICULTIES[difficulty].label.toLowerCase()} puzzle.`);
    ticker.stop();
    persist();
    render();
  }

  function restore(saved = loadSaved(STORAGE_KEY)) {
    const valid = saved && DIFFICULTIES[saved.difficulty] && [saved.puzzle, saved.solution, saved.entries, saved.notes].every((list) => Array.isArray(list) && list.length === CELLS);
    if (!valid) return false;
    game = { ...saved, elapsed: Number(saved.elapsed) || 0, solved: Boolean(saved.solved) };
    history.clear();
    ticker.stop();
    setLevel(game.difficulty);
    selected = Math.max(0, game.puzzle.findIndex((value) => !value));
    if (game.solved) {
      announce("Your last puzzle is solved. Start a new one when you are ready.");
    } else {
      announce("Welcome back. Your puzzle is where you left it.");
    }
    render();
    return true;
  }

  // Picking a level shows it at once: the puzzle you left there, or a new one.
  function switchLevel(difficulty) {
    if (!DIFFICULTIES[difficulty] || game?.difficulty === difficulty) return;
    if (game) shelvePuzzle(STORAGE_KEY, game.difficulty, game);
    const parked = takeShelved(STORAGE_KEY, difficulty);
    if (parked && !parked.solved && parked.difficulty === difficulty && restore(parked)) {
      persist();
      announce(`Back to your ${DIFFICULTIES[difficulty].label.toLowerCase()} puzzle.`);
    } else {
      start(difficulty);
    }
  }

  // Links from the homepage end in #today: open today's puzzle, picking up
  // where the player left it if they already started it.
  function openToday() {
    const today = todayKey();
    const saved = loadSaved(STORAGE_KEY);
    if (saved?.daily === today && restore(saved)) return;
    if (saved && DIFFICULTIES[saved.difficulty]) shelvePuzzle(STORAGE_KEY, saved.difficulty, saved);
    const parked = takeShelved(STORAGE_KEY, "medium");
    if (parked?.daily === today && restore(parked)) return persist();
    start("medium", true);
  }

  function persist() {
    if (game) saveProgress(STORAGE_KEY, game);
  }

  function setLevel(difficulty) {
    level = difficulty;
    levelButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.level === difficulty)));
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

  function remember() {
    history.push({ entries: [...game.entries], notes: [...game.notes] });
  }

  function enter(number) {
    if (!game || game.solved || game.puzzle[selected]) return;
    remember();
    if (notesMode) {
      if (game.entries[selected]) game.entries[selected] = 0;
      game.notes[selected] ^= 1 << number;
    } else if (game.entries[selected] === number) {
      game.entries[selected] = 0;
    } else {
      game.entries[selected] = number;
      game.notes[selected] = 0;
      // A placed number can no longer be a note anywhere it would repeat.
      for (const peer of PEERS[selected]) game.notes[peer] &= ~(1 << number);
    }
    afterMove();
  }

  function erase() {
    if (!game || game.solved || game.puzzle[selected]) return;
    if (!game.entries[selected] && !game.notes[selected]) return;
    remember();
    game.entries[selected] = 0;
    game.notes[selected] = 0;
    afterMove();
  }

  function undo() {
    const snapshot = history.pop();
    if (!snapshot || !game || game.solved) return;
    game.entries = snapshot.entries;
    game.notes = snapshot.notes;
    afterMove(false);
    announce("Undone.");
  }

  function restart() {
    if (!game) return;
    if (game.entries.some(Boolean) || game.notes.some(Boolean)) remember();
    game.entries.fill(0);
    game.notes.fill(0);
    game.solved = false;
    game.elapsed = 0;
    announce("Started over. Undo brings your answers back.");
    ticker.stop();
    persist();
    render();
  }

  function afterMove(clearStatus = true) {
    const grid = game.puzzle.map((value, index) => value || game.entries[index]);
    const justSolved = !game.solved && isComplete(grid, game.solution);
    if (isComplete(grid, game.solution)) {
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

  function render() {
    if (!game) return;
    const grid = game.puzzle.map((value, index) => value || game.entries[index]);
    const clashes = conflicts(grid);
    const showMistakes = el.mistakes.checked;
    const focusValue = grid[selected];
    cellButtons.forEach((button, index) => {
      const value = grid[index];
      const given = Boolean(game.puzzle[index]);
      const wrong = clashes.has(index) || (showMistakes && !given && value && value !== game.solution[index]);
      const peer = index !== selected && (rowOf(index) === rowOf(selected) || colOf(index) === colOf(selected) || boxOf(index) === boxOf(selected));
      button.className = "pz-cell";
      button.classList.toggle("is-given", given);
      button.classList.toggle("is-entry", !given && Boolean(value));
      button.classList.toggle("is-selected", index === selected);
      button.classList.toggle("is-peer", peer);
      button.classList.toggle("is-same", Boolean(focusValue) && value === focusValue);
      button.classList.toggle("is-wrong", Boolean(wrong));
      button.tabIndex = index === selected ? 0 : -1;
      if (value) {
        button.textContent = String(value);
      } else if (game.notes[index]) {
        const marks = document.createElement("span");
        marks.className = "sd-notes";
        marks.setAttribute("aria-hidden", "true");
        for (let number = 1; number <= 9; number++) {
          const mark = document.createElement("span");
          mark.textContent = game.notes[index] & (1 << number) ? String(number) : "";
          marks.append(mark);
        }
        button.replaceChildren(marks);
      } else {
        button.textContent = "";
      }
      button.setAttribute("aria-label", describe(index, value, given, wrong));
    });

    const left = remainingCounts(grid);
    padButtons.forEach((button) => {
      const number = Number(button.dataset.number);
      const count = button.querySelector("[data-left]");
      if (left[number] > 0) {
        const word = document.createElement("span");
        word.className = "sd-left-word";
        word.textContent = " left";
        count.replaceChildren(String(left[number]), word);
      } else {
        count.textContent = "Done";
      }
      button.setAttribute("aria-label", left[number] > 0 ? `Enter ${number}, ${left[number]} left` : `Enter ${number}, all placed`);
      button.disabled = game.solved || (left[number] <= 0 && !notesMode);
    });

    el.label.textContent = game.daily
      ? `${DIFFICULTIES[game.difficulty].label}, today’s puzzle #${dailyNumber(game.daily)}`
      : `${DIFFICULTIES[game.difficulty].label} puzzle`;
    el.clock.textContent = formatDuration(game.elapsed);
    el.clockWrap.hidden = !preferences.showTimer;
    if (game.solved) el.label.textContent += " · Solved";
    el.showTimer.checked = preferences.showTimer;
    el.notes.setAttribute("aria-pressed", String(notesMode));
    el.undo.disabled = !history.size || game.solved;
    if (game.solved) {
      el.solvedDetail.textContent = [`${DIFFICULTIES[game.difficulty].label} Sudoku`, game.daily && `Today’s puzzle #${dailyNumber(game.daily)}`, preferences.showTimer && `Time ${formatDuration(game.elapsed)}`].filter(Boolean).join(" · ");
    }
  }

  function describe(index, value, given, wrong) {
    const place = `Row ${rowOf(index) + 1}, column ${colOf(index) + 1}`;
    if (value) return `${place}, ${value}${given ? ", given" : ""}${wrong ? ", mistake" : ""}`;
    const notes = [];
    for (let number = 1; number <= 9; number++) if (game.notes[index] & (1 << number)) notes.push(number);
    return notes.length ? `${place}, empty, notes ${notes.join(" ")}` : `${place}, empty`;
  }

  function select(index, focus = true) {
    selected = Math.min(CELLS - 1, Math.max(0, index));
    render();
    if (focus) cellButtons[selected].focus();
  }

  // ---- Events -------------------------------------------------------------

  board.addEventListener("click", (event) => {
    const cell = event.target.closest("[data-cell]");
    if (cell) select(Number(cell.dataset.cell));
  });

  board.addEventListener("keydown", (event) => {
    if (!game) return;
    const moves = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
    if (event.key in moves) {
      event.preventDefault();
      const row = rowOf(selected), col = colOf(selected);
      if (event.key === "ArrowLeft" && col === 0) return select(selected + 8);
      if (event.key === "ArrowRight" && col === 8) return select(selected - 8);
      if (event.key === "ArrowUp" && row === 0) return select(selected + 72);
      if (event.key === "ArrowDown" && row === 8) return select(selected - 72);
      return select(selected + moves[event.key]);
    }
    if (/^[1-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      return enter(Number(event.key));
    }
    if (["Backspace", "Delete", "0"].includes(event.key)) {
      event.preventDefault();
      return erase();
    }
    if (event.key.toLowerCase() === "n" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      notesMode = !notesMode;
      announce(notesMode ? "Notes on." : "Notes off.");
      return render();
    }
    if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      undo();
    }
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !root.contains(button)) return;
    if (button.matches("[data-number]")) {
      enter(Number(button.dataset.number));
      cellButtons[selected].focus();
    } else if (button.matches("[data-level]")) {
      switchLevel(button.dataset.level);
    } else if (button.matches("[data-new]")) {
      start(level);
    } else if (button.matches("[data-daily]")) {
      start(level, true);
    } else if (button.matches("[data-notes]")) {
      notesMode = !notesMode;
      render();
    } else if (button.matches("[data-erase]")) {
      erase();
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
  else if (!restore()) start(level);
}
