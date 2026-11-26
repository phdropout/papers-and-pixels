import test from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../src/scripts/puzzle-common.js";
import {
  LEVELS, cellIndex, clueState, clueText, countSolutions, generatePuzzle, initialDomains, isComplete, isSettled, propagate,
} from "../src/scripts/zebra-core.js";
import { addLink, emptyScratch, nodeHolding, removeNode, toggleValue } from "../src/scripts/zebra-scratch.js";

// Where each value sits in the solution: house of (cat, value).
const houseOf = (puzzle, [cat, value]) => puzzle.solution[cat].indexOf(value);

function clueHolds(puzzle, clue) {
  const n = puzzle.houses;
  const a = houseOf(puzzle, clue.a);
  const b = clue.b ? houseOf(puzzle, clue.b) : -1;
  switch (clue.type) {
    case "same": return a === b;
    case "notSame": return a !== b;
    case "leftOf": return b === a + 1;
    case "nextTo": return Math.abs(a - b) === 1;
    case "before": return a < b;
    case "at": return a === clue.p;
    case "notAt": return a !== clue.p;
    case "end": return a === 0 || a === n - 1;
  }
  return false;
}

test("zebra puzzles have exactly one answer, reachable without guessing", () => {
  for (const level of Object.keys(LEVELS)) {
    for (let i = 0; i < 25; i++) {
      const puzzle = generatePuzzle(level, createRng(`zebra-${level}-${i}`));
      const n = puzzle.houses, c = puzzle.categories.length;
      assert.equal(n, LEVELS[level].houses);
      assert.equal(c, LEVELS[level].categories);
      assert.equal(countSolutions(puzzle.clues, n, c), 1, `${level} ${i} is unique`);
      assert.ok(isSettled(propagate(initialDomains(n, c), puzzle.clues, n, c)), `${level} ${i} solves by reasoning`);
      for (const clue of puzzle.clues) assert.ok(clueHolds(puzzle, clue), `${level} ${i}: ${JSON.stringify(clue)} is true`);
      assert.equal(puzzle.categories[0].key, "name");
      assert.ok(puzzle.clues.filter((clue) => clue.type === "at").length <= LEVELS[level].maxPlaced);
    }
  }
});

test("no clue is redundant", () => {
  const puzzle = generatePuzzle("medium", createRng("zebra-minimal"));
  const n = puzzle.houses, c = puzzle.categories.length;
  for (const clue of puzzle.clues) {
    const rest = puzzle.clues.filter((other) => other !== clue);
    assert.ok(!isSettled(propagate(initialDomains(n, c), rest, n, c)), "removing any clue leaves the puzzle unsolved by reasoning");
  }
});

test("clues read as plain sentences", () => {
  for (const level of Object.keys(LEVELS)) {
    const puzzle = generatePuzzle(level, createRng(`zebra-words-${level}`));
    for (const clue of puzzle.clues) {
      const text = clueText(clue, puzzle.categories, puzzle.houses);
      assert.match(text, /^[A-Z].+\.$/, text);
      assert.doesNotMatch(text, /undefined|NaN|\s{2}/, text);
    }
  }
});

test("daily puzzles match for everyone", () => {
  const a = generatePuzzle("large", createRng("zebra-large-2026-11-21"));
  const b = generatePuzzle("large", createRng("zebra-large-2026-11-21"));
  assert.deepEqual(a, b);
});

test("the grid is complete only when every cell holds the right value", () => {
  const puzzle = generatePuzzle("small", createRng("zebra-grid"));
  const n = puzzle.houses, size = n * puzzle.categories.length;
  const answer = new Array(size).fill(-1);
  puzzle.solution.forEach((row, cat) => row.forEach((value, house) => { answer[cellIndex(n, cat, house)] = value; }));
  assert.ok(isComplete(puzzle, answer));
  const missing = [...answer];
  missing[0] = -1;
  assert.ok(!isComplete(puzzle, missing));
});

