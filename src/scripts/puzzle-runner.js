// The shared game loop for puzzle pages built on PuzzlePage.astro.
// It owns levels, new and daily puzzles, saved progress, undo, start over, the
// optional timer, and the solved message. Each game supplies its own rules:
//
//   id, storageKey, levels: { key: { label, ... } }, defaultLevel
//   create(level, rng)   -> the puzzle's own state (plain, serializable data)
//   isValidSave(saved)   -> true when saved data can be resumed
//   mount(ctx)           -> builds the board for the current state
//   render(ctx)          -> updates the board from the state
//   snapshot(state)      -> the parts undo restores; restore(state, snapshot)
//   reset(state)         -> clears the player's work for Start over
//   isSolved(state)      -> true when finished
//   onClick(event, ctx), onKey(event, ctx) -> input on the board
// Optional: isLost(state), lostText, solvedText(state), labelText(state),
// onContextMenu(event, ctx), onControl(button, ctx) for other buttons in the page.
import { createHistory, createRng, createTicker, dailyNumber, formatDuration, loadPreferences, loadSaved, randomSeed, savePreferences, saveProgress, shelvePuzzle, takeShelved, todayKey } from "./puzzle-common.js";
import { bindSolvedDialog, celebrate } from "./puzzle-dialog.js";

