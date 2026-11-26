import test from "node:test";
import assert from "node:assert/strict";
import { loadSaved, shelvePuzzle, shelvedPuzzles, takeShelved } from "../src/scripts/puzzle-common.js";

// A stand-in for the browser's storage.
function withStorage(run) {
  const store = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  });
  try { run(store); } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
}

test("switching levels keeps one puzzle per level", () => {
  withStorage((store) => {
    const key = "papers-pixels-test-v1";
    shelvePuzzle(key, "easy", { level: "easy", moves: 3 });
    shelvePuzzle(key, "hard", { level: "hard", moves: 9 });
    shelvePuzzle(key, "easy", { level: "easy", moves: 5 });
    assert.equal(shelvedPuzzles(key).length, 2);
    assert.deepEqual(takeShelved(key, "easy"), { level: "easy", moves: 5 });
    assert.equal(takeShelved(key, "easy"), null, "taking a puzzle removes it from the shelf");
    assert.deepEqual(Object.keys(loadSaved(`${key}-levels`)), ["hard"]);
    assert.ok(store.has(`${key}-levels`));
    shelvePuzzle(key, "medium", null);
    assert.equal(shelvedPuzzles(key).length, 1, "nothing is shelved when there is no puzzle");
  });
});

test("the shelf copes without browser storage", () => {
  assert.doesNotThrow(() => shelvePuzzle("papers-pixels-none-v1", "easy", { level: "easy" }));
  assert.equal(takeShelved("papers-pixels-none-v1", "easy"), null);
  assert.deepEqual(shelvedPuzzles("papers-pixels-none-v1"), []);
});