test("clues settle, stay open, or break as the grid fills in", () => {
  // Three houses, two categories: names (0) and colors (1).
  const puzzle = { houses: 3, categories: [{ key: "name", values: [0, 1, 2] }, { key: "color", values: [0, 1, 2] }] };
  const grid = (names, colors) => [...names, ...colors];
  const empty = grid([-1, -1, -1], [-1, -1, -1]);
  const same = { type: "same", a: [0, 0], b: [1, 2] };
  assert.equal(clueState(same, puzzle, empty), "open");
  assert.equal(clueState(same, puzzle, grid([0, -1, -1], [2, -1, -1])), "done");
  assert.equal(clueState(same, puzzle, grid([0, -1, -1], [-1, 2, -1])), "broken");
  assert.equal(clueState(same, puzzle, grid([0, -1, -1], [1, -1, -1])), "broken", "another color already fills that house");
  assert.equal(clueState(same, puzzle, grid([0, -1, -1], [-1, -1, -1])), "open");

  const left = { type: "leftOf", a: [0, 1], b: [1, 0] };
  assert.equal(clueState(left, puzzle, grid([-1, 1, -1], [-1, -1, 0])), "done");
  assert.equal(clueState(left, puzzle, grid([-1, -1, 1], [-1, -1, -1])), "broken", "nothing is right of the last house");
  assert.equal(clueState(left, puzzle, grid([1, -1, -1], [-1, -1, 0])), "broken");

  const at = { type: "at", a: [1, 1], p: 0 };
  assert.equal(clueState(at, puzzle, grid([-1, -1, -1], [1, -1, -1])), "done");
  assert.equal(clueState(at, puzzle, grid([-1, -1, -1], [2, -1, -1])), "broken");
  assert.equal(clueState({ type: "end", a: [0, 2] }, puzzle, grid([-1, 2, -1], [-1, -1, -1])), "broken");
  assert.equal(clueState({ type: "nextTo", a: [0, 0], b: [0, 2] }, puzzle, grid([0, 2, -1], [-1, -1, -1])), "done");
  assert.equal(clueState({ type: "notSame", a: [0, 0], b: [1, 0] }, puzzle, grid([0, -1, -1], [0, -1, -1])), "broken");
  assert.equal(clueState({ type: "before", a: [0, 0], b: [0, 1] }, puzzle, grid([0, -1, 1], [-1, -1, -1])), "done");
  assert.equal(clueState({ type: "before", a: [0, 0], b: [0, 1] }, puzzle, grid([1, -1, 0], [-1, -1, -1])), "broken");
});

test("the real solution settles every clue", () => {
  for (const level of Object.keys(LEVELS)) {
    const puzzle = generatePuzzle(level, createRng(`zebra-settle-${level}`));
    const n = puzzle.houses, size = n * puzzle.categories.length;
    const answer = new Array(size).fill(-1);
    puzzle.solution.forEach((row, cat) => row.forEach((value, house) => { answer[cellIndex(n, cat, house)] = value; }));
    for (const clue of puzzle.clues) assert.equal(clueState(clue, puzzle, answer), "done", JSON.stringify(clue));
  }
});

test("scratchpad nodes hold one value per category, and each value once", () => {
  const scratch = emptyScratch();
  scratch.nodes.push({ id: 1, x: 0.2, y: 0.2, items: [] }, { id: 2, x: 0.6, y: 0.2, items: [] });
  scratch.next = 3;
  assert.ok(toggleValue(scratch, 1, 0, 1).ok);
  assert.ok(toggleValue(scratch, 1, 2, 0).ok);
  assert.deepEqual(scratch.nodes[0].items, [[0, 1], [2, 0]]);

  // A second value of the same category replaces the first.
  assert.ok(toggleValue(scratch, 1, 0, 3).ok);
  assert.deepEqual(scratch.nodes[0].items, [[0, 3], [2, 0]]);

  // A value already in one node cannot join another.
  const refused = toggleValue(scratch, 2, 2, 0);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /another node/);
  assert.equal(nodeHolding(scratch, 2, 0).id, 1);

  // Selecting a value that is in the node takes it out.
  assert.ok(toggleValue(scratch, 1, 2, 0).removed);
  assert.ok(toggleValue(scratch, 2, 2, 0).ok);
});

test("scratchpad links connect two different nodes once", () => {
  const scratch = emptyScratch();
  scratch.nodes.push({ id: 1, x: 0.2, y: 0.2, items: [] }, { id: 2, x: 0.6, y: 0.2, items: [] });
  scratch.next = 3;
  assert.ok(addLink(scratch, 1, 2, "nextTo").ok);
  assert.equal(addLink(scratch, 2, 1, "nextTo").ok, false, "next to works both ways");
  assert.ok(addLink(scratch, 2, 1, "leftOf").ok, "left of has a direction");
  assert.equal(addLink(scratch, 1, 1, "nextTo").ok, false);
  assert.equal(addLink(scratch, 1, 2, "sideways").ok, false);
  removeNode(scratch, 2);
  assert.equal(scratch.nodes.length, 1);
  assert.equal(scratch.links.length, 0);
});
