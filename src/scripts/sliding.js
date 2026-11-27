import { dailyNumber } from "./puzzle-common.js";
import { LEVELS, generatePuzzle, isSolved, slide, tileForArrow } from "./sliding-core.js";
import { runPuzzle } from "./puzzle-runner.js";

const root = document.querySelector('[data-puzzle="sliding"]');
if (root) {
  let tiles = new Map(); // Tile number -> button.
  let goalCells = []; // The small finished board beside the puzzle.
  const goal = root.querySelector("[data-goal]");
  const goalCount = root.querySelector("[data-goal-count]");

  const move = (ctx, index) => ctx.commit((state) => {
    const next = slide(state.tiles, state.size, index);
    if (!next) return false;
    state.moves += Math.abs(Math.floor(index / state.size) - Math.floor(state.tiles.indexOf(0) / state.size)) + Math.abs((index % state.size) - (state.tiles.indexOf(0) % state.size));
    state.tiles = next;
  });

  runPuzzle(root, {
    id: "sliding",
    storageKey: "papers-pixels-sliding-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const { size, tiles: start } = generatePuzzle(level, rng);
      return { size, start, tiles: [...start], moves: 0 };
    },
    isValidSave(saved) {
      const n = LEVELS[saved.level].size;
      return saved.size === n && saved.tiles?.length === n * n && saved.start?.length === n * n && new Set(saved.tiles).size === n * n;
    },
    mount(ctx) {
      const n = ctx.state.size;
      ctx.board.style.setProperty("--size", String(n));
      tiles = new Map();
      const buttons = [];
      for (let number = 1; number < n * n; number++) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sl-tile";
        button.dataset.tile = String(number);
        button.textContent = String(number);
        tiles.set(number, button);
        buttons.push(button);
      }
      ctx.board.replaceChildren(...buttons);
      // The finished board: every number in order, with the gap last.
      goal.style.setProperty("--size", String(n));
      goalCells = Array.from({ length: n * n }, (_, index) => {
        const cell = document.createElement("span");
        if (index === n * n - 1) cell.className = "is-gap";
        else cell.textContent = String(index + 1);
        return cell;
      });
      goal.replaceChildren(...goalCells);
    },
    render(ctx) {
      const { size: n, tiles: order } = ctx.state;
      const gap = order.indexOf(0);
      let home = 0;
      order.forEach((number, index) => {
        if (!number) return;
        const button = tiles.get(number);
        const row = Math.floor(index / n), col = index % n;
        button.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
        const isHome = number === index + 1;
        button.classList.toggle("is-home", isHome);
        goalCells[number - 1]?.classList.toggle("is-done", isHome);
        if (isHome) home++;
        // Any tile in line with the gap can slide (with the tiles between them).
        const movable = row === Math.floor(gap / n) || col === gap % n;
        button.disabled = ctx.state.solved;
        button.setAttribute("aria-label", `Tile ${number}, row ${row + 1}, column ${col + 1}${isHome ? ", in place" : ""}${movable ? ", can move" : ""}`);
      });
      goalCount.textContent = `${home} of ${n * n - 1} tiles in place`;
    },
    labelText: (state) => `${LEVELS[state.level].label}${state.daily ? `, today’s puzzle #${dailyNumber(state.daily)}` : ""}, ${state.moves} ${state.moves === 1 ? "move" : "moves"}`,
    solvedText: (state, time) => [`Solved in ${state.moves} ${state.moves === 1 ? "move" : "moves"}`, LEVELS[state.level].label, state.daily && `Today’s puzzle #${dailyNumber(state.daily)}`, time && `Time ${time}`].filter(Boolean).join(" · "),
    snapshot: (state) => ({ tiles: [...state.tiles], moves: state.moves }),
    restore: (state, snapshot) => { state.tiles = snapshot.tiles; state.moves = snapshot.moves; },
    reset: (state) => { state.tiles = [...state.start]; state.moves = 0; },
    isSolved: (state) => isSolved(state.tiles),
    onClick(event, ctx) {
      const button = event.target.closest("[data-tile]");
      if (!button) return;
      move(ctx, ctx.state.tiles.indexOf(Number(button.dataset.tile)));
      button.focus();
    },
    onKey(event, ctx) {
      const index = tileForArrow(ctx.state.tiles, ctx.state.size, event.key);
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      if (index >= 0) move(ctx, index);
    },
  });
}
