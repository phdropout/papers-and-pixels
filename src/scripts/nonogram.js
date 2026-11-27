import { dailyNumber } from "./puzzle-common.js";
import { LEVELS, generatePuzzle, isSolved, satisfiedLines } from "./nonogram-core.js";
import { arrowMove, focusCell, runPuzzle } from "./puzzle-runner.js";
import { markIcon } from "./puzzle-icons.js";

const root = document.querySelector('[data-puzzle="nonogram"]');
if (root) {
  // Player cells: 0 unknown, 1 filled, 2 marked empty.
  const NAMES = { 0: "empty", 1: "filled", 2: "marked empty" };
  let cells = [];
  let rowClueEls = [], colClueEls = [];
  let mode = 1; // What a tap does: 1 fills, 2 marks.
  let stroke = null; // { value } while painting with a pointer.
  const modeButtons = [...root.querySelectorAll("[data-mode]")];

  const game = {
    id: "nonogram",
    storageKey: "papers-pixels-nonogram-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      return { ...puzzle, cells: new Array(puzzle.width * puzzle.height).fill(0) };
    },
    isValidSave(saved) {
      const { width, height } = LEVELS[saved.level];
      return saved.width === width && saved.height === height && saved.cells?.length === width * height && saved.solution?.length === width * height && saved.rowClues?.length === height && saved.colClues?.length === width;
    },
    mount(ctx) {
      const { width, height, rowClues, colClues } = ctx.state;
      const left = Math.max(...rowClues.map((clue) => Math.max(1, clue.length)));
      const top = Math.max(...colClues.map((clue) => Math.max(1, clue.length)));
      const board = ctx.board;
      board.style.setProperty("--cols", String(left + width));
      board.style.setProperty("--rows", String(top + height));
      const parts = [];
      colClueEls = colClues.map((clue, col) => {
        const el = document.createElement("div");
        el.className = "ng-clue ng-col-clue";
        el.style.gridColumn = `${left + col + 1}`;
        el.style.gridRow = `1 / span ${top}`;
        el.setAttribute("aria-hidden", "true");
        for (const run of clue.length ? clue : [0]) el.append(Object.assign(document.createElement("span"), { textContent: String(run) }));
        parts.push(el);
        return el;
      });
      rowClueEls = rowClues.map((clue, row) => {
        const el = document.createElement("div");
        el.className = "ng-clue ng-row-clue";
        el.style.gridRow = `${top + row + 1}`;
        el.style.gridColumn = `1 / span ${left}`;
        el.setAttribute("aria-hidden", "true");
        for (const run of clue.length ? clue : [0]) el.append(Object.assign(document.createElement("span"), { textContent: String(run) }));
        parts.push(el);
        return el;
      });
      cells = Array.from({ length: width * height }, (_, index) => {
        const row = Math.floor(index / width), col = index % width;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pz-cell ng-cell";
        button.dataset.cell = String(index);
        button.style.gridRow = `${top + row + 1}`;
        button.style.gridColumn = `${left + col + 1}`;
        button.classList.toggle("ng-line-right", (col + 1) % 5 === 0 && col < width - 1);
        button.classList.toggle("ng-line-bottom", (row + 1) % 5 === 0 && row < height - 1);
        button.classList.toggle("ng-edge-left", col === 0);
        button.classList.toggle("ng-edge-top", row === 0);
        button.classList.toggle("ng-edge-right", col === width - 1);
        button.classList.toggle("ng-edge-bottom", row === height - 1);
        parts.push(button);
        return button;
      });
      board.replaceChildren(...parts);
    },
    render(ctx) {
      const { width, height, cells: values, solution, rowClues, colClues } = ctx.state;
      const done = satisfiedLines(values, width, height, rowClues, colClues);
      rowClueEls.forEach((el, row) => el.classList.toggle("is-done", done.rows[row]));
      colClueEls.forEach((el, col) => el.classList.toggle("is-done", done.cols[col]));
      cells.forEach((cell, index) => {
        const row = Math.floor(index / width), col = index % width;
        const value = values[index];
        const wrong = ctx.showMistakes && ((value === 1 && !solution[index]) || (value === 2 && solution[index] === 1));
        cell.classList.toggle("is-filled", value === 1);
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.classList.toggle("is-wrong", wrong);
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        if (cell.dataset.value !== String(value)) {
          cell.dataset.value = String(value);
          cell.replaceChildren(...(value === 2 ? [markIcon()] : []));
        }
        const rowClue = rowClues[row].join(" ") || "0", colClue = colClues[col].join(" ") || "0";
        cell.setAttribute("aria-label", `Row ${row + 1} (clue ${rowClue}), column ${col + 1} (clue ${colClue}), ${NAMES[value]}${wrong ? ", mistake" : ""}`);
      });
    },
    snapshot: (state) => [...state.cells],
    restore: (state, values) => { state.cells = values; },
    reset: (state) => state.cells.fill(0),
    isSolved: (state) => isSolved(state.cells, state.solution),
    labelText: (state) => `${LEVELS[state.level].label}${state.daily ? `, today’s puzzle #${dailyNumber(state.daily)}` : ""}`,
    solvedText: (state, time) => [`${LEVELS[state.level].label} picture complete`, state.daily && `Today’s puzzle #${dailyNumber(state.daily)}`, time && `Time ${time}`].filter(Boolean).join(" · "),
    onClick() {
      // Pointer events below do the painting; keyboard uses onKey.
    },
    onKey(event, ctx) {
      const { width, height } = ctx.state;
      const next = arrowMove(event.key, ctx.selected, width, height);
      if (next !== null) {
        event.preventDefault();
        focusCell(cells, next, ctx);
        return ctx.render();
      }
      const set = (value) => {
        event.preventDefault();
        ctx.commit((state) => {
          const target = state.cells[ctx.selected] === value ? 0 : value;
          state.cells[ctx.selected] = target;
        });
      };
      const key = event.key.toLowerCase();
      if (key === " " || key === "enter" || key === "f") set(1);
      else if (key === "x") set(2);
      else if (key === "backspace" || key === "delete") {
        event.preventDefault();
        ctx.commit((state) => { if (!state.cells[ctx.selected]) return false; state.cells[ctx.selected] = 0; });
      }
    },
    onContextMenu(event) {
      if (event.target.closest("[data-cell]")) event.preventDefault();
    },
    onControl(button) {
      if (!button.matches("[data-mode]")) return;
      mode = Number(button.dataset.mode);
      modeButtons.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    },
  };

  const ctx = runPuzzle(root, game);

  // Painting: press on a cell, then drag across others to give them the same value.
  // The right mouse button marks cells as empty.
  const board = ctx.board;
  board.addEventListener("pointerdown", (event) => {
    const cell = event.target.closest("[data-cell]");
    if (!cell || !ctx.state || ctx.state.solved || (event.button !== 0 && event.button !== 2)) return;
    event.preventDefault();
    const index = Number(cell.dataset.cell);
    const tool = event.button === 2 ? 2 : mode;
    const value = ctx.state.cells[index] === tool ? 0 : tool;
    stroke = { value, painted: new Set([index]) };
    focusCell(cells, index, ctx);
    ctx.commit((state) => { state.cells[index] = value; });
    board.setPointerCapture?.(event.pointerId);
  });
  board.addEventListener("pointermove", (event) => {
    if (!stroke) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("[data-cell]");
    if (!target || !board.contains(target)) return;
    const index = Number(target.dataset.cell);
    if (stroke.painted.has(index)) return;
    stroke.painted.add(index);
    ctx.selected = index;
    ctx.commit((state) => {
      if (state.cells[index] === stroke.value) return false;
      state.cells[index] = stroke.value;
    }, { record: false });
  });
  const endStroke = () => { stroke = null; };
  board.addEventListener("pointerup", endStroke);
  board.addEventListener("pointercancel", endStroke);
}
