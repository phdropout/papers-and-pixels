// Mines logic. Reveal every cell without a mine. A revealed cell shows how many
// of its eight neighbours hide mines. Boards open with a safe area already
// revealed and can always be cleared by logic, without guessing.
import { shuffle } from "./puzzle-common.js";

export const LEVELS = {
  easy: { label: "Small", width: 9, height: 9, mines: 10 },
  medium: { label: "Medium", width: 13, height: 13, mines: 28 },
  hard: { label: "Large", width: 16, height: 16, mines: 46 },
};

export function neighbours(index, width, height) {
  const row = Math.floor(index / width), col = index % width, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const r = row + dr, c = col + dc;
    if (r >= 0 && c >= 0 && r < height && c < width) out.push(r * width + c);
  }
  return out;
}

export function counts(mines, width, height) {
  return mines.map((_, index) => neighbours(index, width, height).filter((next) => mines[next]).length);
}

// Reveals a cell, spreading through cells with no neighbouring mines.
export function reveal(revealed, mines, numbers, width, height, start) {
  const next = [...revealed];
  const queue = [start];
  while (queue.length) {
    const index = queue.pop();
    if (next[index] || mines[index]) continue;
    next[index] = 1;
    if (numbers[index] === 0) for (const other of neighbours(index, width, height)) if (!next[other]) queue.push(other);
  }
  return next;
}

// Plays the board with logic only, from the opening. Returns true when every
// safe cell can be revealed without a guess.
export function solvableByLogic(mines, numbers, width, height, start) {
  let revealed = reveal(new Array(mines.length).fill(0), mines, numbers, width, height, start);
  const flagged = new Array(mines.length).fill(0);
  const safeTotal = mines.filter((mine) => !mine).length;
  let progress = true;
  while (progress) {
    progress = false;
    const constraints = [];
    for (let index = 0; index < mines.length; index++) {
      if (!revealed[index] || !numbers[index]) continue;
      const around = neighbours(index, width, height);
      const unknown = around.filter((other) => !revealed[other] && !flagged[other]);
      if (!unknown.length) continue;
      const left = numbers[index] - around.filter((other) => flagged[other]).length;
      if (left === unknown.length) { unknown.forEach((other) => { flagged[other] = 1; }); progress = true; }
      else if (left === 0) { unknown.forEach((other) => { revealed = reveal(revealed, mines, numbers, width, height, other); }); progress = true; }
      else constraints.push({ cells: new Set(unknown), left });
    }
    if (progress) continue;
    // Subset rule: when one clue's unknown cells sit inside another's, the difference is decided.
    for (const a of constraints) {
      for (const b of constraints) {
        if (a === b || a.cells.size >= b.cells.size || ![...a.cells].every((cell) => b.cells.has(cell))) continue;
        const rest = [...b.cells].filter((cell) => !a.cells.has(cell));
        const diff = b.left - a.left;
        if (diff === 0) { rest.forEach((cell) => { revealed = reveal(revealed, mines, numbers, width, height, cell); }); progress = true; }
        else if (diff === rest.length) { rest.forEach((cell) => { flagged[cell] = 1; }); progress = true; }
      }
      if (progress) break;
    }
  }
  return revealed.reduce((sum, value) => sum + value, 0) === safeTotal;
}

export function generatePuzzle(levelKey, rng) {
  const { width, height, mines: total } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 5000; attempt++) {
    const start = Math.floor(height / 4 + rng() * height / 2) * width + Math.floor(width / 4 + rng() * width / 2);
    const safe = new Set([start, ...neighbours(start, width, height)]);
    const spots = shuffle([...Array(width * height).keys()].filter((index) => !safe.has(index)), rng).slice(0, total);
    const mines = new Array(width * height).fill(0);
    spots.forEach((index) => { mines[index] = 1; });
    const numbers = counts(mines, width, height);
    if (solvableByLogic(mines, numbers, width, height, start)) return { width, height, mines, numbers, start };
  }
  throw new Error("Could not build a Mines board.");
}
