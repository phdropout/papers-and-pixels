// Sudoku logic: solving, counting solutions, generating puzzles, and checking
// entries. A grid is an array of 81 numbers, row by row; 0 is an empty cell.
import { shuffle } from "./puzzle-common.js";

export const SIZE = 9;
export const CELLS = 81;
const ALL = 0b1111111110; // Bits 1 to 9.

export const DIFFICULTIES = {
  // Easy and Medium are solvable with basic logic alone (singles), so a player
  // never has to guess. Hard only promises a single solution.
  easy: { label: "Easy", givens: 38, singlesOnly: true },
  medium: { label: "Medium", givens: 30, singlesOnly: true },
  hard: { label: "Hard", givens: 24, singlesOnly: false },
};

export const rowOf = (index) => Math.floor(index / SIZE);
export const colOf = (index) => index % SIZE;
export const boxOf = (index) => Math.floor(rowOf(index) / 3) * 3 + Math.floor(colOf(index) / 3);

// The 20 cells that share a row, column, or box with each cell.
export const PEERS = Array.from({ length: CELLS }, (_, index) => {
  const peers = [];
  for (let other = 0; other < CELLS; other++) {
    if (other !== index && (rowOf(other) === rowOf(index) || colOf(other) === colOf(index) || boxOf(other) === boxOf(index))) peers.push(other);
  }
  return peers;
});

// The nine cells of each row, column, and box.
export const UNITS = [
  ...Array.from({ length: SIZE }, (_, row) => Array.from({ length: SIZE }, (_, col) => row * SIZE + col)),
  ...Array.from({ length: SIZE }, (_, col) => Array.from({ length: SIZE }, (_, row) => row * SIZE + col)),
  ...Array.from({ length: SIZE }, (_, box) => Array.from({ length: SIZE }, (_, cell) => (Math.floor(box / 3) * 3 + Math.floor(cell / 3)) * SIZE + (box % 3) * 3 + (cell % 3))),
];

const bitCount = (mask) => {
  let count = 0;
  for (let value = mask; value; value &= value - 1) count++;
  return count;
};

// Counts solutions up to `limit`, returning the first one found. Picks the cell
// with the fewest options first; `rng` randomises the order to build new grids.
export function solve(grid, { limit = 1, rng = null } = {}) {
  const cells = Int8Array.from(grid);
  const rows = new Int16Array(SIZE), cols = new Int16Array(SIZE), boxes = new Int16Array(SIZE);
  for (let index = 0; index < CELLS; index++) {
    const value = cells[index];
    if (!value) continue;
    const bit = 1 << value;
    if ((rows[rowOf(index)] | cols[colOf(index)] | boxes[boxOf(index)]) & bit) return { count: 0, solution: null };
    rows[rowOf(index)] |= bit; cols[colOf(index)] |= bit; boxes[boxOf(index)] |= bit;
  }
  let count = 0, solution = null;
  const search = () => {
    let best = -1, bestMask = 0, bestCount = 10;
    for (let index = 0; index < CELLS; index++) {
      if (cells[index]) continue;
      const mask = ALL & ~(rows[rowOf(index)] | cols[colOf(index)] | boxes[boxOf(index)]);
      const options = bitCount(mask);
      if (options < bestCount) { best = index; bestMask = mask; bestCount = options; if (options <= 1) break; }
    }
    if (best < 0) {
      count++;
      if (!solution) solution = Array.from(cells);
      return count >= limit;
    }
    if (!bestMask) return false;
    let values = [];
    for (let value = 1; value <= SIZE; value++) if (bestMask & (1 << value)) values.push(value);
    if (rng) values = shuffle(values, rng);
    const row = rowOf(best), col = colOf(best), box = boxOf(best);
    for (const value of values) {
      const bit = 1 << value;
      cells[best] = value; rows[row] |= bit; cols[col] |= bit; boxes[box] |= bit;
      if (search()) return true;
      cells[best] = 0; rows[row] &= ~bit; cols[col] &= ~bit; boxes[box] &= ~bit;
    }
    return false;
  };
  search();
  return { count, solution };
}

export function countSolutions(grid, limit = 2) {
  return solve(grid, { limit }).count;
}

// Fills cells using only naked singles (one value fits a cell) and hidden
// singles (a value fits only one cell in a unit). This is how a person solves
// without guessing; returns whether that alone finishes the grid.
export function solveWithSingles(grid) {
  const cells = Array.from(grid);
  const options = (index) => {
    let mask = ALL;
    for (const peer of PEERS[index]) if (cells[peer]) mask &= ~(1 << cells[peer]);
    return mask;
  };
  let progress = true;
  while (progress) {
    progress = false;
    for (let index = 0; index < CELLS; index++) {
      if (cells[index]) continue;
      const mask = options(index);
      if (!mask) return { solved: false, grid: cells };
      if (bitCount(mask) === 1) { cells[index] = Math.log2(mask); progress = true; }
    }
    for (const unit of UNITS) {
      for (let value = 1; value <= SIZE; value++) {
        if (unit.some((index) => cells[index] === value)) continue;
        const spots = unit.filter((index) => !cells[index] && options(index) & (1 << value));
        if (spots.length === 1) { cells[spots[0]] = value; progress = true; }
      }
    }
  }
  return { solved: cells.every(Boolean), grid: cells };
}

// A new puzzle: fill a random grid, then empty cells in symmetric pairs while
// the puzzle keeps one solution (and, for Easy and Medium, stays solvable by singles).
export function generatePuzzle(difficulty, rng) {
  const settings = DIFFICULTIES[difficulty] || DIFFICULTIES.medium;
  if (settings.singlesOnly) return carve(settings, rng);
  // Hard should need more than singles. Try a few grids and keep the sparsest
  // one that does; each attempt takes a few milliseconds.
  let best = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const candidate = carve(settings, rng);
    const needsMore = !solveWithSingles(candidate.puzzle).solved;
    if (needsMore && candidate.givens <= settings.givens + 2) return candidate;
    if (!best || (needsMore && !best.needsMore) || (needsMore === best.needsMore && candidate.givens < best.givens)) best = { ...candidate, needsMore };
  }
  const { needsMore, ...puzzle } = best;
  return puzzle;
}

function carve(settings, rng) {
  const solution = solve(new Array(CELLS).fill(0), { rng }).solution;
  const puzzle = [...solution];
  let givens = CELLS;
  for (const index of shuffle([...Array(41).keys()], rng)) {
    if (givens <= settings.givens) break;
    const pair = [...new Set([index, CELLS - 1 - index])];
    const saved = pair.map((cell) => puzzle[cell]);
    pair.forEach((cell) => { puzzle[cell] = 0; });
    const fair = settings.singlesOnly ? solveWithSingles(puzzle).solved : countSolutions(puzzle, 2) === 1;
    if (fair) givens -= pair.length;
    else pair.forEach((cell, position) => { puzzle[cell] = saved[position]; });
  }
  return { puzzle, solution, givens };
}

// Cells whose value repeats in their row, column, or box.
export function conflicts(grid) {
  const found = new Set();
  for (const unit of UNITS) {
    const seen = new Map();
    for (const index of unit) {
      const value = grid[index];
      if (!value) continue;
      if (seen.has(value)) { found.add(index); found.add(seen.get(value)); }
      else seen.set(value, index);
    }
  }
  return found;
}

export function isComplete(grid, solution) {
  return grid.every((value, index) => value === solution[index]);
}

// How many of each digit are still to place, for the number pad.
export function remainingCounts(grid) {
  const counts = new Array(SIZE + 1).fill(SIZE);
  for (const value of grid) if (value) counts[value]--;
  return counts;
}