export function runPuzzle(root, game) {
  const find = (name) => root.querySelector(`[data-${name}]`);
  const levelButtons = [...root.querySelectorAll("[data-level]")];
  const el = {
    board: find("board"), clock: find("clock"), clockWrap: find("clock-wrap"), label: find("label"), status: find("status"),
    solved: find("solved"), solvedTitle: find("solved-title"), solvedDetail: find("solved-detail"),
    undo: find("undo"), mistakes: find("mistakes"), showTimer: find("show-timer"),
  };
  const history = createHistory();
  const dialog = bindSolvedDialog(el.solved);
  const preferences = loadPreferences();
  const ticker = createTicker(tick);
  let state = null;
  let level = game.defaultLevel;

  const ctx = {
    root, board: el.board, game,
    get state() { return state; },
    get showMistakes() { return Boolean(el.mistakes?.checked); },
    selected: 0,
    commit, announce, render, undo,
    // Saves side work that is not part of undo, such as notes beside the board.
    save: () => persist(),
  };

  // ---- Lifecycle ----------------------------------------------------------

  let preparing = 0;
  function start(levelKey, daily = false) {
    dialog.cancel();
    // Larger puzzles take a moment to build: say so, and let the page paint first.
    const ticket = ++preparing;
    el.label.textContent = "Preparing a puzzle…";
    el.board.setAttribute("aria-busy", "true");
    setTimeout(() => {
      if (ticket !== preparing) return;
      build(levelKey, daily);
      el.board.removeAttribute("aria-busy");
    }, 30);
  }

  function build(levelKey, daily) {
    const seed = daily ? `${game.id}-${levelKey}-${todayKey()}` : randomSeed();
    const puzzle = game.create(levelKey, createRng(seed));
    state = { ...puzzle, level: levelKey, daily: daily ? todayKey() : null, elapsed: 0, solved: false };
    history.clear();
    ticker.stop();
    setLevel(levelKey);
    ctx.selected = 0;
    game.mount(ctx);
    const name = game.levels[levelKey].label;
    announce(daily ? `Today’s ${name} puzzle is ready.` : `New ${name} puzzle.`);
    persist();
    render();
  }

  function restore(saved = loadSaved(game.storageKey)) {
    if (!saved || !game.levels[saved.level]) return false;
    try {
      if (!game.isValidSave(saved)) return false;
    } catch {
      return false;
    }
    preparing++; // A puzzle still being built for another level is no longer wanted.
    dialog.cancel();
    el.board.removeAttribute("aria-busy");
    state = { ...saved, elapsed: Number(saved.elapsed) || 0, solved: Boolean(saved.solved) };
    history.clear();
    ticker.stop();
    setLevel(state.level);
    ctx.selected = 0;
    game.mount(ctx);
    announce(state.solved ? "Your last puzzle is solved. Start a new one when you are ready." : "Welcome back. Your puzzle is where you left it.");
    render();
    return true;
  }

  // Picking a level shows it at once: the puzzle you left there, or a new one.
  function switchLevel(levelKey) {
    if (!game.levels[levelKey]) return;
    if (state?.level === levelKey) {
      preparing++;
      el.board.removeAttribute("aria-busy");
      setLevel(levelKey);
      render();
      return;
    }
    if (state) shelvePuzzle(game.storageKey, state.level, state);
    setLevel(levelKey);
    const parked = takeShelved(game.storageKey, levelKey);
    if (parked && !parked.solved && parked.level === levelKey && restore(parked)) {
      persist();
      announce(`Back to your ${game.levels[levelKey].label} puzzle.`);
    } else {
      start(levelKey);
    }
  }

  // Links from the homepage end in #today: open today's puzzle, picking up
  // where the player left it if they already started it.
  function openToday() {
    const today = todayKey();
    const saved = loadSaved(game.storageKey);
    if (saved?.daily === today && restore(saved)) return;
    if (saved && game.levels[saved.level]) shelvePuzzle(game.storageKey, saved.level, saved);
    const parked = takeShelved(game.storageKey, game.defaultLevel);
    if (parked?.daily === today && restore(parked)) return persist();
    start(game.defaultLevel, true);
  }

  function persist() {
    if (state) saveProgress(game.storageKey, state);
  }

  function setLevel(levelKey) {
    level = levelKey;
    levelButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.level === levelKey)));
  }

  // ---- Clock: optional, and only from the first move ----------------------

  function tick() {
    if (!state || state.solved || game.isLost?.(state)) return ticker.stop();
    state.elapsed += 1;
    el.clock.textContent = formatDuration(state.elapsed);
    if (state.elapsed % 5 === 0) persist();
  }

  // ---- Moves --------------------------------------------------------------

  // Applies a change. The mutator returns false when nothing changed.
  function commit(mutate, { record = true } = {}) {
    if (!state || state.solved) return;
    const before = game.snapshot(state);
    if (mutate(state) === false) return;
    if (record) history.push(before);
    afterMove();
  }

  function undo() {
    if (!state || state.solved) return;
    const snapshot = history.pop();
    if (!snapshot) return;
    dialog.cancel();
    game.restore(state, snapshot);
    afterMove(false);
    announce("Undone.");
  }

  function restart() {
    if (!state) return;
    history.push(game.snapshot(state));
    game.reset(state);
    state.solved = false;
    state.elapsed = 0;
    ticker.stop();
    announce("Started over. Undo brings your work back.");
    persist();
    render();
  }

  // Games that end without being solved (2048 with no moves left) can show
  // a closing message too, by giving a lostTitle.
  let lostShown = false;

  function afterMove(clearStatus = true) {
    const justSolved = !state.solved && game.isSolved(state);
    const lost = !justSolved && Boolean(game.isLost?.(state));
    if (game.isSolved(state)) {
      state.solved = true;
      ticker.stop();
      announce("Solved.");
    } else if (lost) {
      ticker.stop();
      announce(game.lostText || "That ends this round. Undo to take it back, or start over.");
    } else {
      ticker.start();
      if (clearStatus) el.status.textContent = "";
    }
    persist();
    render();
    if (justSolved) {
      celebrate(el.board);
      dialog.show({ title: game.solvedTitle || "Puzzle solved", keepGoing: Boolean(game.keepGoing) && !state.extended });
    } else if (lost && !lostShown && game.lostTitle) {
      dialog.show({ title: game.lostTitle, detail: game.lostDetail ? game.lostDetail(state) : game.lostText, undo: true, mood: "over" });
    }
    lostShown = lost;
  }

  // After a win, some games let the player carry on with the same board.
  function keepGoing() {
    if (!state?.solved || !game.keepGoing) return;
    state.solved = false;
    state.extended = true;
    persist();
    render();
    announce(game.keepGoingText || "Keep going.");
  }

  // ---- Rendering ----------------------------------------------------------

  function announce(text) {
    el.status.textContent = text;
  }

  function render() {
    if (!state) return;
    game.render(ctx);
    const info = game.levels[state.level];
    el.label.textContent = `${game.labelText ? game.labelText(state) : `${info.label}${state.daily ? `, today’s puzzle #${dailyNumber(state.daily)}` : ""}`}${state.solved ? " · Solved" : ""}`;
    el.clock.textContent = formatDuration(state.elapsed);
    el.clockWrap.hidden = !preferences.showTimer;
    el.showTimer.checked = preferences.showTimer;
    el.undo.disabled = !history.size || state.solved;
    if (state.solved) {
      const time = preferences.showTimer ? formatDuration(state.elapsed) : "";
      const summary = [`${info.label} puzzle`, state.daily && `Today’s puzzle #${dailyNumber(state.daily)}`, time && `Time ${time}`].filter(Boolean).join(" · ");
      el.solvedDetail.textContent = game.solvedText ? game.solvedText(state, time) : summary;
    }
  }

  // ---- Events -------------------------------------------------------------

  el.board.addEventListener("click", (event) => { if (state) game.onClick(event, ctx); });
  el.board.addEventListener("keydown", (event) => {
    if (!state) return;
    if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      return undo();
    }
    game.onKey(event, ctx);
  });
  if (game.onContextMenu) el.board.addEventListener("contextmenu", (event) => { if (state) game.onContextMenu(event, ctx); });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !root.contains(button) || el.board.contains(button)) return;
    if (button.matches("[data-level]")) {
      switchLevel(button.dataset.level);
    } else if (button.matches("[data-new]")) {
      start(level);
    } else if (button.matches("[data-daily]")) {
      start(level, true);
    } else if (button.matches("[data-undo], [data-dialog-undo]")) {
      undo();
    } else if (button.matches("[data-keep-going]")) {
      keepGoing();
    } else if (button.matches("[data-restart]")) {
      restart();
    } else if (game.onControl) {
      game.onControl(button, ctx);
    }
  });

  el.mistakes?.addEventListener("change", render);
  el.showTimer.addEventListener("change", () => {
    preferences.showTimer = el.showTimer.checked;
    savePreferences(preferences);
    render();
  });
  window.addEventListener("pagehide", persist);

  if (location.hash === "#today") openToday();
  else if (!restore()) start(level);
  return ctx;
}

// Arrow-key movement across a grid, wrapping at the edges. Returns the new
// index, or null when the key is not an arrow.
export function arrowMove(key, index, cols, rows) {
  const row = Math.floor(index / cols), col = index % cols;
  if (key === "ArrowLeft") return row * cols + ((col - 1 + cols) % cols);
  if (key === "ArrowRight") return row * cols + ((col + 1) % cols);
  if (key === "ArrowUp") return ((row - 1 + rows) % rows) * cols + col;
  if (key === "ArrowDown") return ((row + 1) % rows) * cols + col;
  return null;
}

// Builds a set of grid cell buttons with roving focus.
export function buildCells(board, count, className = "pz-cell") {
  const cells = Array.from({ length: count }, (_, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.cell = String(index);
    button.tabIndex = index === 0 ? 0 : -1;
    return button;
  });
  return cells;
}

// Moves the roving focus to a cell.
export function focusCell(cells, index, ctx) {
  ctx.selected = index;
  cells.forEach((cell, position) => { cell.tabIndex = position === index ? 0 : -1; });
  cells[index]?.focus();
}
