import { LEVELS, generatePuzzle, isSolved, review } from "./light-up-core.js";
import { arrowMove, focusCell, runPuzzle } from "./puzzle-runner.js";
import { bulbIcon, dotIcon } from "./puzzle-icons.js";

const root = document.querySelector('[data-puzzle="light-up"]');
if (root) {
  // Marks on white cells: 0 empty, 1 bulb, 2 dot (no bulb here). Selecting cycles empty, bulb, dot.
  const NEXT = { 0: 1, 1: 2, 2: 0 };
  let cells = [];

  const setMark = (ctx, index, value) => ctx.commit((state) => {
    if (state.black[index] || state.marks[index] === value) return false;
    state.marks[index] = value;
  });

  runPuzzle(root, {
    id: "light-up",
    storageKey: "papers-pixels-light-up-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      return { ...puzzle, marks: new Array(puzzle.size * puzzle.size).fill(0) };
    },
    isValidSave(saved) {
      const n = LEVELS[saved.level].size;
      return saved.size === n && [saved.black, saved.numbers, saved.marks, saved.solution].every((list) => list?.length === n * n);
    },
    mount(ctx) {
      const { size: n, black, numbers } = ctx.state;
      ctx.board.style.setProperty("--size", String(n));
      cells = black.map((isBlack, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.cell = String(index);
        button.className = isBlack ? "pz-cell lu-black" : "pz-cell lu-white";
        if (isBlack && numbers[index] >= 0) button.textContent = String(numbers[index]);
        return button;
      });
      ctx.selected = black.indexOf(false);
      ctx.board.replaceChildren(...cells);
    },
    render(ctx) {
      const { size: n, black, numbers, marks, solution } = ctx.state;
      const { lit, clashing, over, met } = review(n, black, numbers, marks);
      cells.forEach((cell, index) => {
        const row = Math.floor(index / n) + 1, col = (index % n) + 1;
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        if (black[index]) {
          cell.classList.toggle("is-wrong", over.has(index));
          cell.classList.toggle("is-met", met.has(index));
          cell.setAttribute("aria-label", `Row ${row}, column ${col}, black${numbers[index] >= 0 ? `, needs ${numbers[index]} bulbs` : ""}${over.has(index) ? ", too many bulbs" : ""}`);
          return;
        }
        const mark = marks[index];
        const wrong = clashing.has(index) || (ctx.showMistakes && mark === 1 && !solution[index]);
        cell.classList.toggle("is-lit", Boolean(lit[index]));
        cell.classList.toggle("is-wrong", wrong);
        if (cell.dataset.mark !== String(mark)) {
          cell.dataset.mark = String(mark);
          cell.replaceChildren(...(mark === 1 ? [bulbIcon()] : mark === 2 ? [dotIcon()] : []));
        }
        const what = mark === 1 ? "bulb" : mark === 2 ? "marked no bulb" : lit[index] ? "lit" : "dark";
        cell.setAttribute("aria-label", `Row ${row}, column ${col}, ${what}${wrong ? ", lit by another bulb" : ""}`);
      });
    },
    snapshot: (state) => [...state.marks],
    restore: (state, marks) => { state.marks = marks; },
    reset: (state) => state.marks.fill(0),
    isSolved: (state) => isSolved(state.size, state.black, state.numbers, state.marks),
    onClick(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      const index = Number(cell.dataset.cell);
      focusCell(cells, index, ctx);
      if (ctx.state.black[index]) return ctx.render();
      setMark(ctx, index, NEXT[ctx.state.marks[index]]);
    },
    onKey(event, ctx) {
      const n = ctx.state.size;
      const next = arrowMove(event.key, ctx.selected, n, n);
      if (next !== null) {
        event.preventDefault();
        focusCell(cells, next, ctx);
        return ctx.render();
      }
      const key = event.key.toLowerCase();
      const map = { b: 1, l: 1, "1": 1, ".": 2, d: 2, "2": 2, backspace: 0, delete: 0, "0": 0 };
      if (key in map) {
        event.preventDefault();
        setMark(ctx, ctx.selected, map[key]);
      } else if (key === " " || key === "enter") {
        event.preventDefault();
        setMark(ctx, ctx.selected, NEXT[ctx.state.marks[ctx.selected]]);
      }
    },
  });
}
