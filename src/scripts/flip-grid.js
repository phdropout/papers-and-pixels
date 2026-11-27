import { dailyNumber } from "./puzzle-common.js";
import { LEVELS, generatePuzzle, isSolved, press } from "./flip-grid-core.js";
import { arrowMove, buildCells, focusCell, runPuzzle } from "./puzzle-runner.js";

const root = document.querySelector('[data-puzzle="flip-grid"]');
if (root) {
  let cells = [];
  let showHint = false;

  // The tiles still to press: the recorded answer, adjusted for the player's own presses.
  const hintSet = (state) => {
    const set = new Set(state.answer);
    for (const index of state.pressed) set.has(index) ? set.delete(index) : set.add(index);
    return set;
  };

  const flip = (ctx, index) => ctx.commit((state) => {
    state.lit = press(state.lit, state.size, index);
    state.pressed.push(index);
    state.moves += 1;
  });

  runPuzzle(root, {
    id: "flip-grid",
    storageKey: "papers-pixels-flip-grid-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const { size, lit, answer } = generatePuzzle(level, rng);
      return { size, start: lit, lit: [...lit], answer, pressed: [], moves: 0 };
    },
    isValidSave(saved) {
      const n = LEVELS[saved.level].size;
      return saved.size === n && saved.lit?.length === n * n && saved.start?.length === n * n && Array.isArray(saved.answer) && Array.isArray(saved.pressed);
    },
    mount(ctx) {
      const n = ctx.state.size;
      ctx.board.style.setProperty("--size", String(n));
      cells = buildCells(ctx.board, n * n, "pz-cell fg-cell");
      ctx.board.replaceChildren(...cells);
    },
    render(ctx) {
      const { size: n, lit } = ctx.state;
      const hints = showHint ? hintSet(ctx.state) : new Set();
      cells.forEach((cell, index) => {
        cell.classList.toggle("is-lit", Boolean(lit[index]));
        cell.classList.toggle("is-hint", hints.has(index));
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        cell.setAttribute("aria-label", `Row ${Math.floor(index / n) + 1}, column ${(index % n) + 1}, ${lit[index] ? "lit" : "off"}${hints.has(index) ? ", press this" : ""}`);
      });
      const left = lit.reduce((sum, value) => sum + value, 0);
      root.querySelector("[data-lit-count]").textContent = `${left} ${left === 1 ? "tile" : "tiles"} still lit`;
    },
    labelText: (state) => `${LEVELS[state.level].label}${state.daily ? `, today’s puzzle #${dailyNumber(state.daily)}` : ""}, ${state.moves} ${state.moves === 1 ? "move" : "moves"}`,
    solvedText: (state, time) => [`Cleared in ${state.moves} ${state.moves === 1 ? "move" : "moves"}`, LEVELS[state.level].label, state.daily && `Today’s puzzle #${dailyNumber(state.daily)}`, time && `Time ${time}`].filter(Boolean).join(" · "),
    snapshot: (state) => ({ lit: [...state.lit], pressed: [...state.pressed], moves: state.moves }),
    restore: (state, snapshot) => Object.assign(state, snapshot),
    reset: (state) => Object.assign(state, { lit: [...state.start], pressed: [], moves: 0 }),
    isSolved: (state) => isSolved(state.lit),
    onClick(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      const index = Number(cell.dataset.cell);
      focusCell(cells, index, ctx);
      flip(ctx, index);
    },
    onKey(event, ctx) {
      const n = ctx.state.size;
      const next = arrowMove(event.key, ctx.selected, n, n);
      if (next !== null) {
        event.preventDefault();
        focusCell(cells, next, ctx);
        ctx.render();
      }
    },
    onControl(button, ctx) {
      if (!button.matches("[data-hint]")) return;
      showHint = !showHint;
      button.setAttribute("aria-pressed", String(showHint));
      ctx.render();
    },
  });
}
