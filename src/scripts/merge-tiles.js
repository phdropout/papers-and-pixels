import { GOAL, LEVELS, canMove, highest, newGame, play } from "./merge-core.js";
import { runPuzzle } from "./puzzle-runner.js";
import { dailyNumber, loadSaved, saveProgress } from "./puzzle-common.js";

const BEST_KEY = "papers-pixels-merge-best-v1";
const KEYS = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down" };
const SLIDE_MS = 110;

const root = document.querySelector('[data-puzzle="2048"]');
if (root) {
  const board = root.querySelector("[data-board]");
  const scoreEl = root.querySelector("[data-score]");
  const bestEl = root.querySelector("[data-best]");
  const gainEl = root.querySelector("[data-gain]");
  let layer = null;
  let elements = new Map(); // tile id -> element
  let animate = false; // Set by a move, so undo and loading redraw without motion.
  let current = null;
  const best = loadSaved(BEST_KEY) || {};

  const place = (element, cell, size) => {
    element.style.setProperty("--row", String(Math.floor(cell / size)));
    element.style.setProperty("--col", String(cell % size));
  };

  const makeTile = (tile, size, extra = "") => {
    const element = document.createElement("div");
    element.className = `mt-tile${extra}`;
    element.dataset.id = String(tile.id);
    setValue(element, tile.value);
    place(element, tile.cell, size);
    layer.append(element);
    return element;
  };

  function setValue(element, value) {
    if (element.dataset.value === String(value)) return;
    element.dataset.value = String(value);
    element.textContent = String(value);
    element.dataset.digits = String(String(value).length);
  }

  function move(ctx, direction) {
    if (!ctx.state || ctx.state.solved) return;
    if (!canMove(ctx.state.tiles, ctx.state.size)) {
      ctx.announce("No moves left. Undo to try a different move, or start over.");
      return;
    }
    let gained = 0;
    animate = true;
    ctx.commit((state) => {
      const next = play(state, direction);
      if (!next) return false;
      gained = next.gained;
      Object.assign(state, { tiles: next.tiles, nextId: next.nextId, spawns: next.spawns, score: next.score });
    });
    animate = false;
    if (gained) {
      gainEl.textContent = `+${gained}`;
      gainEl.classList.remove("is-showing");
      void gainEl.offsetWidth; // Restart the little rise animation.
      gainEl.classList.add("is-showing");
    }
  }

  current = runPuzzle(root, {
    id: "2048",
    storageKey: "papers-pixels-merge-v1",
    levels: LEVELS,
    defaultLevel: "classic",
    lostText: "No moves left. Undo to try a different move, or start over.",
    lostTitle: "No moves left",
    lostDetail: (state) => [`Score ${state.score}`, `Highest tile ${highest(state.tiles)}`, state.score >= (best[state.level] || 0) && state.score > 0 ? "A new best" : `Best ${best[state.level] || 0}`].join(" · "),
    // Making 2048 offers Keep going: the same board carries on until no moves are left.
    keepGoing: true,
    solvedTitle: "You made 2048",
    keepGoingText: "Keep going. Aim for 4096.",
    create: (level, rng) => newGame(level, rng),
    isValidSave(saved) {
      const n = LEVELS[saved.level].size;
      return saved.size === n && Array.isArray(saved.tiles) && saved.tiles.every((tile) => tile.cell >= 0 && tile.cell < n * n) && Number.isFinite(saved.seed);
    },
    mount(ctx) {
      const n = ctx.state.size;
      board.style.setProperty("--size", String(n));
      const cells = Array.from({ length: n * n }, () => Object.assign(document.createElement("span"), { className: "mt-cell" }));
      layer = Object.assign(document.createElement("div"), { className: "mt-layer" });
      board.replaceChildren(...cells, layer);
      elements = new Map();
    },
    render(ctx) {
      const { tiles, size, score, level } = ctx.state;
      const alive = new Set(tiles.map((tile) => tile.id));
      for (const tile of tiles) {
        const existing = elements.get(tile.id);
        if (existing) {
          setValue(existing, tile.value);
          place(existing, tile.cell, size);
          continue;
        }
        if (animate && tile.from) {
          // The two tiles slide into place, then the merged tile pops in over them.
          for (const id of tile.from) {
            const source = elements.get(id);
            if (!source) continue;
            place(source, tile.cell, size);
            source.classList.add("is-leaving");
            setTimeout(() => source.remove(), SLIDE_MS);
            elements.delete(id);
          }
          elements.set(tile.id, makeTile(tile, size, " is-merged"));
        } else {
          elements.set(tile.id, makeTile(tile, size, animate && tile.fresh ? " is-new" : ""));
        }
      }
      for (const [id, element] of elements) {
        if (!alive.has(id)) { element.remove(); elements.delete(id); }
      }
      if (score > (best[level] || 0)) {
        best[level] = score;
        saveProgress(BEST_KEY, best);
      }
      scoreEl.textContent = String(score);
      bestEl.textContent = String(best[level] || 0);
      board.setAttribute("aria-label", `${LEVELS[level].label} board. Score ${score}. Highest tile ${highest(tiles)}. Use the arrow keys or swipe to move the tiles.`);
    },
    labelText: (state) => `${LEVELS[state.level].label}${state.daily ? `, today’s game #${dailyNumber(state.daily)}` : ""}, highest tile ${highest(state.tiles)}`,
    solvedText: (state, time) => [`Score ${state.score}`, LEVELS[state.level].label, state.daily && `Today’s game #${dailyNumber(state.daily)}`, time && `Time ${time}`].filter(Boolean).join(" · "),
    // Undo keeps the tiles, score, and how many tiles have appeared, so the next tile is the same.
    snapshot: (state) => ({ tiles: state.tiles.map(({ id, value, cell }) => ({ id, value, cell })), nextId: state.nextId, spawns: state.spawns, score: state.score }),
    restore: (state, snapshot) => Object.assign(state, snapshot),
    reset(state) {
      const fresh = newGame(state.level, () => (state.seed % 4294967296) / 4294967296);
      Object.assign(state, { tiles: fresh.tiles, nextId: fresh.nextId, spawns: fresh.spawns, score: 0 });
    },
    isSolved: (state) => highest(state.tiles) >= GOAL && !state.extended,
    isLost: (state) => !canMove(state.tiles, state.size),
    onClick() {},
    onKey() {},
  });

  // Arrow keys and W A S D move the tiles while the board is on screen,
  // unless the player is using a form control.
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !boardOnScreen()) return;
    const direction = KEYS[event.key] || KEYS[event.key.toLowerCase()];
    if (!direction) return;
    if (event.target.closest?.("input, select, textarea, [contenteditable], dialog")) return;
    event.preventDefault();
    move(current, direction);
  });
  // At least 40% of the board is in view, so keys don't hijack scrolling elsewhere on the page.
  function boardOnScreen() {
    const rect = board.getBoundingClientRect();
    const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
    return rect.height > 0 && visible >= rect.height * 0.4;
  }

  // Swipes on the board.
  let start = null;
  board.addEventListener("pointerdown", (event) => {
    start = { x: event.clientX, y: event.clientY };
  });
  board.addEventListener("pointerup", (event) => {
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    start = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    move(current, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  });
  board.addEventListener("pointercancel", () => { start = null; });
}
