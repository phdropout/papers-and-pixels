// Kakuro logic. The grid is width x height, row by row. Black cells hold clues;
// white cells take the digits 1 to 9. Each horizontal or vertical run of white
// cells adds up to the clue before it, and no digit repeats within a run.
import { shuffle } from "./puzzle-common.js";

export const LEVELS = {
  easy: { label: "Small", width: 6, height: 6, maxRun: 4, maxGivens: 4 },
  medium: { label: "Medium", width: 8, height: 8, maxRun: 5, maxGivens: 8 },
  hard: { label: "Large", width: 10, height: 10, maxRun: 6, maxGivens: 14 },
};

// The runs of white cells: { cells, dir, clue } where clue is the black cell before it.
export function findRuns(black, width, height) {
  const runs = [];
  for (const dir of ["across", "down"]) {
    const outer = dir === "across" ? height : width, inner = dir === "across" ? width : height;
    for (let a = 0; a < outer; a++) {
      let current = null;
      for (let b = 0; b <= inner; b++) {
        const index = b === inner ? -1 : dir === "across" ? a * width + b : b * width + a;
        if (index >= 0 && !black[index]) {
          if (!current) current = { dir, cells: [], clue: dir === "across" ? a * width + b - 1 : (b - 1) * width + a };
          current.cells.push(index);
        } else if (current) {
          runs.push(current);
          current = null;
        }
      }
    }
  }
  return runs;
}

// Which digits can appear in a run of `length` cells adding up to `sum`.
const comboCache = new Map();
export function comboDigits(sum, length) {
  const key = `${sum}/${length}`;
  if (comboCache.has(key)) return comboCache.get(key);
  let mask = 0;
  const walk = (start, left, total, used) => {
    if (left === 0) { if (total === sum) mask |= used; return; }
    for (let digit = start; digit <= 9; digit++) {
      if (total + digit > sum) break;
      walk(digit + 1, left - 1, total + digit, used | (1 << digit));
    }
  };
  walk(1, length, 0, 0);
  comboCache.set(key, mask);
  return mask;
}

