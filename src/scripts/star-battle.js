import { LEVELS, conflicts, generatePuzzle, isSolved } from "./star-battle-core.js";
import { arrowMove, buildCells, focusCell, runPuzzle } from "./puzzle-runner.js";
import { markIcon, starIcon } from "./puzzle-icons.js";

const root = document.querySelector('[data-puzzle="star-battle"]');
if (root) {
  let cells = [];
  // 0 empty, 1 star, 2 ruled out. Selecting a cell goes empty, ruled out, star.
  const STATES = { 0: "empty", 1: "star", 2: "ruled out" };
  const NEXT = { 0: 2, 2: 1, 1: 0 };

  runPuzzle(root, {
    id: "star-battle",
    storageKey: "papers-pixels-star-battle-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const { size, regions, solution } = generatePuzzle(level, rng);
      return { size, regions, solution, marks: new Array(size * size).fill(0) };
    },
    isValidSave(saved) {
      const n = saved.size;
      return LEVELS[saved.level].size === n && saved.regions?.length === n * n && saved.marks?.length === n * n && saved.solution?.length === n;
    },
    mount(ctx) {
      const n = ctx.state.size;
      ctx.board.style.setProperty("--size", String(n));
      cells = buildCells(ctx.board, n * n);
      ctx.board.replaceChildren(...cells);
    },
    render(ctx) {
      const { size: n, regions, marks, solution } = ctx.state;
      const broken = conflicts(n, regions, marks);
      cells.forEach((cell, index) => {
        const row = Math.floor(index / n), col = index % n;
        const mark = marks[index];
        const wrong = broken.has(index) || (ctx.showMistakes && mark === 1 && solution[row] !== col);
        cell.dataset.region = String(regions[index]);
        cell.classList.toggle("edge-right", col < n - 1 && regions[index + 1] !== regions[index]);
        cell.classList.toggle("edge-bottom", row < n - 1 && regions[index + n] !== regions[index]);
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.classList.toggle("is-wrong", wrong);
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        if (cell.dataset.mark !== String(mark)) {
          cell.dataset.mark = String(mark);
          cell.replaceChildren(...(mark === 1 ? [starIcon()] : mark === 2 ? [markIcon()] : []));
        }
        cell.setAttribute("aria-label", `Row ${row + 1}, column ${col + 1}, region ${regions[index] + 1}, ${STATES[mark]}${wrong ? ", breaks a rule" : ""}`);
      });
    },
    snapshot: (state) => [...state.marks],
    restore: (state, marks) => { state.marks = marks; },
    reset: (state) => state.marks.fill(0),
    isSolved: (state) => isSolved(state.size, state.marks, state.solution),
    onClick(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      const index = Number(cell.dataset.cell);
      ctx.selected = index;
      ctx.commit((state) => { state.marks[index] = NEXT[state.marks[index]]; });
    },
    onKey(event, ctx) {
      const n = ctx.state.size;
      const next = arrowMove(event.key, ctx.selected, n, n);
      if (next !== null) {
        event.preventDefault();
        focusCell(cells, next, ctx);
        return ctx.render();
      }
      const set = (value) => {
        event.preventDefault();
        ctx.commit((state) => {
          if (state.marks[ctx.selected] === value) return false;
          state.marks[ctx.selected] = value;
        });
      };
      const key = event.key.toLowerCase();
      if (key === "s" || key === "1") set(1);
      else if (key === "x" || key === "2") set(2);
      else if (key === "backspace" || key === "delete" || key === "0") set(0);
      else if (key === " " || key === "enter") {
        event.preventDefault();
        ctx.commit((state) => { state.marks[ctx.selected] = NEXT[state.marks[ctx.selected]]; });
      }
    },
  });
}
