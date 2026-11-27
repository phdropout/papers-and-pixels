import test from "node:test";
import assert from "node:assert/strict";
import { pickToday, todayStatus } from "../src/scripts/home.js";
import { dailyNumber } from "../src/scripts/puzzle-common.js";
import { artFor, gameArt } from "../src/scripts/game-art.js";

const ids = ["sudoku", "kakuro", "calcudoku", "nonogram", "star-battle", "binary-puzzle", "bridges", "light-up", "zebra", "mines", "2048", "sliding-puzzle", "flip-grid"];

test("today's games are three distinct games, the same for everyone on a day", () => {
  const picks = pickToday(ids, "2026-11-21");
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks).size, 3);
  assert.deepEqual(pickToday(ids, "2026-11-21"), picks);
  const week = Array.from({ length: 7 }, (_, day) => pickToday(ids, `2026-11-${String(21 + day).padStart(2, "0")}`).join());
  assert.ok(new Set(week).size > 1, "the selection changes from day to day");
});

test("the status pill reflects today's saved progress", () => {
  const key = "2026-11-21";
  assert.equal(todayStatus(null, key).tone, "go");
  assert.equal(todayStatus({ daily: "2026-11-20", solved: true }, key).tone, "go");
  assert.equal(todayStatus({ daily: null, solved: false }, key).tone, "go");
  assert.deepEqual(todayStatus({ daily: key, solved: false, elapsed: 252 }, key), { text: "In progress", tone: "busy" });
  assert.deepEqual(todayStatus({ daily: key, solved: false, elapsed: 252 }, key, true), { text: "In progress · 4:12", tone: "busy" });
  assert.deepEqual(todayStatus({ daily: key, solved: true, elapsed: 168 }, key, true), { text: "Solved in 2:48", tone: "done" });
  assert.deepEqual(todayStatus({ daily: key, solved: true, elapsed: 0 }, key, true), { text: "Solved today", tone: "done" });
});

test("every game on the homepage has a drawing", () => {
  for (const id of ids) {
    const art = artFor(id);
    assert.match(art, /^<svg class="game-art" viewBox="0 0 64 64"/, id);
    assert.doesNotMatch(art, /NaN|undefined/, id);
  }
  assert.equal(Object.keys(gameArt).length, ids.length);
  assert.equal(artFor("no-such-game"), "");
});

test("daily puzzles are numbered from their first day", () => {
  assert.equal(dailyNumber("2026-11-21"), 1);
  assert.equal(dailyNumber("2026-11-26"), 6);
  assert.equal(dailyNumber("2027-11-21"), 366);
  assert.equal(dailyNumber("2027-03-29"), 129, "clock changes do not shift the count");
  assert.equal(dailyNumber("2026-01-01"), 1, "days before the first puzzle count as #1");
});
