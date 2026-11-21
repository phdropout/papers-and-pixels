// Calcudoku logic. An n x n grid where every row and column holds 1 to n once,
// and each cage of cells combines to its target with its operation.
// A grid is an array of n * n values, row by row; 0 is empty.
import { shuffle } from "./puzzle-common.js";

export const LEVELS = {
  easy: { label: "4 × 4", size: 4 },
  medium: { label: "6 × 6", size: 6 },
  hard: { label: "7 × 7", size: 7 },
};

export const OPS = { "+": "+", "-": "−", "*": "×", "/": "÷", "=": "" };

// A random Latin square: a shifted pattern with rows, columns, and symbols shuffled.
export function latinSquare(n, rng) {
  const rows = shuffle([...Array(n).keys()], rng), cols = shuffle([...Array(n).keys()], rng);
  const symbols = shuffle(Array.from({ length: n }, (_, index) => index + 1), rng);
  return Array.from({ length: n * n }, (_, index) => symbols[(rows[Math.floor(index / n)] + cols[index % n]) % n]);
}

const neighbours = (index, n) => {
  const row = Math.floor(index / n), col = index % n, out = [];
  if (row > 0) out.push(index - n);
  if (row < n - 1) out.push(index + n);
  if (col > 0) out.push(index - 1);
  if (col < n - 1) out.push(index + 1);
  return out;
};

// Random cages of one to four cells, each with an operation and target.
export function makeCages(grid, n, rng) {
  const owner = new Array(n * n).fill(-1);
  const cages = [];
  for (const start of shuffle([...owner.keys()], rng)) {
    if (owner[start] !== -1) continue;
    const roll = rng();
    const want = roll < 0.06 ? 1 : roll < 0.5 ? 2 : roll < 0.85 ? 3 : 4;
    const cells = [start];
    owner[start] = cages.length;
    while (cells.length < want) {
      const edge = cells.flatMap((cell) => neighbours(cell, n)).filter((cell) => owner[cell] === -1);
      if (!edge.length) break;
      const next = edge[Math.floor(rng() * edge.length)];
      owner[next] = cages.length;
      cells.push(next);
    }
    const values = cells.map((cell) => grid[cell]);
    let op, target;
    if (cells.length === 1) {
      op = "="; target = values[0];
    } else if (cells.length === 2) {
      const [high, low] = values[0] > values[1] ? values : [values[1], values[0]];
      const pick = rng();
      if (high % low === 0 && pick < 0.45) { op = "/"; target = high / low; }
      else if (pick < 0.75) { op = "-"; target = high - low; }
      else if (pick < 0.88) { op = "+"; target = high + low; }
      else { op = "*"; target = high * low; }
    } else {
      const product = values.reduce((total, value) => total * value, 1);
      if (rng() < 0.4 && product <= 300) { op = "*"; target = product; }
      else { op = "+"; target = values.reduce((total, value) => total + value, 0); }
    }
    cages.push({ cells: cells.sort((a, b) => a - b), op, target });
  }
  return cages;
}

// Whether the values placed so far could still meet a cage's target.
export function cageAllows(cage, values, n) {
  const placed = cage.cells.map((cell) => values[cell]).filter(Boolean);
  const empty = cage.cells.length - placed.length;
  const { op, target } = cage;
  if (op === "=") return !placed.length || placed[0] === target;
  if (op === "+") {
    const sum = placed.reduce((total, value) => total + value, 0);
    return empty ? sum + empty <= target && sum + empty * n >= target : sum === target;
  }
  if (op === "*") {
    const product = placed.reduce((total, value) => total * value, 1);
    return empty ? target % product === 0 : product === target;
  }
  if (empty) return true;
  const [a, b] = placed;
  return op === "-" ? Math.abs(a - b) === target : Math.max(a, b) / Math.min(a, b) === target;
}

// Counts solutions up to `limit`, giving up (as if more than one) past `budget` steps.
export function countSolutions(n, cages, limit = 2, budget = 400000) {
  const values = new Array(n * n).fill(0);
  const cageOf = new Array(n * n);
  cages.forEach((cage, index) => cage.cells.forEach((cell) => { cageOf[cell] = index; }));
  const rows = new Array(n).fill(0), cols = new Array(n).fill(0);
  let count = 0, steps = 0;
  const search = () => {
    if (++steps > budget) { count = limit; return true; }
    let best = -1, bestMask = 0, bestCount = n + 1;
    for (let cell = 0; cell < n * n; cell++) {
      if (values[cell]) continue;
      const used = rows[Math.floor(cell / n)] | cols[cell % n];
      let mask = 0, options = 0;
      for (let digit = 1; digit <= n; digit++) {
        if (used & (1 << digit)) continue;
        values[cell] = digit;
        if (cageAllows(cages[cageOf[cell]], values, n)) { mask |= 1 << digit; options++; }
        values[cell] = 0;
      }
      if (options < bestCount) { best = cell; bestMask = mask; bestCount = options; if (options <= 1) break; }
    }
    if (best < 0) { count++; return count >= limit; }
    const row = Math.floor(best / n), col = best % n;
    for (let digit = 1; digit <= n; digit++) {
      if (!(bestMask & (1 << digit))) continue;
      values[best] = digit; rows[row] |= 1 << digit; cols[col] |= 1 << digit;
      if (search()) return true;
      values[best] = 0; rows[row] &= ~(1 << digit); cols[col] &= ~(1 << digit);
    }
    return false;
  };
  search();
  return count;
}

export function generatePuzzle(levelKey, rng) {
  const { size: n } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 400; attempt++) {
    const solution = latinSquare(n, rng);
    for (let tries = 0; tries < 8; tries++) {
      const cages = makeCages(solution, n, rng);
      if (countSolutions(n, cages, 2, 60000) === 1) return { size: n, solution, cages };
    }
  }
  throw new Error("Could not build a Calcudoku puzzle.");
}

export const cageLabel = (cage) => `${cage.target}${OPS[cage.op]}`;

// Cells that break a rule: repeats in a row or column, or a full cage that misses its target.
export function conflicts(n, cages, values) {
  const found = new Set();
  for (let line = 0; line < n; line++) {
    for (const cells of [Array.from({ length: n }, (_, k) => line * n + k), Array.from({ length: n }, (_, k) => k * n + line)]) {
      const seen = new Map();
      for (const cell of cells) {
        const value = values[cell];
        if (!value) continue;
        if (seen.has(value)) { found.add(cell); found.add(seen.get(value)); }
        else seen.set(value, cell);
      }
    }
  }
  for (const cage of cages) {
    if (cage.cells.every((cell) => values[cell]) && !cageAllows(cage, values, n)) cage.cells.forEach((cell) => found.add(cell));
  }
  return found;
}

export function isSolved(values, solution) {
  return values.every((value, index) => value === solution[index]);
}
