import { dailyNumber } from "./puzzle-common.js";
import { LEVELS, generatePuzzle, neighbours, reveal } from "./mines-core.js";
import { arrowMove, focusCell, runPuzzle } from "./puzzle-runner.js";
import { flagIcon, mineIcon } from "./puzzle-icons.js";

const root = document.querySelector('[data-puzzle="mines"]');
if (root) {
  let cells = [];
  let mode = "reveal"; // What a tap does: reveal or flag.
  const modeButtons = [...root.querySelectorAll("[data-mode]")];
  let longPress = 0;

  const safeLeft = (state) => state.mines.reduce((sum, mine, index) => sum + (!mine && !state.revealed[index] ? 1 : 0), 0);

  const open = (ctx, index) => ctx.commit((state) => {
    if (state.lost || state.flagged[index]) return false;
    const { width, height, mines, numbers } = state;
    if (state.revealed[index]) {
      // A satisfied number opens its unflagged neighbours.
      const around = neighbours(index, width, height);
      const flags = around.filter((other) => state.flagged[other]).length;
      const closed = around.filter((other) => !state.revealed[other] && !state.flagged[other]);
      if (!numbers[index] || flags !== numbers[index] || !closed.length) return false;
      for (const other of closed) {
        if (mines[other]) { state.lost = true; state.exploded = other; }
        else state.revealed = reveal(state.revealed, mines, numbers, width, height, other);
      }
      return;
    }
    if (mines[index]) { state.lost = true; state.exploded = index; return; }
    state.revealed = reveal(state.revealed, mines, numbers, width, height, index);
  });

  const flag = (ctx, index) => ctx.commit((state) => {
    if (state.lost || state.revealed[index]) return false;
    state.flagged[index] = state.flagged[index] ? 0 : 1;
  });

  runPuzzle(root, {
    id: "mines",
    storageKey: "papers-pixels-mines-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    lostText: "That was a mine. Undo to take the move back, or start over.",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      const size = puzzle.width * puzzle.height;
      const revealed = reveal(new Array(size).fill(0), puzzle.mines, puzzle.numbers, puzzle.width, puzzle.height, puzzle.start);
      return { ...puzzle, opening: revealed, revealed: [...revealed], flagged: new Array(size).fill(0), lost: false, exploded: -1 };
    },
    isValidSave(saved) {
      const { width, height } = LEVELS[saved.level];
      const size = width * height;
      return saved.width === width && saved.height === height && [saved.mines, saved.numbers, saved.revealed, saved.flagged, saved.opening].every((list) => list?.length === size);
    },
    mount(ctx) {
      const { width, height, start } = ctx.state;
      ctx.board.style.setProperty("--cols", String(width));
      ctx.board.style.setProperty("--rows", String(height));
      cells = Array.from({ length: width * height }, (_, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "mn-cell";
        button.dataset.cell = String(index);
        return button;
      });
      ctx.selected = start;
      ctx.board.replaceChildren(...cells);
    },
    render(ctx) {
      const { width, mines, numbers, revealed, flagged, lost, exploded } = ctx.state;
      cells.forEach((cell, index) => {
        const isOpen = Boolean(revealed[index]);
        const showMine = lost && mines[index];
        const key = `${isOpen}-${flagged[index]}-${showMine}-${index === exploded}`;
        cell.classList.toggle("is-open", isOpen);
        cell.classList.toggle("is-flagged", Boolean(flagged[index]));
        cell.classList.toggle("is-mine", Boolean(showMine));
        cell.classList.toggle("is-exploded", index === exploded);
        cell.classList.toggle("is-wrong-flag", lost && flagged[index] && !mines[index]);
        cell.classList.toggle("is-selected", index === ctx.selected);
        cell.tabIndex = index === ctx.selected ? 0 : -1;
        if (cell.dataset.key !== key) {
          cell.dataset.key = key;
          cell.dataset.count = isOpen ? String(numbers[index]) : "";
          if (showMine) cell.replaceChildren(mineIcon());
          else if (flagged[index]) cell.replaceChildren(flagIcon());
          else cell.textContent = isOpen && numbers[index] ? String(numbers[index]) : "";
        }
        const row = Math.floor(index / width) + 1, col = (index % width) + 1;
        const what = showMine ? "mine" : flagged[index] ? "flagged" : isOpen ? (numbers[index] ? `${numbers[index]} mines nearby` : "clear") : "hidden";
        cell.setAttribute("aria-label", `Row ${row}, column ${col}, ${what}`);
      });
    },
    labelText: (state) => {
      const flags = state.flagged.reduce((sum, value) => sum + value, 0);
      const total = state.mines.reduce((sum, value) => sum + value, 0);
      return `${LEVELS[state.level].label}${state.daily ? `, today’s board #${dailyNumber(state.daily)}` : ""}, ${Math.max(0, total - flags)} mines left to flag`;
    },
    solvedText: (state, time) => [`${LEVELS[state.level].label} board cleared`, state.daily && `Today’s board #${dailyNumber(state.daily)}`, time && `Time ${time}`].filter(Boolean).join(" · "),
    snapshot: (state) => ({ revealed: [...state.revealed], flagged: [...state.flagged], lost: state.lost, exploded: state.exploded }),
    restore: (state, snapshot) => Object.assign(state, snapshot),
    reset: (state) => Object.assign(state, { revealed: [...state.opening], flagged: state.flagged.map(() => 0), lost: false, exploded: -1 }),
    isSolved: (state) => !state.lost && safeLeft(state) === 0,
    isLost: (state) => state.lost,
    onClick(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      if (Date.now() - longPress < 500) return; // A long press already flagged it.
      const index = Number(cell.dataset.cell);
      focusCell(cells, index, ctx);
      if (mode === "flag") flag(ctx, index);
      else open(ctx, index);
    },
    onContextMenu(event, ctx) {
      const cell = event.target.closest("[data-cell]");
      if (!cell) return;
      event.preventDefault();
      const index = Number(cell.dataset.cell);
      focusCell(cells, index, ctx);
      flag(ctx, index);
    },
    onKey(event, ctx) {
      const { width, height } = ctx.state;
      const next = arrowMove(event.key, ctx.selected, width, height);
      if (next !== null) {
        event.preventDefault();
        focusCell(cells, next, ctx);
        return ctx.render();
      }
      const key = event.key.toLowerCase();
      if (key === "f") { event.preventDefault(); flag(ctx, ctx.selected); }
      else if (key === " " || key === "enter") { event.preventDefault(); open(ctx, ctx.selected); }
    },
    onControl(button) {
      if (!button.matches("[data-mode]")) return;
      mode = button.dataset.mode;
      modeButtons.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    },
  });

  // On touch screens, holding a cell for half a second flags it.
  const board = root.querySelector("[data-board]");
  let timer = 0;
  board.addEventListener("touchstart", (event) => {
    const cell = event.target.closest("[data-cell]");
    if (!cell) return;
    timer = setTimeout(() => {
      longPress = Date.now();
      cell.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    }, 500);
  }, { passive: true });
  for (const type of ["touchend", "touchmove", "touchcancel"]) board.addEventListener(type, () => clearTimeout(timer), { passive: true });
}
