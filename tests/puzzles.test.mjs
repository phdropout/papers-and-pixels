import assert from "node:assert/strict";
import test from "node:test";
import { createRng, formatDuration, createHistory, shuffle, todayKey } from "../src/scripts/puzzle-common.js";
import * as sudoku from "../src/scripts/sudoku-core.js";
import * as binary from "../src/scripts/binary-core.js";

test("seeded randomness repeats for the same seed and differs otherwise", () => {
  const a = createRng("2026-11-21"), b = createRng("2026-11-21"), c = createRng("2026-11-22");
  const first = [a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b()]);
  assert.notDeepEqual(first, [c(), c(), c()]);
  assert.ok(first.every((value) => value >= 0 && value < 1));
  assert.deepEqual(shuffle([1, 2, 3, 4], createRng("x")).sort(), [1, 2, 3, 4]);
});

test("formats dates, durations, and keeps a capped undo history", () => {
  assert.equal(todayKey(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(formatDuration(65), "1:05");
  assert.equal(formatDuration(3725), "1:02:05");
  const history = createHistory(2);
  history.push(1); history.push(2); history.push(3);
  assert.equal(history.size, 2);
  assert.equal(history.pop(), 3);
  assert.equal(history.pop(), 2);
  assert.equal(history.pop(), undefined);
});

test("Sudoku: generated puzzles have one solution, and Easy and Medium need no guessing", () => {
  for (const difficulty of ["easy", "medium", "hard"]) {
    for (let round = 0; round < 5; round++) {
      const { puzzle, solution, givens } = sudoku.generatePuzzle(difficulty, createRng(`${difficulty}-${round}`));
      assert.equal(sudoku.countSolutions(puzzle, 2), 1, `${difficulty} is unique`);
      assert.equal(sudoku.conflicts(solution).size, 0);
      assert.equal(puzzle.filter(Boolean).length, givens);
      puzzle.forEach((value, index) => { if (value) assert.equal(value, solution[index]); });
      const bySingles = sudoku.solveWithSingles(puzzle);
      if (difficulty === "hard") assert.equal(bySingles.solved, false, "hard needs more than singles");
      else assert.deepEqual(bySingles.grid, solution);
    }
  }
});

test("Sudoku: the same seed gives the same daily puzzle", () => {
  const a = sudoku.generatePuzzle("medium", createRng("sudoku-2026-11-21"));
  const b = sudoku.generatePuzzle("medium", createRng("sudoku-2026-11-21"));
  assert.deepEqual(a.puzzle, b.puzzle);
});

test("Sudoku: finds conflicts, completion, and remaining digits", () => {
  const grid = new Array(81).fill(0);
  grid[0] = 5; grid[8] = 5; grid[40] = 3;
  assert.deepEqual([...sudoku.conflicts(grid)].sort((x, y) => x - y), [0, 8]);
  grid[8] = 0; grid[10] = 5;
  assert.deepEqual([...sudoku.conflicts(grid)].sort((x, y) => x - y), [0, 10]);
  const counts = sudoku.remainingCounts(grid);
  assert.equal(counts[5], 7);
  assert.equal(counts[3], 8);
  const { solution } = sudoku.generatePuzzle("easy", createRng("done"));
  assert.ok(sudoku.isComplete(solution, solution));
  assert.equal(sudoku.solve(Object.assign([...solution], { 0: solution[1] })).count, 0);
});

test("Binary: generated puzzles follow every rule and logic alone finishes them", () => {
  for (const size of [6, 8, 10]) {
    for (let round = 0; round < 5; round++) {
      const { puzzle, solution } = binary.generatePuzzle(size, createRng(`b-${size}-${round}`));
      assert.equal(solution.length, size * size);
      assert.ok(binary.isValid(solution) && !solution.includes(binary.EMPTY));
      assert.equal(binary.violations(solution).size, 0);
      assert.deepEqual(binary.deduce(puzzle), solution, `${size} solved by deduction`);
      assert.equal(binary.countSolutions(puzzle, 2), 1);
      assert.ok(puzzle.some((value) => value === binary.EMPTY));
    }
  }
});

test("Binary: reports three in a row, unbalanced lines, and repeated lines", () => {
  const E = binary.EMPTY;
  const triple = [1, 1, 1, E, E, E, ...new Array(30).fill(E)];
  assert.deepEqual([...binary.violations(triple)].sort((a, b) => a - b), [0, 1, 2]);
  assert.equal(binary.isValid(triple), false);
  const heavy = [1, 1, 0, 1, 1, E, ...new Array(30).fill(E)];
  assert.ok(binary.violations(heavy).has(0) && binary.violations(heavy).has(4));
  const repeated = [0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, ...new Array(24).fill(E)];
  assert.equal(binary.isValid(repeated), false);
  assert.ok(binary.violations(repeated).has(6));
  assert.deepEqual(binary.deduce([0, 0, E, E, E, E, ...new Array(30).fill(E)]).slice(0, 3), [0, 0, 1]);
});

import * as starBattle from "../src/scripts/star-battle-core.js";
import * as nonogram from "../src/scripts/nonogram-core.js";
import * as kakuro from "../src/scripts/kakuro-core.js";
import * as calcudoku from "../src/scripts/calcudoku-core.js";
import * as bridges from "../src/scripts/bridges-core.js";
import * as lightUp from "../src/scripts/light-up-core.js";
import * as mines from "../src/scripts/mines-core.js";
import * as sliding from "../src/scripts/sliding-core.js";
import * as flipGrid from "../src/scripts/flip-grid-core.js";

const LEVEL_KEYS = ["easy", "medium", "hard"];

function regionsConnected(n, regions) {
  for (let region = 0; region < n; region++) {
    const cells = regions.flatMap((owner, index) => (owner === region ? [index] : []));
    const seen = new Set([cells[0]]), queue = [cells[0]];
    while (queue.length) {
      const index = queue.pop(), row = Math.floor(index / n), col = index % n;
      for (const next of [row > 0 ? index - n : -1, row < n - 1 ? index + n : -1, col > 0 ? index - 1 : -1, col < n - 1 ? index + 1 : -1]) {
        if (next >= 0 && regions[next] === region && !seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    if (seen.size !== cells.length) return false;
  }
  return true;
}

test("Star Battle: one solution, connected regions, and rule checks", () => {
  for (const level of LEVEL_KEYS) {
    for (let round = 0; round < 3; round++) {
      const { size: n, regions, solution } = starBattle.generatePuzzle(level, createRng(`sb-${level}-${round}`));
      const found = starBattle.solve(n, regions, 2);
      assert.equal(found.length, 1);
      assert.deepEqual(found[0], solution);
      assert.ok(regionsConnected(n, regions));
      const marks = new Array(n * n).fill(0);
      solution.forEach((col, row) => { marks[row * n + col] = 1; });
      assert.ok(starBattle.isSolved(n, marks, solution));
      assert.equal(starBattle.conflicts(n, regions, marks).size, 0);
    }
  }
  const touching = [1, 1, 0, 0, 0, 0, 0, 0, 0];
  assert.deepEqual([...starBattle.conflicts(3, [0, 1, 2, 0, 1, 2, 0, 1, 2], touching)].sort(), [0, 1]);
});

test("Nonogram: clues describe runs, and every puzzle solves line by line", () => {
  assert.deepEqual(nonogram.clueFor([1, 1, 0, 1, 0, 1, 1, 1]), [2, 1, 3]);
  assert.deepEqual(nonogram.clueFor([0, 0, 0]), []);
  assert.equal(nonogram.lineOptions([3], [-1, -1, -1, 0]).canEmpty[0], false);
  assert.equal(nonogram.lineOptions([2, 2], [-1, -1, -1, -1]), null);
  for (const level of LEVEL_KEYS) {
    const { width, height, solution, rowClues, colClues } = nonogram.generatePuzzle(level, createRng(`ng-${level}`));
    assert.deepEqual(nonogram.solveByLines(rowClues, colClues, width, height), solution);
    assert.ok(nonogram.isSolved(solution, solution));
    const done = nonogram.satisfiedLines(solution, width, height, rowClues, colClues);
    assert.ok(done.rows.every(Boolean) && done.cols.every(Boolean));
  }
});

test("Kakuro: unique with its givens, and sums and repeats are checked", () => {
  assert.equal(kakuro.comboDigits(3, 2), 0b110);
  assert.equal(kakuro.comboDigits(17, 2), (1 << 8) | (1 << 9));
  for (const level of LEVEL_KEYS) {
    const puzzle = kakuro.generatePuzzle(level, createRng(`kk-${level}`));
    const runs = kakuro.findRuns(puzzle.black, puzzle.width, puzzle.height);
    const sums = runs.map((run) => puzzle.clues[run.clue][run.dir]);
    assert.ok(runs.every((run) => run.cells.length >= 2));
    const result = kakuro.solveRuns(puzzle.black, runs, sums, { limit: 2, givens: puzzle.givens, budget: 5e6 });
    assert.equal(result.count, 1);
    assert.equal(result.exhausted, false);
    puzzle.givens.forEach((digit, index) => { if (digit) assert.equal(digit, puzzle.solution[index]); });
    assert.equal(kakuro.conflicts(puzzle.black, puzzle.width, puzzle.height, puzzle.clues, puzzle.solution).size, 0);
    assert.ok(kakuro.isSolved(puzzle.black, puzzle.solution, puzzle.solution));
  }
});

test("Calcudoku: Latin squares with uniquely solvable cages", () => {
  for (const level of LEVEL_KEYS) {
    const { size: n, solution, cages } = calcudoku.generatePuzzle(level, createRng(`cd-${level}`));
    assert.equal(calcudoku.countSolutions(n, cages, 2, 5e6), 1);
    assert.equal(calcudoku.conflicts(n, cages, solution).size, 0);
    assert.deepEqual(cages.flatMap((cage) => cage.cells).sort((a, b) => a - b), [...Array(n * n).keys()]);
    cages.forEach((cage) => assert.ok(calcudoku.cageAllows(cage, solution, n)));
  }
  assert.equal(calcudoku.cageAllows({ cells: [0, 1], op: "/", target: 2 }, [4, 2], 4), true);
  assert.equal(calcudoku.cageAllows({ cells: [0, 1], op: "-", target: 3 }, [1, 2], 4), false);
  assert.equal(calcudoku.cageLabel({ op: "*", target: 12 }), "12×");
});

test("Bridges: one layout of bridges, connected and uncrossed", () => {
  for (const level of LEVEL_KEYS) {
    const { size: n, islands, edges, solution } = bridges.generatePuzzle(level, createRng(`br-${level}`));
    const result = bridges.solve(n, islands, 2, 5e6);
    assert.equal(result.exhausted, false);
    assert.equal(result.solutions.length, 1);
    assert.deepEqual(result.solutions[0], solution);
    assert.ok(bridges.isSolved(islands, edges, solution));
    assert.equal(bridges.overfull(islands, edges, solution).over.size, 0);
  }
});

test("Light Up: unique bulb placement, with clashes and counts reported", () => {
  for (const level of LEVEL_KEYS) {
    const { size: n, black, numbers, solution } = lightUp.generatePuzzle(level, createRng(`lu-${level}`));
    assert.deepEqual(lightUp.solve(n, black, numbers, 2, 5e6), { count: 1, exhausted: false });
    assert.ok(lightUp.isSolved(n, black, numbers, solution));
  }
  const black = new Array(9).fill(false);
  const { clashing } = lightUp.review(3, black, new Array(9).fill(-1), [1, 0, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...clashing].sort(), [0, 2]);
});

test("Mines: boards open safely and can be cleared by logic", () => {
  for (const level of LEVEL_KEYS) {
    const { width, height, mines: field, numbers, start } = mines.generatePuzzle(level, createRng(`mn-${level}`));
    assert.equal(field.reduce((sum, value) => sum + value, 0), mines.LEVELS[level].mines);
    assert.equal(numbers[start], 0);
    assert.ok(mines.solvableByLogic(field, numbers, width, height, start));
  }
  assert.deepEqual(mines.counts([1, 0, 0, 0], 2, 2), [0, 1, 1, 1]);
});

test("Sliding Puzzle and Flip Grid: scrambles can always be undone", () => {
  for (const level of LEVEL_KEYS) {
    const { size: n, tiles } = sliding.generatePuzzle(level, createRng(`sl-${level}`));
    assert.equal(sliding.isSolved(tiles), false);
    assert.deepEqual([...tiles].sort((a, b) => a - b), [...Array(n * n).keys()]);
    // Solvable: an even number of inversions, adjusted for the gap's row on even grids.
    const order = tiles.filter(Boolean);
    let inversions = 0;
    for (let a = 0; a < order.length; a++) for (let b = a + 1; b < order.length; b++) if (order[a] > order[b]) inversions++;
    const gapFromBottom = n - Math.floor(tiles.indexOf(0) / n);
    assert.equal(n % 2 ? inversions % 2 : (inversions + gapFromBottom) % 2, n % 2 ? 0 : 1);

    const { size, lit, answer } = flipGrid.generatePuzzle(level, createRng(`fg-${level}`));
    let state = lit;
    for (const index of answer) state = flipGrid.press(state, size, index);
    assert.ok(flipGrid.isSolved(state));
  }
  assert.deepEqual(sliding.slide([1, 2, 3, 4, 5, 6, 7, 8, 0], 3, 6), [1, 2, 3, 4, 5, 6, 0, 7, 8]);
  assert.equal(sliding.tileForArrow([1, 2, 3, 4, 5, 6, 7, 8, 0], 3, "ArrowDown"), 5);
});
