import test from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../src/scripts/puzzle-common.js";
import { DIRECTIONS, LEVELS, canMove, highest, newGame, play, slide, spawn } from "../src/scripts/merge-core.js";

// Builds tiles from a row-by-row list of values (0 is empty).
const board = (values) => values.flatMap((value, cell) => (value ? [{ id: cell + 1, value, cell }] : []));
const values = (tiles, size) => {
  const grid = new Array(size * size).fill(0);
  for (const tile of tiles) grid[tile.cell] = tile.value;
  return grid;
};

test("tiles slide and merge once per move", () => {
  const start = board([2, 2, 2, 2, 4, 0, 4, 8, 0, 0, 0, 0, 2, 0, 0, 2]);
  const left = slide(start, 4, "left", 100);
  assert.deepEqual(values(left.tiles, 4), [4, 4, 0, 0, 8, 8, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0]);
  assert.equal(left.gained, 4 + 4 + 8 + 4);
  assert.ok(left.moved);
  const merged = left.tiles.filter((tile) => tile.from);
  assert.equal(merged.length, 4);
  assert.deepEqual(merged[0].from, [1, 2]);

  const right = slide(board([2, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4, "right", 100);
  assert.deepEqual(values(right.tiles, 4).slice(0, 4), [0, 0, 4, 4], "4 and the new 4 do not merge again");

  const up = slide(board([2, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0]), 4, "up", 100);
  assert.deepEqual(values(up.tiles, 4).filter((_, cell) => cell % 4 === 0), [4, 8, 0, 0]);

  const stuck = slide(board([2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4, "left", 100);
  assert.equal(stuck.moved, false);
});

test("new tiles follow the game's seed, so the same game repeats", () => {
  const a = newGame("classic", createRng("merge-2026-11-26"));
  const b = newGame("classic", createRng("merge-2026-11-26"));
  assert.deepEqual(a, b);
  assert.equal(a.tiles.length, 2);
  assert.ok(a.tiles.every((tile) => tile.value === 2 || tile.value === 4));
  const first = spawn([], 4, 99, 5, 1);
  const again = spawn([], 4, 99, 5, 1);
  assert.deepEqual(first, again, "the same turn always adds the same tile");
});

test("a played game keeps its score and ends when no move is left", () => {
  let game = newGame("classic", createRng("merge-play"));
  let turns = 0;
  for (; turns < 3000; turns++) {
    const direction = DIRECTIONS.find((d) => play(game, d));
    if (!direction) break;
    const next = play(game, direction);
    assert.equal(next.tiles.length, new Set(next.tiles.map((tile) => tile.cell)).size, "one tile per cell");
    game = { ...game, ...next };
  }
  assert.ok(turns > 20);
  assert.equal(canMove(game.tiles, game.size), false);
  assert.ok(game.score > 0);
  assert.ok(highest(game.tiles) >= 64);
});

test("every size starts with two tiles on the right grid", () => {
  for (const [key, level] of Object.entries(LEVELS)) {
    const game = newGame(key, createRng(key));
    assert.equal(game.size, level.size);
    assert.ok(game.tiles.every((tile) => tile.cell >= 0 && tile.cell < level.size ** 2));
  }
});
