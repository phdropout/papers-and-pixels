import { LEVELS, cageLabel, conflicts, generatePuzzle, isSolved } from "./calcudoku-core.js";
import { arrowMove, focusCell, runPuzzle } from "./puzzle-runner.js";

const OP_WORDS = { "+": "add", "-": "subtract", "*": "multiply", "/": "divide", "=": "" };

const root = document.querySelector('[data-puzzle="calcudoku"]');
if (root) {
  let cells = [];
  let cageOf = [];
  const pad = [...root.querySelectorAll("[data-digit]")];

  const enter = (ctx, digit) => {
    const index = ctx.selected;
    if (digit > ctx.state.size) return;
    ctx.commit((state) => {
      const next = state.values[index] === digit ? 0 : digit;
      if (next === state.values[index]) return false;
      state.values[index] = next;
    });
  };
  const erase = (ctx) => ctx.commit((state) => {
    if (!state.values[ctx.selected]) return false;
    state.values[ctx.selected] = 0;
  });

  runPuzzle(root, {
    id: "calcudoku",
    storageKey: "papers-pixels-calcudoku-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      return { ...puzzle, values: new Array(puzzle.size * puzzle.size).fill(0) };
    },
    isValidSave(saved) {
      const n = LEVELS[saved.level].size;
      return saved.size === n && saved.values?.length === n * n && saved.solution?.length === n * n && Array.isArray(saved.cages) && saved.cages.every((cage) => Array.isArray(cage.cells));
    },
    mount(ctx) {
      const { size: n, cages } = ctx.state;
      ctx.board.style.setProperty("--size", String(n));
      cageOf = new Array(n * n);
      cages.forEach((cage, index) => cage.cells.forEach((cell) => { cageOf[cell] = index; }));
      cells = Array.from({ length: n * n }, (_, index) => {
        const row = Math.floor(index / n), col = index % n;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pz-cell cd-cell";
        button.dataset.cell = String(index);
        button.classList.toggle("edge-right", col < n - 1 && cageOf[index + 1] !== cageOf[index]);
        button.classList.toggle("edge-bottom", row < n - 1 && cageOf[index + n] !== cageOf[index]);
        const cage = cages[cageOf[index]];
        if (cage.cells[0] === index) button.append(Object.assign(document.createElement("span"), { className: "cd-label", textContent: cageLabel(cage) }));
        button.append(Object.assign(document.createElement("span"), { className: "cd-value" }));
        return button;
      });
      ctx.board.replaceChildren(...cells);
      // Only the digits this grid uses.
      pad.forEach((button) => { button.hidden = Number(button.dataset.digit) > n; });
    },
    render(ctx) {
      const { size: n, cages, values, solution } = ctx.state;
      const broken = conflicts(n, cages, values);
      cells.forEach((cell, index) => {
        const value = values[index];
        const wrong = broken.has(index) || (ctx.showMistakes && value && value !== solution[index]);
        cell.querySelector(".cd-value").textContent = value ? String(value) : "";
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.classList.toggle("is-wrong", Boolean(wrong));
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        const cage = cages[cageOf[index]];
        const rule = cage.op === "=" ? `cage of 1 cell, ${cage.target}` : `cage of ${cage.cells.length} cells, ${cage.target} by ${OP_WORDS[cage.op]}`;
        cell.setAttribute("aria-label", `Row ${Math.floor(index / n) + 1}, column ${(index % n) + 1}, ${rule}, ${value || "empty"}${wrong ? ", mistake" : ""}`);
      });
      pad.forEach((button) => { button.disabled = ctx.state.solved; });
    },
    snapshot: (state) => [...state.values],
    restore: (state, values) => { state.values = values; },
    reset: (state) => state.values.fill(0),
    isSolved: (state) => isSolved(state.values, state.solution),
    onClick(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      focusCell(cells, Number(cell.dataset.cell), ctx);
      ctx.render();
    },
    onKey(event, ctx) {
      const n = ctx.state.size;
      const next = arrowMove(event.key, ctx.selected, n, n);
      if (next !== null) {
        event.preventDefault();
        focusCell(cells, next, ctx);
        return ctx.render();
      }
      if (/^[1-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        return enter(ctx, Number(event.key));
      }
      if (["Backspace", "Delete", "0"].includes(event.key)) {
        event.preventDefault();
        erase(ctx);
      }
    },
    onControl(button, ctx) {
      if (button.matches("[data-digit]")) enter(ctx, Number(button.dataset.digit));
      else if (button.matches("[data-erase]")) erase(ctx);
      else return;
      cells[ctx.selected]?.focus();
    },
  });
}
