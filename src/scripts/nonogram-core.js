// Nonogram logic. The grid is width x height cells, row by row: 1 filled, 0 empty.
// Each row and column has a clue: the lengths of its runs of filled cells, in order.
// While solving, -1 means unknown.

export const LEVELS = {
  easy: { label: "5 × 5", width: 5, height: 5, density: 0.55 },
  medium: { label: "10 × 10", width: 10, height: 10, density: 0.5 },
  hard: { label: "15 × 15", width: 15, height: 15, density: 0.47 },
};

export function clueFor(line) {
  const runs = [];
  let run = 0;
  for (const value of line) {
    if (value === 1) run++;
    else if (run) { runs.push(run); run = 0; }
  }
  if (run) runs.push(run);
  return runs;
}

export const rowsOf = (cells, width, height) => Array.from({ length: height }, (_, row) => cells.slice(row * width, row * width + width));
export const colsOf = (cells, width, height) => Array.from({ length: width }, (_, col) => Array.from({ length: height }, (_, row) => cells[row * width + col]));

// Every way to place the clue's runs in a line that agrees with what is known.
// Returns which cells could be filled and which could be empty, or null when
// no placement fits.
export function lineOptions(clue, line) {
  const n = line.length;
  const canFill = new Array(n).fill(false), canEmpty = new Array(n).fill(false);
  const current = new Array(n).fill(0);
  let any = false;
  // Earliest start of each remaining run, used to stop early.
  const needed = clue.map((_, index) => clue.slice(index).reduce((sum, run) => sum + run, 0) + (clue.length - index - 1));
  const place = (runIndex, start) => {
    if (runIndex === clue.length) {
      for (let cell = start; cell < n; cell++) if (line[cell] === 1) return;
      for (let cell = start; cell < n; cell++) current[cell] = 0;
      any = true;
      current.forEach((value, cell) => { if (value) canFill[cell] = true; else canEmpty[cell] = true; });
      return;
    }
    const run = clue[runIndex];
    for (let begin = start; begin + needed[runIndex] <= n; begin++) {
      if (begin > start && line[begin - 1] === 1) return; // A filled cell cannot be skipped.
      let fits = true;
      for (let cell = begin; cell < begin + run; cell++) if (line[cell] === 0) { fits = false; break; }
      if (!fits || line[begin + run] === 1) continue;
      for (let cell = start; cell < begin; cell++) current[cell] = 0;
      for (let cell = begin; cell < begin + run; cell++) current[cell] = 1;
      if (begin + run < n) current[begin + run] = 0;
      place(runIndex + 1, begin + run + 1);
    }
  };
  place(0, 0);
  return any ? { canFill, canEmpty } : null;
}

// Solves by repeating the line deduction over rows and columns. Returns the
// grid as far as it gets (unknown cells stay -1), or null on a contradiction.
export function solveByLines(rowClues, colClues, width, height) {
  const cells = new Array(width * height).fill(-1);
  let changed = true;
  while (changed) {
    changed = false;
    for (let row = 0; row < height; row++) {
      const line = cells.slice(row * width, row * width + width);
      if (!line.includes(-1)) continue;
      const options = lineOptions(rowClues[row], line);
      if (!options) return null;
      for (let col = 0; col < width; col++) {
        if (line[col] !== -1) continue;
        if (options.canFill[col] !== options.canEmpty[col]) { cells[row * width + col] = options.canFill[col] ? 1 : 0; changed = true; }
      }
    }
    for (let col = 0; col < width; col++) {
      const line = Array.from({ length: height }, (_, row) => cells[row * width + col]);
      if (!line.includes(-1)) continue;
      const options = lineOptions(colClues[col], line);
      if (!options) return null;
      for (let row = 0; row < height; row++) {
        if (line[row] !== -1) continue;
        if (options.canFill[row] !== options.canEmpty[row]) { cells[row * width + col] = options.canFill[row] ? 1 : 0; changed = true; }
      }
    }
  }
  return cells;
}

// A random picture, smoothed once so it has shapes rather than noise.
function randomPicture(width, height, density, rng) {
  const noise = Array.from({ length: width * height }, () => (rng() < density ? 1 : 0));
  return noise.map((value, index) => {
    const row = Math.floor(index / width), col = index % width;
    let filled = 0, total = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr, c = col + dc;
      if (r < 0 || c < 0 || r >= height || c >= width) continue;
      total++; filled += noise[r * width + c];
    }
    return filled * 2 > total ? 1 : filled * 2 === total ? value : 0;
  });
}

// A puzzle that line deduction solves completely: one solution, no guessing.
export function generatePuzzle(levelKey, rng) {
  const { width, height, density } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 2000; attempt++) {
    const solution = randomPicture(width, height, density, rng);
    const filled = solution.reduce((sum, value) => sum + value, 0);
    if (filled < width * height * 0.35) continue;
    const rowClues = rowsOf(solution, width, height).map(clueFor);
    const colClues = colsOf(solution, width, height).map(clueFor);
    const solved = solveByLines(rowClues, colClues, width, height);
    if (solved && !solved.includes(-1)) return { width, height, solution, rowClues, colClues };
  }
  throw new Error("Could not build a Nonogram puzzle.");
}

export function isSolved(cells, solution) {
  return solution.every((value, index) => (value === 1) === (cells[index] === 1));
}

// Which row and column clues the player's filled cells currently satisfy.
export function satisfiedLines(cells, width, height, rowClues, colClues) {
  const filled = cells.map((value) => (value === 1 ? 1 : 0));
  const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
  return {
    rows: rowsOf(filled, width, height).map((line, row) => same(clueFor(line), rowClues[row])),
    cols: colsOf(filled, width, height).map((line, col) => same(clueFor(line), colClues[col])),
  };
}
