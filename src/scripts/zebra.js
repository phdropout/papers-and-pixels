import { dailyNumber } from "./puzzle-common.js";
import { CATEGORIES, LEVELS, cellIndex, clueState, clueText, generatePuzzle, isComplete, valueOf } from "./zebra-core.js";
import { runPuzzle } from "./puzzle-runner.js";
import { createScratchpad } from "./zebra-scratch.js";
import { floatingPanel } from "./floating-panel.js";

// Category colors, from the shared puzzle region palette.
const CAT_COLORS = [4, 2, 6, 5, 0];

const root = document.querySelector('[data-puzzle="zebra"]');
if (root) {
  let selects = []; // One dropdown per category and house.
  const clueList = root.querySelector("[data-clues]");
  let current = null; // The runner's context, once the first puzzle mounts.

  const label = (state, cat, value) => valueOf(state.categories, [cat, value]).label;
  const categoryLabel = (state, cat) => CATEGORIES[state.categories[cat].key].label;

  // Puts a value in a house, or clears the cell with -1. A value lives in one
  // house only, so choosing it here takes it out of any other house.
  function setCell(state, cat, house, value) {
    const n = state.houses;
    const cell = cellIndex(n, cat, house);
    if (state.placed[cell] === value) return false;
    if (value >= 0) {
      for (let other = 0; other < n; other++) {
        if (state.placed[cellIndex(n, cat, other)] === value) state.placed[cellIndex(n, cat, other)] = -1;
      }
    }
    state.placed[cell] = value;
    return true;
  }

  const scratch = createScratchpad(root.querySelector("[data-scratch]"), {
    context: () => current,
    colorFor: (cat) => `var(--puzzle-region-${CAT_COLORS[cat]})`,
    // Places every value in a node into one house.
    placeAll(items, house) {
      current?.commit((state) => {
        let changed = false;
        for (const [cat, value] of items) changed = setCell(state, cat, house, value) || changed;
        return changed;
      });
    },
  });

  floatingPanel(root.querySelector("[data-scratch]"), {
    toggle: root.querySelector("[data-scratch-toggle]"),
    handle: root.querySelector("[data-scratch-handle]"),
    close: root.querySelector("[data-scratch-close]"),
    storageKey: "papers-pixels-zebra-pad-v1",
    onChange: () => scratch.render(),
  });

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
        placed: new Array(size).fill(-1),
        used: new Array(puzzle.clues.length).fill(false),
        scratch: { nodes: [], links: [], next: 1 },
      };
    },
    isValidSave(saved) {
      const { houses: n, categories: c } = LEVELS[saved.level];
      return saved.houses === n && saved.categories?.length === c
        && saved.categories.every((cat) => CATEGORIES[cat.key] && cat.values.length === n)
        && saved.placed?.length === n * c
        && Array.isArray(saved.clues) && saved.used?.length === saved.clues.length && Array.isArray(saved.scratch?.nodes);
    },
    mount(ctx) {
      current = ctx;
      const { houses: n, categories } = ctx.state;
      ctx.board.style.setProperty("--houses", String(n));
      const corner = document.createElement("span");
      corner.className = "zb-corner";
      const parts = [corner];
      for (let house = 0; house < n; house++) {
        const head = document.createElement("span");
        head.className = "zb-house";
        head.textContent = `House ${house + 1}`;
        parts.push(head);
      }
      selects = [];
      categories.forEach((_, cat) => {
        const rowHead = document.createElement("span");
        rowHead.className = "zb-category";
        rowHead.style.setProperty("--cat", `var(--puzzle-region-${CAT_COLORS[cat]})`);
        rowHead.textContent = categoryLabel(ctx.state, cat);
        parts.push(rowHead);
        for (let house = 0; house < n; house++) {
          const select = document.createElement("select");
          select.className = "zb-select";
          select.dataset.cell = String(cellIndex(n, cat, house));
          select.setAttribute("aria-label", `${categoryLabel(ctx.state, cat)} in house ${house + 1}`);
          const blank = document.createElement("option");
          blank.value = "";
          select.append(blank);
          for (let value = 0; value < n; value++) {
            const option = document.createElement("option");
            option.value = String(value);
            option.textContent = label(ctx.state, cat, value);
            select.append(option);
          }
          selects.push(select);
          parts.push(select);
        }
      });
      ctx.board.replaceChildren(...parts);

      clueList.replaceChildren(...ctx.state.clues.map((clue, index) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "zb-clue";
        button.dataset.clue = String(index);
        button.dataset.text = clueText(clue, categories, n);
        const text = document.createElement("span");
        text.textContent = button.dataset.text;
        button.append(text);
        item.append(button);
        return item;
      }));
      scratch.mount();
    },
    render(ctx) {
      const state = ctx.state;
      const { houses: n, categories, placed, solution, used } = state;
      categories.forEach((_, cat) => {
        // Where each value already sits in this row, for the option labels.
        const homes = new Map();
        for (let house = 0; house < n; house++) if (placed[cellIndex(n, cat, house)] >= 0) homes.set(placed[cellIndex(n, cat, house)], house);
        for (let house = 0; house < n; house++) {
          const cell = cellIndex(n, cat, house);
          const select = selects[cell];
          const value = placed[cell];
          select.value = value >= 0 ? String(value) : "";
          select.classList.toggle("is-set", value >= 0);
          select.classList.toggle("is-wrong", ctx.showMistakes && value >= 0 && value !== solution[cat][house]);
          select.disabled = Boolean(state.solved);
          [...select.options].slice(1).forEach((option, index) => {
            const home = homes.get(index);
            const text = home === undefined || home === house ? label(state, cat, index) : `${label(state, cat, index)} · house ${home + 1}`;
            if (option.textContent !== text) option.textContent = text;
          });
        }
      });
      clueList.querySelectorAll("[data-clue]").forEach((button, index) => {
        const status = clueState(state.clues[index], state, placed);
        button.classList.toggle("is-done", status === "done");
        button.classList.toggle("is-broken", status === "broken");
        button.classList.toggle("is-used", Boolean(used[index]) && status !== "done");
        button.setAttribute("aria-pressed", String(Boolean(used[index]) || status === "done"));
        const note = status === "done" ? ", settled by your answers" : status === "broken" ? ", does not fit your answers" : used[index] ? ", ticked off" : "";
        button.setAttribute("aria-label", `${index + 1}. ${button.dataset.text}${note}`);
      });
      scratch.render();
    },
    labelText: (state) => {
      const open = state.clues.filter((clue, index) => !state.used[index] && clueState(clue, state, state.placed) !== "done").length;
      return `${LEVELS[state.level].label}${state.daily ? `, today’s puzzle #${dailyNumber(state.daily)}` : ""}, ${open} of ${state.clues.length} clues still open`;
    },
    snapshot: (state) => ({ placed: [...state.placed] }),
    restore: (state, snapshot) => Object.assign(state, snapshot),
    reset: (state) => Object.assign(state, {
      placed: state.placed.map(() => -1),
      used: state.used.map(() => false),
      scratch: { nodes: [], links: [], next: 1 },
    }),
    isSolved: (state) => isComplete(state, state.placed),
    // The dropdowns handle their own input; see the change listener below.
    onClick() {},
    onKey() {},
    onControl(button, ctx) {
      if (!button.matches("[data-clue]")) return;
      const index = Number(button.dataset.clue);
      if (clueState(ctx.state.clues[index], ctx.state, ctx.state.placed) === "done") return;
      ctx.state.used[index] = !ctx.state.used[index];
      ctx.save();
      ctx.render();
    },
  });

  root.querySelector("[data-board]").addEventListener("change", (event) => {
    const select = event.target.closest("select[data-cell]");
    if (!select || !current) return;
    const n = current.state.houses;
    const cell = Number(select.dataset.cell);
    const value = select.value === "" ? -1 : Number(select.value);
    current.commit((state) => setCell(state, Math.floor(cell / n), cell % n, value));
  });
}
