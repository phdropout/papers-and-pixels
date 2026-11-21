// Light Up logic (also known as Akari). Place bulbs in white cells so every
// white cell is lit. A bulb lights its row and column until a black cell.
// Bulbs may not light each other, and a numbered black cell touches exactly
// that many bulbs (up, down, left, right). Grids are row by row.
import { shuffle } from "./puzzle-common.js";

export const LEVELS = {
  easy: { label: "7 × 7", size: 7, keepNumbers: 0.55 },
  medium: { label: "10 × 10", size: 10, keepNumbers: 0.3 },
  hard: { label: "12 × 12", size: 12, keepNumbers: 0 },
};

const around = (index, n) => {
  const row = Math.floor(index / n), col = index % n, out = [];
  if (row > 0) out.push(index - n);
  if (row < n - 1) out.push(index + n);
  if (col > 0) out.push(index - 1);
  if (col < n - 1) out.push(index + 1);
  return out;
};

// For each white cell, the white cells a bulb there would light (itself included).
export function sightLines(black, n) {
  return black.map((isBlack, index) => {
    if (isBlack) return [];
    const seen = [index];
    for (const [dRow, dCol] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      let row = Math.floor(index / n) + dRow, col = (index % n) + dCol;
      while (row >= 0 && col >= 0 && row < n && col < n && !black[row * n + col]) {
        seen.push(row * n + col);
        row += dRow; col += dCol;
      }
    }
    return seen;
  });
}

// Counts solutions up to `limit` within a step budget.
export function solve(n, black, numbers, limit = 2, budget = 200000) {
  const sight = sightLines(black, n);
  const lights = new Uint8Array(n * n), forbid = new Uint8Array(n * n), litBy = new Uint16Array(n * n);
  const numbered = numbers.flatMap((value, index) => (value >= 0 ? [index] : []));
  const whites = black.flatMap((isBlack, index) => (isBlack ? [] : [index]));
  let count = 0, steps = 0, exhausted = false;
  const canLight = (cell) => !lights[cell] && !forbid[cell] && !litBy[cell];
  const place = (cell, delta) => { lights[cell] = delta > 0 ? 1 : 0; for (const seen of sight[cell]) litBy[seen] += delta; };
  const numbersFit = (exact) => numbered.every((cell) => {
    let on = 0, open = 0;
    for (const next of around(cell, n)) {
      if (black[next]) continue;
      if (lights[next]) on++;
      else if (canLight(next)) open++;
    }
    return exact ? on === numbers[cell] : on <= numbers[cell] && on + open >= numbers[cell];
  });
  const search = () => {
    if (++steps > budget) { exhausted = true; return true; }
    if (!numbersFit(false)) return false;
    let target = -1, options = null;
    for (const cell of whites) {
      if (litBy[cell]) continue;
      const choices = sight[cell].filter(canLight);
      if (!choices.length) return false;
      if (!options || choices.length < options.length) { target = cell; options = choices; if (choices.length === 1) break; }
    }
    if (target < 0) {
      if (!numbersFit(true)) return false;
      count++;
      return count >= limit;
    }
    // Each branch rules out the earlier choices, so no solution is counted twice.
    const tried = [];
    for (const cell of options) {
      place(cell, 1);
      const done = search();
      place(cell, -1);
      if (done) { tried.forEach((other) => { forbid[other] = 0; }); return true; }
      forbid[cell] = 1;
      tried.push(cell);
    }
    tried.forEach((other) => { forbid[other] = 0; });
    return false;
  };
  search();
  return { count: exhausted ? limit : count, exhausted };
}

export function generatePuzzle(levelKey, rng) {
  const { size: n, keepNumbers } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 300; attempt++) {
    // Symmetric black cells.
    const black = new Array(n * n).fill(false);
    for (let index = 0; index < n * n; index++) {
      if (black[index] || rng() >= 0.13) continue;
      black[index] = true;
      black[n * n - 1 - index] = true;
    }
    // Bulbs until every white cell is lit.
    const sight = sightLines(black, n);
    const lit = new Uint8Array(n * n), bulbs = new Uint8Array(n * n);
    for (const cell of shuffle([...Array(n * n).keys()], rng)) {
      if (black[cell] || lit[cell]) continue;
      bulbs[cell] = 1;
      for (const seen of sight[cell]) lit[seen] = 1;
    }
    const numbers = black.map((isBlack, index) => (isBlack ? around(index, n).filter((next) => bulbs[next]).length : -1));
    if (solve(n, black, numbers).count !== 1) continue;
    // Remove numbers while the answer stays unique.
    const removable = shuffle(numbers.flatMap((value, index) => (value >= 0 ? [index] : [])), rng);
    const keep = Math.round(removable.length * keepNumbers);
    for (const cell of removable.slice(keep)) {
      const saved = numbers[cell];
      numbers[cell] = -1;
      if (solve(n, black, numbers).count !== 1) numbers[cell] = saved;
    }
    return { size: n, black, numbers, solution: Array.from(bulbs) };
  }
  throw new Error("Could not build a Light Up puzzle.");
}

// The current board: which white cells are lit, bulbs that see each other,
// and numbered cells with too many or exactly enough bulbs.
export function review(n, black, numbers, marks) {
  const sight = sightLines(black, n);
  const lit = new Uint8Array(n * n);
  const clashing = new Set();
  marks.forEach((mark, cell) => {
    if (mark !== 1) return;
    for (const seen of sight[cell]) {
      lit[seen] = 1;
      if (seen !== cell && marks[seen] === 1) { clashing.add(cell); clashing.add(seen); }
    }
  });
  const over = new Set(), met = new Set();
  numbers.forEach((value, cell) => {
    if (value < 0) return;
    const on = around(cell, n).filter((next) => marks[next] === 1).length;
    if (on > value) over.add(cell);
    else if (on === value) met.add(cell);
  });
  return { lit, clashing, over, met };
}

export function isSolved(n, black, numbers, marks) {
  const { lit, clashing } = review(n, black, numbers, marks);
  const exact = numbers.every((value, cell) => value < 0 || around(cell, n).filter((next) => marks[next] === 1).length === value);
  return exact && !clashing.size && black.every((isBlack, cell) => isBlack || lit[cell]);
}
