// Bridges logic (also known as Hashi). Islands sit on an n x n grid; each shows
// how many bridges touch it. Bridges run straight between islands in a row or
// column, at most two between a pair, never crossing, and every island must be
// connected to the others.

export const LEVELS = {
  easy: { label: "Small", size: 7, islands: 10 },
  medium: { label: "Medium", size: 9, islands: 17 },
  hard: { label: "Large", size: 11, islands: 26 },
};

// Every pair of islands that can see each other along a row or column.
// Each edge is { a, b, cells }, where cells are the grid cells the bridge covers.
export function possibleEdges(n, islands) {
  const at = new Map(islands.map((island, index) => [island.cell, index]));
  const edges = [];
  islands.forEach((island, a) => {
    for (const [dRow, dCol] of [[0, 1], [1, 0]]) {
      let row = Math.floor(island.cell / n) + dRow, col = (island.cell % n) + dCol;
      const cells = [];
      while (row < n && col < n) {
        const cell = row * n + col;
        if (at.has(cell)) {
          if (cells.length) edges.push({ a, b: at.get(cell), cells, dir: dRow ? "down" : "across" });
          break;
        }
        cells.push(cell);
        row += dRow; col += dCol;
      }
    }
  });
  return edges;
}

// Pairs of edges whose bridges would cross.
export function crossings(edges) {
  const owners = new Map();
  const pairs = edges.map(() => new Set());
  edges.forEach((edge, index) => edge.cells.forEach((cell) => owners.set(cell, [...(owners.get(cell) || []), index])));
  for (const list of owners.values()) {
    for (const a of list) for (const b of list) if (a !== b) pairs[a].add(b);
  }
  return pairs.map((set) => [...set]);
}

function connected(count, edges, values) {
  const links = Array.from({ length: count }, () => []);
  edges.forEach((edge, index) => { if (values[index]) { links[edge.a].push(edge.b); links[edge.b].push(edge.a); } });
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) for (const next of links[queue.pop()]) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  return seen.size === count;
}

// Counts bridge layouts up to `limit` that meet every rule, within a step budget.
export function solve(n, islands, limit = 2, budget = 300000) {
  const edges = possibleEdges(n, islands);
  const cross = crossings(edges);
  const touching = islands.map(() => []);
  edges.forEach((edge, index) => { touching[edge.a].push(index); touching[edge.b].push(index); });
  const values = new Array(edges.length).fill(-1); // -1 undecided.
  const solutions = [];
  let steps = 0, exhausted = false;

  const feasible = (island) => {
    let placed = 0, room = 0;
    for (const edge of touching[island]) {
      if (values[edge] >= 0) placed += values[edge];
      else if (!cross[edge].some((other) => values[other] > 0)) room += 2;
    }
    return placed <= islands[island].value && placed + room >= islands[island].value;
  };

  const search = (position) => {
    if (++steps > budget) { exhausted = true; return true; }
    if (position === edges.length) {
      if (islands.every((island, index) => touching[index].reduce((sum, edge) => sum + values[edge], 0) === island.value) && connected(islands.length, edges, values)) {
        solutions.push([...values]);
        return solutions.length >= limit;
      }
      return false;
    }
    const edge = edges[position];
    for (const value of [2, 1, 0]) {
      if (value && cross[position].some((other) => values[other] > 0)) continue;
      values[position] = value;
      if (feasible(edge.a) && feasible(edge.b) && search(position + 1)) return true;
    }
    values[position] = -1;
    return false;
  };
  search(0);
  return { edges, solutions, exhausted };
}

// Grows islands outward from one start, each new island joined by a bridge.
function layout(n, target, rng) {
  const islands = [];
  const taken = new Map(); // cell -> "island" or "bridge"
  const start = Math.floor(rng() * n * n);
  islands.push({ cell: start });
  taken.set(start, "island");
  const links = [];
  for (let tries = 0; tries < target * 60 && islands.length < target; tries++) {
    const from = Math.floor(rng() * islands.length);
    const [dRow, dCol] = [[0, 1], [1, 0], [0, -1], [-1, 0]][Math.floor(rng() * 4)];
    const length = 2 + Math.floor(rng() * Math.max(1, Math.floor(n / 2)));
    let row = Math.floor(islands[from].cell / n), col = islands[from].cell % n;
    const path = [];
    let ok = true;
    for (let step = 1; step <= length; step++) {
      row += dRow; col += dCol;
      if (row < 0 || col < 0 || row >= n || col >= n) { ok = false; break; }
      const cell = row * n + col;
      if (taken.has(cell)) { ok = false; break; }
      path.push(cell);
    }
    if (!ok) continue;
    const end = path.pop();
    // Keep islands apart so every island stands on its own.
    const endRow = Math.floor(end / n), endCol = end % n;
    const crowded = [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([r, c]) => {
      const rr = endRow + r, cc = endCol + c;
      return rr >= 0 && cc >= 0 && rr < n && cc < n && taken.get(rr * n + cc) === "island";
    });
    if (crowded) continue;
    path.forEach((cell) => taken.set(cell, "bridge"));
    taken.set(end, "island");
    islands.push({ cell: end });
    links.push({ a: from, b: islands.length - 1, count: rng() < 0.35 ? 2 : 1 });
  }
  if (islands.length < target) return null;
  islands.forEach((island) => { island.value = 0; });
  for (const link of links) { islands[link.a].value += link.count; islands[link.b].value += link.count; }
  return islands;
}

export function generatePuzzle(levelKey, rng) {
  const { size: n, islands: target } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 400; attempt++) {
    const placed = layout(n, target, rng);
    if (!placed) continue;
    const islands = placed.sort((a, b) => a.cell - b.cell);
    const { edges, solutions, exhausted } = solve(n, islands, 2);
    if (!exhausted && solutions.length === 1) {
      return { size: n, islands, edges: edges.map(({ a, b }) => ({ a, b })), solution: solutions[0] };
    }
  }
  throw new Error("Could not build a Bridges puzzle.");
}

// Islands with more bridges than their number.
export function overfull(islands, edges, counts) {
  const totals = islands.map(() => 0);
  edges.forEach((edge, index) => { totals[edge.a] += counts[index]; totals[edge.b] += counts[index]; });
  return { totals, over: new Set(islands.flatMap((island, index) => (totals[index] > island.value ? [index] : []))) };
}

export function isSolved(islands, edges, counts) {
  const { totals } = overfull(islands, edges, counts);
  return islands.every((island, index) => totals[index] === island.value) && connected(islands.length, edges, counts);
}
