import { LEVELS, generatePuzzle, isSolved, overfull } from "./bridges-core.js";
import { runPuzzle } from "./puzzle-runner.js";

const root = document.querySelector('[data-puzzle="bridges"]');
if (root) {
  const SVG_NS = "http://www.w3.org/2000/svg";
  let buttons = [];
  let layer = null;
  let anchor = null; // The island picked first when building a bridge with the mouse.

  const posOf = (state, island) => ({ row: Math.floor(state.islands[island].cell / state.size), col: state.islands[island].cell % state.size });

  // The edge from an island in a direction, if any.
  const edgeToward = (state, island, dRow, dCol) => {
    const from = posOf(state, island);
    return state.edges.findIndex((edge) => {
      if (edge.a !== island && edge.b !== island) return false;
      const other = posOf(state, edge.a === island ? edge.b : edge.a);
      return Math.sign(other.row - from.row) === dRow && Math.sign(other.col - from.col) === dCol;
    });
  };

  // Edges whose bridges would cross this one.
  const blocks = (state, edgeIndex) => {
    const edge = state.edges[edgeIndex];
    const a = posOf(state, edge.a), b = posOf(state, edge.b);
    return state.edges.some((other, index) => {
      if (!state.counts[index] || index === edgeIndex) return false;
      const c = posOf(state, other.a), d = posOf(state, other.b);
      const horizontal = a.row === b.row, otherHorizontal = c.row === d.row;
      if (horizontal === otherHorizontal) return false;
      const [h1, h2, v1, v2] = horizontal ? [a, b, c, d] : [c, d, a, b];
      const row = h1.row, col = v1.col;
      return row > Math.min(v1.row, v2.row) && row < Math.max(v1.row, v2.row) && col > Math.min(h1.col, h2.col) && col < Math.max(h1.col, h2.col);
    });
  };

  const cycleBridge = (ctx, edgeIndex) => {
    if (edgeIndex < 0) return;
    const state = ctx.state;
    if (!state.counts[edgeIndex] && blocks(state, edgeIndex)) {
      ctx.announce("That bridge would cross another one.");
      return;
    }
    ctx.commit((s) => { s.counts[edgeIndex] = (s.counts[edgeIndex] + 1) % 3; });
  };

  // A ring around each island with one segment per bridge it needs. Segments
  // fill as bridges connect, so the ring shows how many are still to go.
  const GAP = 6; // Gap between segments, out of a ring length of 100.
  const dashes = (segments, filled) => {
    if (segments <= 1) return filled ? "100 0" : "0 100";
    const piece = 100 / segments;
    const parts = [];
    for (let i = 0; i < filled; i++) parts.push((piece - GAP).toFixed(2), String(GAP));
    parts.push("0", "100");
    return parts.join(" ");
  };
  const ring = () => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "br-ring");
    svg.setAttribute("viewBox", "0 0 40 40");
    svg.setAttribute("aria-hidden", "true");
    for (const name of ["br-ring-track", "br-ring-fill"]) {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("class", name);
      circle.setAttribute("cx", "20");
      circle.setAttribute("cy", "20");
      circle.setAttribute("r", "18");
      circle.setAttribute("pathLength", "100");
      circle.setAttribute("stroke-dashoffset", String(-GAP / 2));
      svg.append(circle);
    }
    return svg;
  };

  const focusIsland = (ctx, island) => {
    ctx.selected = island;
    buttons.forEach((button, index) => { button.tabIndex = index === island ? 0 : -1; });
    buttons[island]?.focus();
  };

  runPuzzle(root, {
    id: "bridges",
    storageKey: "papers-pixels-bridges-v1",
    levels: LEVELS,
    defaultLevel: "medium",
    create(level, rng) {
      const puzzle = generatePuzzle(level, rng);
      return { ...puzzle, counts: new Array(puzzle.edges.length).fill(0) };
    },
    isValidSave(saved) {
      return saved.size === LEVELS[saved.level].size && Array.isArray(saved.islands) && Array.isArray(saved.edges) && saved.counts?.length === saved.edges.length && saved.solution?.length === saved.edges.length;
    },
    mount(ctx) {
      const { size: n, islands } = ctx.state;
      anchor = null;
      ctx.board.style.setProperty("--size", String(n));
      layer = document.createElementNS(SVG_NS, "svg");
      layer.setAttribute("class", "br-layer");
      layer.setAttribute("viewBox", `0 0 ${n} ${n}`);
      layer.setAttribute("aria-hidden", "true");
      buttons = islands.map((island, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "br-island";
        button.dataset.island = String(index);
        button.style.gridRow = String(Math.floor(island.cell / n) + 1);
        button.style.gridColumn = String((island.cell % n) + 1);
        const number = document.createElement("span");
        number.className = "br-number";
        number.textContent = String(island.value);
        button.append(ring(), number);
        const track = button.querySelector(".br-ring-track");
        const segments = island.value;
        const piece = 100 / segments;
        track.setAttribute("stroke-dasharray", segments <= 1 ? "100 0" : `${(piece - GAP).toFixed(2)} ${GAP}`);
        return button;
      });
      ctx.board.replaceChildren(layer, ...buttons);
    },
    render(ctx) {
      const state = ctx.state;
      const { islands, edges, counts, solution } = state;
      const { totals, over } = overfull(islands, edges, counts);
      const lines = [];
      edges.forEach((edge, index) => {
        if (!counts[index]) return;
        const a = posOf(state, edge.a), b = posOf(state, edge.b);
        const wrong = ctx.showMistakes && counts[index] !== solution[index];
        const offsets = counts[index] === 2 ? [-0.11, 0.11] : [0];
        for (const offset of offsets) {
          const line = document.createElementNS(SVG_NS, "line");
          const horizontal = a.row === b.row;
          line.setAttribute("x1", String(a.col + 0.5 + (horizontal ? 0 : offset)));
          line.setAttribute("y1", String(a.row + 0.5 + (horizontal ? offset : 0)));
          line.setAttribute("x2", String(b.col + 0.5 + (horizontal ? 0 : offset)));
          line.setAttribute("y2", String(b.row + 0.5 + (horizontal ? offset : 0)));
          if (wrong) line.setAttribute("class", "is-wrong");
          lines.push(line);
        }
      });
      layer.replaceChildren(...lines);
      buttons.forEach((button, index) => {
        const need = islands[index].value;
        const done = totals[index] === need;
        button.querySelector(".br-ring-fill").setAttribute("stroke-dasharray", dashes(need, over.has(index) ? need : Math.min(totals[index], need)));
        button.classList.toggle("is-done", done);
        button.classList.toggle("is-wrong", over.has(index));
        button.classList.toggle("is-anchor", anchor === index);
        button.classList.toggle("is-selected", ctx.selected === index);
        button.tabIndex = index === ctx.selected ? 0 : -1;
        const { row, col } = posOf(state, index);
        button.setAttribute("aria-label", `Island at row ${row + 1}, column ${col + 1}, needs ${need}, has ${totals[index]}${over.has(index) ? ", too many" : done ? ", complete" : `, ${need - totals[index]} to go`}${anchor === index ? ", selected" : ""}`);
      });
    },
    snapshot: (state) => [...state.counts],
    restore: (state, counts) => { state.counts = counts; },
    reset: (state) => { state.counts.fill(0); anchor = null; },
    isSolved: (state) => isSolved(state.islands, state.edges, state.counts),
    onClick(event, ctx) {
      const button = event.target.closest("[data-island]");
      if (!button) return;
      const island = Number(button.dataset.island);
      ctx.selected = island;
      if (anchor === null || anchor === island) {
        anchor = anchor === island ? null : island;
        if (anchor !== null) ctx.announce("Now select an island in the same row or column.");
        return ctx.render();
      }
      const edgeIndex = ctx.state.edges.findIndex((edge) => (edge.a === anchor && edge.b === island) || (edge.b === anchor && edge.a === island));
      anchor = null;
      if (edgeIndex < 0) {
        ctx.announce("Those islands are not in a clear line.");
        return ctx.render();
      }
      cycleBridge(ctx, edgeIndex);
      ctx.render();
    },
    onKey(event, ctx) {
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (event.key in moves) {
        event.preventDefault();
        const [dRow, dCol] = moves[event.key];
        const state = ctx.state;
        const edgeIndex = edgeToward(state, ctx.selected, dRow, dCol);
        if (event.shiftKey) return cycleBridge(ctx, edgeIndex);
        // Move to the nearest island in that direction, even across a gap.
        const from = posOf(state, ctx.selected);
        let best = -1, bestDistance = Infinity;
        state.islands.forEach((_, index) => {
          const to = posOf(state, index);
          const ahead = dRow ? Math.sign(to.row - from.row) === dRow : Math.sign(to.col - from.col) === dCol;
          if (!ahead || index === ctx.selected) return;
          const distance = Math.abs(to.row - from.row) * (dRow ? 1 : 3) + Math.abs(to.col - from.col) * (dCol ? 1 : 3);
          if (distance < bestDistance) { best = index; bestDistance = distance; }
        });
        if (best >= 0) { focusIsland(ctx, best); ctx.render(); }
      } else if (event.key === "Escape" && anchor !== null) {
        anchor = null;
        ctx.render();
      }
    },
  });
}
