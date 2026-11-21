import { CATEGORIES, LEVELS, cellIndex, clueText, generatePuzzle, isSolved, mistakes, openValues, valueOf } from "./zebra-core.js";
import { runPuzzle } from "./puzzle-runner.js";
import { createScratchpad } from "./zebra-scratch.js";

// Category colors, from the shared puzzle region palette.
const CAT_COLORS = [4, 2, 6, 5, 0];

const root = document.querySelector('[data-puzzle="zebra"]');
if (root) {
  let candidates = []; // candidates[(cat * n + house) * n + value] -> button
  let cells = [];
  let mode = "out"; // What a tap does: rule a value out, or place it.
  let longPress = 0;
  const modeButtons = [...root.querySelectorAll("[data-mode]")];
  const clueList = root.querySelector("[data-clues]");
  let current = null; // The runner's context, once the first puzzle mounts.
  const scratch = createScratchpad(root.querySelector("[data-scratch]"), {
    context: () => current,
    colorFor: (cat) => `var(--puzzle-region-${CAT_COLORS[cat]})`,
    // Places every value in a node into one house.
    placeAll(items, house) {
      current?.commit((state) => {
        let changed = false;
        for (const [cat, value] of items) {
          const cell = cellIndex(state.houses, cat, house);
          if (state.placed[cell] !== value) { state.placed[cell] = value; changed = true; }
        }
        return changed;
      });
    },
  });

  const label = (state, cat, value) => valueOf(state.categories, [cat, value]).label;
  const categoryLabel = (state, cat) => CATEGORIES[state.categories[cat].key].label;

  // Place a value, or take it back if it is already placed there.
  const place = (ctx, cat, house, value) => ctx.commit((state) => {
    const cell = cellIndex(state.houses, cat, house);
    state.placed[cell] = state.placed[cell] === value ? -1 : value;
  });

  // Cross a value out, or bring it back.
  const ruleOut = (ctx, cat, house, value) => ctx.commit((state) => {
    const cell = cellIndex(state.houses, cat, house);
    if (state.placed[cell] === value) { state.placed[cell] = -1; return; }
    if (state.placed[cell] >= 0) return false;
    state.ruledOut[cell] ^= 1 << value;
  });

  const act = (ctx, index, how = mode) => {
    const n = ctx.state.houses;
    const value = index % n, cell = Math.floor(index / n);
    const cat = Math.floor(cell / n), house = cell % n;
    ctx.selected = index;
    if (how === "place") place(ctx, cat, house, value);
    else ruleOut(ctx, cat, house, value);
  };

  const focusCandidate = (ctx, index) => {
    ctx.selected = index;
    candidates.forEach((button, i) => { button.tabIndex = i === index ? 0 : -1; });
    candidates[index]?.focus();
  };

  runPuzzle(root, {
    id: "zebra",
    storageKey: "papers-pixels-zebra-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      const size = puzzle.houses * puzzle.categories.length;
      return {
        ...puzzle,
        ruledOut: new Array(size).fill(0),
        placed: new Array(size).fill(-1),
        used: new Array(puzzle.clues.length).fill(false),
        scratch: { nodes: [], links: [], next: 1 },
      };
    },
    isValidSave(saved) {
      const { houses: n, categories: c } = LEVELS[saved.level];
      return saved.houses === n && saved.categories?.length === c
        && saved.categories.every((cat) => CATEGORIES[cat.key] && cat.values.length === n)
        && [saved.ruledOut, saved.placed].every((list) => list?.length === n * c)
        && Array.isArray(saved.clues) && saved.used?.length === saved.clues.length && Array.isArray(saved.scratch?.nodes);
    },
    mount(ctx) {
      current = ctx;
      const { houses: n, categories } = ctx.state;
      ctx.board.style.setProperty("--houses", String(n));
      const parts = [document.createElement("span")];
      parts[0].className = "zb-corner";
      for (let house = 0; house < n; house++) {
        const head = document.createElement("span");
        head.className = "zb-house";
        head.textContent = `House ${house + 1}`;
        parts.push(head);
      }
      candidates = [];
      cells = [];
      categories.forEach((_, cat) => {
        const rowHead = document.createElement("span");
        rowHead.className = "zb-category";
        rowHead.style.setProperty("--cat", `var(--puzzle-region-${CAT_COLORS[cat]})`);
        rowHead.textContent = categoryLabel(ctx.state, cat);
        parts.push(rowHead);
        for (let house = 0; house < n; house++) {
          const cell = document.createElement("div");
          cell.className = "zb-cell";
          cell.setAttribute("role", "group");
          cell.setAttribute("aria-label", `${categoryLabel(ctx.state, cat)}, house ${house + 1}`);
          for (let value = 0; value < n; value++) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "zb-cand";
            button.dataset.cand = String(candidates.length);
            button.textContent = label(ctx.state, cat, value);
            button.tabIndex = -1;
            candidates.push(button);
            cell.append(button);
          }
          cells.push(cell);
          parts.push(cell);
        }
      });
      ctx.board.replaceChildren(...parts);
      ctx.selected = 0;
      candidates[0].tabIndex = 0;

      clueList.replaceChildren(...ctx.state.clues.map((clue, index) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "zb-clue";
        button.dataset.clue = String(index);
        button.textContent = clueText(clue, categories, n);
        item.append(button);
        return item;
      }));
      scratch.mount();
    },
    render(ctx) {
      const { houses: n, categories, ruledOut, placed, used } = ctx.state;
      const wrong = ctx.showMistakes ? mistakes(ctx.state, ruledOut, placed) : new Set();
      categories.forEach((_, cat) => {
        for (let house = 0; house < n; house++) {
          const cell = cellIndex(n, cat, house);
          const open = openValues(n, cat, house, ruledOut, placed);
          const settled = open.length === 1 ? open[0] : -1;
          // Once solved, cells settled by elimination show as placed too.
          const shown = placed[cell] >= 0 ? placed[cell] : ctx.state.solved ? settled : -1;
          cells[cell].classList.toggle("is-placed", shown >= 0);
          cells[cell].classList.toggle("is-settled", settled >= 0 && shown < 0);
          cells[cell].classList.toggle("is-wrong", wrong.has(cell));
          for (let value = 0; value < n; value++) {
            const index = cell * n + value;
            const button = candidates[index];
            const isOpen = open.includes(value);
            button.classList.toggle("is-out", !isOpen);
            button.classList.toggle("is-placed", shown === value);
            button.classList.toggle("is-only", settled === value);
            button.classList.toggle("is-selected", index === ctx.selected);
            const name = label(ctx.state, cat, value);
            const status = placed[cell] === value ? "placed" : settled === value ? "the only one left" : isOpen ? "possible" : "ruled out";
            button.setAttribute("aria-label", `${name}, house ${house + 1}, ${status}`);
          }
        }
      });
      clueList.querySelectorAll("[data-clue]").forEach((button, index) => {
        button.classList.toggle("is-used", Boolean(used[index]));
        button.setAttribute("aria-pressed", String(Boolean(used[index])));
      });
      scratch.render();
    },
    labelText: (state) => {
      const left = state.used.filter((done) => !done).length;
      return `${LEVELS[state.level].label}${state.daily ? ", today’s puzzle" : ""}, ${state.clues.length} clues${left < state.clues.length ? `, ${left} not yet used` : ""}`;
    },
    snapshot: (state) => ({ ruledOut: [...state.ruledOut], placed: [...state.placed] }),
    restore: (state, snapshot) => Object.assign(state, snapshot),
    reset: (state) => Object.assign(state, {
      ruledOut: state.ruledOut.map(() => 0),
      placed: state.placed.map(() => -1),
      used: state.used.map(() => false),
      scratch: { nodes: [], links: [], next: 1 },
    }),
    isSolved: (state) => isSolved(state, state.ruledOut, state.placed),
    onClick(event, ctx) {
      const button = event.target.closest("[data-cand]");
      if (!button) return;
      if (Date.now() - longPress < 500) return; // A long press already placed it.
      focusCandidate(ctx, Number(button.dataset.cand));
      act(ctx, Number(button.dataset.cand));
    },
    onContextMenu(event, ctx) {
      const button = event.target.closest("[data-cand]");
      if (!button) return;
      event.preventDefault();
      focusCandidate(ctx, Number(button.dataset.cand));
      act(ctx, Number(button.dataset.cand), "place");
    },
    onKey(event, ctx) {
      const n = ctx.state.houses, c = ctx.state.categories.length;
      const index = ctx.selected;
      const value = index % n, cell = Math.floor(index / n);
      const cat = Math.floor(cell / n), house = cell % n;
      const to = (nc, nh, nv) => focusCandidate(ctx, (nc * n + nh) * n + nv);
      const key = event.key;
      if (key === "ArrowLeft" || key === "ArrowRight") {
        event.preventDefault();
        to(cat, (house + (key === "ArrowRight" ? 1 : n - 1)) % n, value);
        return ctx.render();
      }
      if (key === "ArrowUp" || key === "ArrowDown") {
        event.preventDefault();
        const step = key === "ArrowDown" ? 1 : -1;
        const flat = (cat * n + value + step + c * n) % (c * n);
        to(Math.floor(flat / n), house, flat % n);
        return ctx.render();
      }
      const lower = key.toLowerCase();
      if (lower === "p" || key === "Enter") { event.preventDefault(); act(ctx, index, "place"); }
      else if (lower === "x" || key === " " || key === "Delete" || key === "Backspace") { event.preventDefault(); act(ctx, index, "out"); }
    },
    onControl(button, ctx) {
      if (button.matches("[data-mode]")) {
        mode = button.dataset.mode;
        modeButtons.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      } else if (button.matches("[data-clue]")) {
        const index = Number(button.dataset.clue);
        ctx.state.used[index] = !ctx.state.used[index];
        ctx.save();
        ctx.render();
      }
    },
  });

  // On touch screens, holding a value for half a second places it.
  const board = root.querySelector("[data-board]");
  let timer = 0;
  board.addEventListener("touchstart", (event) => {
    const button = event.target.closest("[data-cand]");
    if (!button) return;
    timer = setTimeout(() => {
      longPress = Date.now();
      button.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    }, 500);
  }, { passive: true });
  for (const type of ["touchend", "touchmove", "touchcancel"]) board.addEventListener(type, () => clearTimeout(timer), { passive: true });
}
