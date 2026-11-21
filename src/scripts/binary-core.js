// Binary puzzle logic (the classic Takuzu or Binairo rules). A grid is an array
// of n * n values, row by row: -1 empty, 0 an open circle, 1 a filled circle.
//   1. No more than two of the same next to each other in a row or column.
//   2. Every row and column holds as many of one as the other.
//   3. No two rows, and no two columns, are the same.
import { shuffle } from "./puzzle-common.js";

export const EMPTY = -1;
export const SIZES = {
  6: { label: "6 × 6", level: "Easy" },
  8: { label: "8 × 8", level: "Medium" },
  10: { label: "10 × 10", level: "Hard" },
};

// Every row and column as a list of cell indexes.
export function lines(n) {
  const result = [];
  for (let row = 0; row < n; row++) result.push(Array.from({ length: n }, (_, col) => row * n + col));
  for (let col = 0; col < n; col++) result.push(Array.from({ length: n }, (_, row) => row * n + col));
  return result;
}

const sizeOf = (grid) => Math.round(Math.sqrt(grid.length));

// True when the grid breaks no rule so far (empty cells allowed).
export function isValid(grid) {
  const n = sizeOf(grid);
  const all = lines(n);
  for (const line of all) {
    let zeros = 0, ones = 0;
    for (let position = 0; position < n; position++) {
      const value = grid[line[position]];
      if (value === 0) zeros++;
      else if (value === 1) ones++;
      if (value !== EMPTY && position >= 2 && grid[line[position - 1]] === value && grid[line[position - 2]] === value) return false;
    }
    if (zeros > n / 2 || ones > n / 2) return false;
  }
  for (const group of [all.slice(0, n), all.slice(n)]) {
    const complete = new Set();
    for (const line of group) {
      if (line.some((index) => grid[index] === EMPTY)) continue;
      const key = line.map((index) => grid[index]).join("");
      if (complete.has(key)) return false;
      complete.add(key);
    }
  }
  return true;
}

// The three standard deductions, repeated until nothing changes:
//   pairs: two alike side by side force the opposite on both ends;
//   gaps: two alike with one space between force the opposite in the gap;
//   counts: a line with its half of one value fills the rest with the other.
// Returns the grid as far as logic alone reaches it.
export function deduce(grid) {
  const cells = Array.from(grid);
  const n = sizeOf(cells);
  const all = lines(n);
  let progress = true;
  const set = (index, value) => {
    if (cells[index] === EMPTY) { cells[index] = value; progress = true; }
  };
  while (progress) {
    progress = false;
    for (const line of all) {
      for (let position = 0; position + 1 < n; position++) {
        const a = cells[line[position]], b = cells[line[position + 1]];
        if (a !== EMPTY && a === b) {
          if (position > 0) set(line[position - 1], 1 - a);
          if (position + 2 < n) set(line[position + 2], 1 - a);
        }
        if (position + 2 < n) {
          const c = cells[line[position + 2]];
          if (a !== EMPTY && a === c) set(line[position + 1], 1 - a);
        }
      }
      const zeros = line.filter((index) => cells[index] === 0).length;
      const ones = line.filter((index) => cells[index] === 1).length;
      if (zeros === n / 2) line.forEach((index) => set(index, 1));
      else if (ones === n / 2) line.forEach((index) => set(index, 0));
    }
  }
  return cells;
}

// Counts solutions up to `limit`, using the deductions to prune the search.
export function solve(grid, { limit = 1, rng = null } = {}) {
  let count = 0, solution = null;
  const search = (cells) => {
    const reduced = deduce(cells);
    if (!isValid(reduced)) return false;
    const empty = reduced.indexOf(EMPTY);
    if (empty < 0) {
      count++;
      if (!solution) solution = reduced;
      return count >= limit;
    }
    const values = rng ? shuffle([0, 1], rng) : [0, 1];
    for (const value of values) {
      const next = [...reduced];
      next[empty] = value;
      if (search(next)) return true;
    }
    return false;
  };
  search(Array.from(grid));
  return { count, solution };
}

export function countSolutions(grid, limit = 2) {
  return solve(grid, { limit }).count;
}

// A new puzzle: build a random full grid, then empty cells in random order
// while the deductions still finish it. A puzzle the deductions finish has
// exactly one solution and never needs a guess.
export function generatePuzzle(n, rng) {
  const size = SIZES[n] ? n : 8;
  let solution = null;
  while (!solution) solution = solve(new Array(size * size).fill(EMPTY), { rng }).solution;
  const puzzle = [...solution];
  for (const index of shuffle([...puzzle.keys()], rng)) {
    const saved = puzzle[index];
    puzzle[index] = EMPTY;
    const reached = deduce(puzzle);
    if (reached.includes(EMPTY) || !isValid(reached)) puzzle[index] = saved;
  }
  return { puzzle, solution, size };
}

// Cells that break a rule: three alike in a row, a line with too many of one
// value, or a full line that repeats another.
export function violations(grid) {
  const n = sizeOf(grid);
  const all = lines(n);
  const found = new Set();
  for (const line of all) {
    for (let position = 2; position < n; position++) {
      const value = grid[line[position]];
      if (value !== EMPTY && grid[line[position - 1]] === value && grid[line[position - 2]] === value) {
        [0, 1, 2].forEach((back) => found.add(line[position - back]));
      }
    }
    for (const value of [0, 1]) {
      const cells = line.filter((index) => grid[index] === value);
      if (cells.length > n / 2) cells.forEach((index) => found.add(index));
    }
  }
  for (const group of [all.slice(0, n), all.slice(n)]) {
    const seen = new Map();
    for (const line of group) {
      if (line.some((index) => grid[index] === EMPTY)) continue;
      const key = line.map((index) => grid[index]).join("");
      if (seen.has(key)) [...seen.get(key), ...line].forEach((index) => found.add(index));
      else seen.set(key, line);
    }
  }
  return found;
}

export function isComplete(grid, solution) {
  return grid.every((value, index) => value === solution[index]);
}
