import { LEVELS, conflicts, generatePuzzle, isSolved } from "./kakuro-core.js";
import { focusCell, runPuzzle } from "./puzzle-runner.js";

const root = document.querySelector('[data-puzzle="kakuro"]');
if (root) {
  let cells = []; // One element per grid position; white cells are buttons.
  let whites = []; // Indexes of white cells, in reading order.

  const display = (state, index) => state.givens[index] || state.values[index];

  const enter = (ctx, digit) => {
    const index = ctx.selected;
    ctx.commit((state) => {
      if (state.black[index] || state.givens[index]) return false;
      const next = state.values[index] === digit ? 0 : digit;
      if (next === state.values[index]) return false;
      state.values[index] = next;
    });
  };

  // Moves to the nearest white cell in a direction, skipping clue cells.
  const step = (ctx, dRow, dCol) => {
    const { width, height, black } = ctx.state;
    let row = Math.floor(ctx.selected / width), col = ctx.selected % width;
    for (let tries = 0; tries < width * height; tries++) {
      row = (row + dRow + height) % height;
      col = (col + dCol + width) % width;
      const index = row * width + col;
      if (!black[index]) return index;
    }
    return ctx.selected;
  };

  runPuzzle(root, {
    id: "kakuro",
    storageKey: "papers-pixels-kakuro-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      return { ...puzzle, values: new Array(puzzle.width * puzzle.height).fill(0) };
    },
    isValidSave(saved) {
      const { width, height } = LEVELS[saved.level];
      const size = width * height;
      return saved.width === width && saved.height === height && [saved.black, saved.solution, saved.givens, saved.values].every((list) => list?.length === size) && saved.clues && typeof saved.clues === "object";
    },
    mount(ctx) {
      const { width, height, black, clues } = ctx.state;
      ctx.board.style.setProperty("--cols", String(width));
      ctx.board.style.setProperty("--rows", String(height));
      whites = [];
      cells = black.map((isBlack, index) => {
        if (isBlack) {
          const el = document.createElement("div");
          el.className = "kk-black";
          el.setAttribute("aria-hidden", "true");
          const clue = clues[index];
          if (clue) {
            el.classList.add("has-clue");
            if (clue.across) el.append(Object.assign(document.createElement("span"), { className: "kk-across", textContent: String(clue.across) }));
            if (clue.down) el.append(Object.assign(document.createElement("span"), { className: "kk-down", textContent: String(clue.down) }));
          }
          return el;
        }
        whites.push(index);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pz-cell kk-cell";
        button.dataset.cell = String(index);
        return button;
      });
      ctx.selected = whites.find((index) => !ctx.state.givens[index]) ?? whites[0];
      ctx.board.replaceChildren(...cells);
    },
    render(ctx) {
      const state = ctx.state;
      const { width, height, black, clues, solution, givens } = state;
      const shown = black.map((isBlack, index) => (isBlack ? 0 : display(state, index)));
      const broken = conflicts(black, width, height, clues, shown);
      // The clue sums for each white cell, for its spoken label.
      const sums = new Map();
      for (let index = 0; index < black.length; index++) {
        if (!black[index] || !clues[index]) continue;
        const { across, down } = clues[index];
        if (across) for (let col = (index % width) + 1, cell = index + 1; col < width && !black[cell]; col++, cell++) sums.set(cell, { ...sums.get(cell), across });
        if (down) for (let cell = index + width; cell < black.length && !black[cell]; cell += width) sums.set(cell, { ...sums.get(cell), down });
      }
      cells.forEach((cell, index) => {
        if (black[index]) return;
        const value = shown[index];
        const given = Boolean(givens[index]);
        const wrong = broken.has(index) || (ctx.showMistakes && !given && value && value !== solution[index]);
        cell.textContent = value ? String(value) : "";
        cell.classList.toggle("is-given", given);
        cell.classList.toggle("is-entry", !given && Boolean(value));
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.classList.toggle("is-wrong", Boolean(wrong));
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        const row = Math.floor(index / width) + 1, col = (index % width) + 1;
        const clue = sums.get(index) || {};
        cell.setAttribute("aria-label", `Row ${row}, column ${col}, across sum ${clue.across}, down sum ${clue.down}, ${value ? value : "empty"}${given ? ", given" : ""}${wrong ? ", mistake" : ""}`);
      });
      root.querySelectorAll("[data-digit]").forEach((button) => { button.disabled = state.solved; });
    },
    snapshot: (state) => [...state.values],
    restore: (state, values) => { state.values = values; },
    reset: (state) => state.values.fill(0),
    isSolved: (state) => isSolved(state.black, state.black.map((isBlack, index) => (isBlack ? 0 : display(state, index))), state.solution),
    onClick(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      focusCell(cells, Number(cell.dataset.cell), ctx);
      ctx.render();
    },
    onKey(event, ctx) {
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (event.key in moves) {
        event.preventDefault();
        focusCell(cells, step(ctx, ...moves[event.key]), ctx);
        return ctx.render();
      }
      if (/^[1-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        return enter(ctx, Number(event.key));
      }
      if (["Backspace", "Delete", "0"].includes(event.key)) {
        event.preventDefault();
        ctx.commit((state) => {
          if (state.givens[ctx.selected] || !state.values[ctx.selected]) return false;
          state.values[ctx.selected] = 0;
        });
      }
    },
    onControl(button, ctx) {
      if (button.matches("[data-digit]")) {
        enter(ctx, Number(button.dataset.digit));
        cells[ctx.selected]?.focus();
      } else if (button.matches("[data-erase]")) {
        ctx.commit((state) => {
          if (state.givens[ctx.selected] || !state.values[ctx.selected]) return false;
          state.values[ctx.selected] = 0;
        });
        cells[ctx.selected]?.focus();
      }
    },
  });
}