// A symmetric layout whose white runs are all 2 to maxRun long and connected.
export function makeLayout(width, height, maxRun, rng) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const black = new Array(width * height).fill(false);
    for (let i = 0; i < width; i++) black[i] = true;
    for (let i = 0; i < height; i++) black[i * width] = true;
    const mirror = (index) => {
      const row = Math.floor(index / width), col = index % width;
      return (height - row) * width + (width - col);
    };
    const setBlack = (index) => {
      black[index] = true;
      const other = mirror(index);
      if (other >= 0 && other < black.length && Math.floor(other / width) > 0 && other % width > 0) black[other] = true;
    };
    // Sprinkle some black cells, then break any run that is too long.
    const interior = [];
    for (let row = 1; row < height; row++) for (let col = 1; col < width; col++) interior.push(row * width + col);
    for (const index of shuffle(interior, rng).slice(0, Math.floor(interior.length * 0.12))) setBlack(index);
    for (let pass = 0; pass < 40; pass++) {
      let changed = false;
      for (const run of findRuns(black, width, height)) {
        if (run.cells.length > maxRun) { setBlack(run.cells[1 + Math.floor(rng() * (run.cells.length - 2))]); changed = true; }
        else if (run.cells.length === 1) { setBlack(run.cells[0]); changed = true; }
      }
      if (!changed) break;
    }
    const runs = findRuns(black, width, height);
    if (runs.some((run) => run.cells.length < 2 || run.cells.length > maxRun)) continue;
    const whites = black.reduce((list, isBlack, index) => (isBlack ? list : [...list, index]), []);
    if (whites.length < (width - 1) * (height - 1) * 0.5) continue;
    // Every white cell must sit in both an across and a down run.
    const covered = new Map();
    for (const run of runs) for (const cell of run.cells) covered.set(cell, (covered.get(cell) || 0) + 1);
    if (whites.some((cell) => covered.get(cell) !== 2)) continue;
    // All white cells connected.
    const seen = new Set([whites[0]]);
    const queue = [whites[0]];
    while (queue.length) {
      const index = queue.pop();
      const row = Math.floor(index / width), col = index % width;
      for (const next of [row > 0 ? index - width : -1, row < height - 1 ? index + width : -1, col > 0 ? index - 1 : -1, col < width - 1 ? index + 1 : -1]) {
        if (next >= 0 && !black[next] && !seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    if (seen.size !== whites.length) continue;
    return { black, runs };
  }
  return null;
}

// Random digits with no repeats in any run.
export function fillDigits(black, runs, rng) {
  const digits = new Array(black.length).fill(0);
  const runsOf = new Map();
  runs.forEach((run) => run.cells.forEach((cell) => runsOf.set(cell, [...(runsOf.get(cell) || []), run])));
  const order = shuffle(black.reduce((list, isBlack, index) => (isBlack ? list : [...list, index]), []), rng);
  const lean_ = new Map(runs.map((run) => [run, rng() < 0.5 ? -1 : 1]));
  const search = (position) => {
    if (position === order.length) return true;
    const cell = order[position];
    // Each run leans low or high. Runs made of the smallest or largest digits
    // have only one possible combination, which keeps the puzzle to one answer.
    const lean = runsOf.get(cell).reduce((sum, run) => sum + lean_.get(run), 0);
    const choices = lean < 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : lean > 0 ? [9, 8, 7, 6, 5, 4, 3, 2, 1] : shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    for (const digit of choices) {
      if (runsOf.get(cell).some((run) => run.cells.some((other) => digits[other] === digit))) continue;
      digits[cell] = digit;
      if (search(position + 1)) return true;
      digits[cell] = 0;
    }
    return false;
  };
  return search(0) ? digits : null;
}

// Finds up to `limit` solutions for the given runs and sums, starting from any
// given digits. `exhausted` is true when the search hit its step budget.
export function solveRuns(black, runs, sums, { limit = 2, budget = 200000, givens = null } = {}) {
  const values = givens ? Array.from(givens) : new Array(black.length).fill(0);
  const solutions = [];
  let exhausted = false;
  const runsOf = new Map();
  runs.forEach((run, index) => run.cells.forEach((cell) => runsOf.set(cell, [...(runsOf.get(cell) || []), index])));
  const allowed = new Map();
  for (const [cell, list] of runsOf) {
    let mask = 0b1111111110;
    for (const runIndex of list) mask &= comboDigits(sums[runIndex], runs[runIndex].cells.length);
    allowed.set(cell, mask);
  }
  const whites = [...runsOf.keys()];
  let count = 0, steps = 0;
  const fits = (runIndex) => {
    const run = runs[runIndex];
    let total = 0, empty = 0, used = 0;
    for (const cell of run.cells) {
      const value = values[cell];
      if (!value) { empty++; continue; }
      if (used & (1 << value)) return false;
      used |= 1 << value;
      total += value;
    }
    const target = sums[runIndex];
    if (!empty) return total === target;
    // The empty cells must be able to make up the difference with unused digits.
    let low = 0, high = 0, taken = 0;
    for (let digit = 1; digit <= 9 && taken < empty; digit++) if (!(used & (1 << digit))) { low += digit; taken++; }
    taken = 0;
    for (let digit = 9; digit >= 1 && taken < empty; digit--) if (!(used & (1 << digit))) { high += digit; taken++; }
    return total + low <= target && total + high >= target;
  };
  const search = () => {
    // A search that runs too long is treated as having more than one answer.
    if (++steps > budget) { exhausted = true; count = limit; return true; }
    let best = -1, bestMask = 0, bestCount = 10;
    for (const cell of whites) {
      if (values[cell]) continue;
      let mask = allowed.get(cell);
      for (const runIndex of runsOf.get(cell)) for (const other of runs[runIndex].cells) if (values[other]) mask &= ~(1 << values[other]);
      let options = 0;
      for (let digit = 1; digit <= 9; digit++) if (mask & (1 << digit)) options++;
      if (options < bestCount) { best = cell; bestMask = mask; bestCount = options; if (options <= 1) break; }
    }
    if (best < 0) { count++; solutions.push([...values]); return count >= limit; }
    for (let digit = 1; digit <= 9; digit++) {
      if (!(bestMask & (1 << digit))) continue;
      values[best] = digit;
      if (runsOf.get(best).every(fits) && search()) return true;
      values[best] = 0;
    }
    return false;
  };
  search();
  return { count, solutions, exhausted };
}

export function countSolutions(black, runs, sums, limit = 2, givens = null) {
  return solveRuns(black, runs, sums, { limit, givens }).count;
}

export function generatePuzzle(levelKey, rng) {
  const { width, height, maxRun, maxGivens } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 100; attempt++) {
    const layout = makeLayout(width, height, maxRun, rng);
    if (!layout) continue;
    const { black, runs } = layout;
    const whites = black.reduce((list, isBlack, index) => (isBlack ? list : [...list, index]), []);
    let best = null;
    for (let fill = 0; fill < 4 && (!best || best.count > 0); fill++) {
      const solution = fillDigits(black, runs, rng);
      if (!solution) break;
      const sums = runs.map((run) => run.cells.reduce((total, cell) => total + solution[cell], 0));
      // When more than one answer fits, reveal a digit where two answers differ.
      const givens = new Array(black.length).fill(0);
      for (let count = 0; count <= maxGivens; count++) {
        const result = solveRuns(black, runs, sums, { limit: 2, givens, budget: 30000 });
        if (result.count === 1 && !result.exhausted) {
          if (!best || count < best.count) best = { solution, sums, givens: [...givens], count };
          break;
        }
        const other = result.solutions.find((found) => whites.some((cell) => found[cell] !== solution[cell]));
        const open = whites.filter((cell) => !givens[cell] && (!other || other[cell] !== solution[cell]));
        if (!open.length) break;
        const cell = open[Math.floor(rng() * open.length)];
        givens[cell] = solution[cell];
      }
    }
    if (best) {
      // Clues by black cell: { across, down } sums where a run starts.
      const clues = {};
      runs.forEach((run, index) => { (clues[run.clue] ||= {})[run.dir] = best.sums[index]; });
      return { width, height, black, clues, solution: best.solution, givens: best.givens };
    }
  }
  throw new Error("Could not build a Kakuro puzzle.");
}

// Cells that break a rule: a repeated digit in a run, or a full run with the wrong sum.
export function conflicts(black, width, height, clues, values) {
  const found = new Set();
  for (const run of findRuns(black, width, height)) {
    const seen = new Map();
    let total = 0, full = true;
    for (const cell of run.cells) {
      const value = values[cell];
      if (!value) { full = false; continue; }
      total += value;
      if (seen.has(value)) { found.add(cell); found.add(seen.get(value)); }
      else seen.set(value, cell);
    }
    if (full && total !== clues[run.clue]?.[run.dir]) run.cells.forEach((cell) => found.add(cell));
  }
  return found;
}

export function isSolved(black, values, solution) {
  return solution.every((digit, index) => black[index] || values[index] === digit);
}
