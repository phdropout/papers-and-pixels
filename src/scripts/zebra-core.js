// Zebra puzzles (also called Einstein puzzles): a row of houses, each with one
// value from every category, and clues that pin down exactly one arrangement.
// Free of DOM so it can be tested in Node.
import { shuffle } from "./puzzle-common.js";

export const LEVELS = {
  small: { label: "3 houses", houses: 3, categories: 3, maxPlaced: 1, weights: { same: 4, notSame: 1, leftOf: 2, nextTo: 2, before: 1, at: 2, notAt: 1, end: 1 } },
  medium: { label: "4 houses", houses: 4, categories: 4, maxPlaced: 2, weights: { same: 5, notSame: 2, leftOf: 3, nextTo: 3, before: 2, at: 1, notAt: 1, end: 1 } },
  large: { label: "5 houses", houses: 5, categories: 5, maxPlaced: 2, weights: { same: 6, notSame: 2, leftOf: 3, nextTo: 4, before: 3, at: 1, notAt: 1, end: 1 } },
};

// Each value knows how to be the subject of a sentence ("the tea drinker") and
// how to be said about someone ("drinks tea" / "does not drink tea").
const v = (label, subject, is, isNot) => ({ label, subject, is, isNot });
const person = (name) => v(name, name, `is ${name}`, `is not ${name}`);
const color = (name) => v(name, `the person in the ${name.toLowerCase()} house`, `lives in the ${name.toLowerCase()} house`, `does not live in the ${name.toLowerCase()} house`);
const pet = (name) => v(name, `the ${name.toLowerCase()} owner`, `has a ${name.toLowerCase()}`, `does not have a ${name.toLowerCase()}`);
const drink = (name) => v(name, `the ${name.toLowerCase()} drinker`, `drinks ${name.toLowerCase()}`, `does not drink ${name.toLowerCase()}`);
const fruit = (name) => v(name, `the person who loves ${name.toLowerCase()}`, `loves ${name.toLowerCase()}`, `does not love ${name.toLowerCase()}`);

export const CATEGORIES = {
  name: { label: "Name", values: ["Ana", "Ben", "Cleo", "Dev", "Esme", "Finn"].map(person) },
  color: { label: "House", values: ["Red", "Green", "Blue", "Yellow", "White", "Purple"].map(color) },
  pet: { label: "Pet", values: ["Dog", "Cat", "Bird", "Fish", "Rabbit", "Turtle"].map(pet) },
  drink: { label: "Drink", values: ["Tea", "Coffee", "Milk", "Juice", "Water", "Cocoa"].map(drink) },
  hobby: {
    label: "Hobby",
    values: [
      v("Chess", "the chess player", "plays chess", "does not play chess"),
      v("Piano", "the pianist", "plays the piano", "does not play the piano"),
      v("Tennis", "the tennis player", "plays tennis", "does not play tennis"),
      v("Painting", "the painter", "paints", "does not paint"),
      v("Gardening", "the gardener", "gardens", "does not garden"),
      v("Baking", "the baker", "bakes", "does not bake"),
    ],
  },
  fruit: { label: "Fruit", values: ["Apples", "Bananas", "Cherries", "Grapes", "Pears", "Plums"].map(fruit) },
};

// ---- Solving ----------------------------------------------------------------
// Each item (category c, value v) has a domain: a bit mask of the houses it
// could still be in. Item index = c * n + v.

const bits = (mask) => { let count = 0; for (let m = mask; m; m &= m - 1) count++; return count; };
const single = (mask) => mask && !(mask & (mask - 1));
const low = (mask) => mask & -mask;
const highBit = (mask) => 31 - Math.clz32(mask);
const lowBit = (mask) => 31 - Math.clz32(mask & -mask);
const item = (n, [c, val]) => c * n + val;

export function initialDomains(n, c) {
  return new Array(n * c).fill((1 << n) - 1);
}

// Narrows domains with the clues and "one value per house" until nothing changes.
// Returns the narrowed domains, or null when the clues contradict each other.
export function propagate(domains, clues, n, c) {
  const d = [...domains];
  const full = (1 << n) - 1;
  let changed = true;
  const set = (index, mask) => {
    const next = d[index] & mask;
    if (next !== d[index]) { d[index] = next; changed = true; }
    return next !== 0;
  };
  while (changed) {
    changed = false;
    for (const clue of clues) {
      const a = item(n, clue.a);
      const b = clue.b ? item(n, clue.b) : -1;
      let ok = true;
      switch (clue.type) {
        case "same": ok = set(a, d[b]) && set(b, d[a]); break;
        case "notSame":
          if (single(d[a])) ok = set(b, ~d[a]);
          if (ok && single(d[b])) ok = set(a, ~d[b]);
          break;
        case "leftOf": ok = set(a, d[b] >> 1) && set(b, (d[a] << 1) & full); break;
        case "nextTo": ok = set(a, ((d[b] << 1) | (d[b] >> 1)) & full) && set(b, ((d[a] << 1) | (d[a] >> 1)) & full); break;
        case "before": ok = d[b] > 0 && set(a, (1 << highBit(d[b])) - 1) && set(b, full & ~((low(d[a]) << 1) - 1)); break;
        case "at": ok = set(a, 1 << clue.p); break;
        case "notAt": ok = set(a, ~(1 << clue.p)); break;
        case "end": ok = set(a, 1 | (1 << (n - 1))); break;
      }
      if (!ok) return null;
    }
    // One value per house in each category.
    for (let cat = 0; cat < c; cat++) {
      const start = cat * n;
      for (let i = 0; i < n; i++) {
        if (!single(d[start + i])) continue;
        for (let j = 0; j < n; j++) if (j !== i && !set(start + j, ~d[start + i])) return null;
      }
      for (let house = 0; house < n; house++) {
        const bit = 1 << house;
        let only = -1, count = 0;
        for (let i = 0; i < n; i++) if (d[start + i] & bit) { only = i; count++; }
        if (count === 0) return null;
        if (count === 1 && !set(start + only, bit)) return null;
      }
    }
  }
  return d;
}

export const isSettled = (domains) => domains.every(single);

// Counts arrangements that satisfy every clue, stopping at `limit`.
export function countSolutions(clues, n, c, limit = 2) {
  let count = 0;
  const search = (domains) => {
    const d = propagate(domains, clues, n, c);
    if (!d) return;
    let pick = -1;
    for (let i = 0; i < d.length; i++) if (!single(d[i]) && (pick < 0 || bits(d[i]) < bits(d[pick]))) pick = i;
    if (pick < 0) { count++; return; }
    for (let m = d[pick]; m && count < limit; m &= m - 1) {
      const next = [...d];
      next[pick] = low(m);
      search(next);
    }
  };
  search(initialDomains(n, c));
  return count;
}

// ---- Generating -------------------------------------------------------------

function weightedType(weights, rng) {
  const entries = Object.entries(weights);
  let roll = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [type, w] of entries) if ((roll -= w) < 0) return type;
  return entries[0][0];
}

// A random clue that is true for the solution, or null when the roll does not fit.
function randomClue(type, positions, n, c, rng) {
  const pick = () => [Math.floor(rng() * c), Math.floor(rng() * n)];
  const where = (it) => positions[it[0]][it[1]];
  const a = pick();
  const at = where(a);
  if (type === "at") return { type, a, p: at };
  if (type === "notAt") { const p = Math.floor(rng() * n); return p === at ? null : { type, a, p }; }
  if (type === "end") return at === 0 || at === n - 1 ? { type, a } : null;
  const b = pick();
  if (b[0] === a[0] && b[1] === a[1]) return null;
  const bt = where(b);
  if (type === "same") return b[0] !== a[0] && bt === at ? { type, a, b } : null;
  if (type === "notSame") return b[0] !== a[0] && bt !== at ? { type, a, b } : null;
  if (type === "leftOf") return bt === at + 1 ? { type, a, b } : null;
  if (type === "nextTo") return Math.abs(bt - at) === 1 ? { type, a, b } : null;
  if (type === "before") return at < bt - 1 ? { type, a, b } : null; // "Somewhere left" says more than "directly left".
  return null;
}

const clueKey = (clue) => JSON.stringify(clue);

// Builds a puzzle that can be solved by reasoning alone, with no clue to spare.
export function generatePuzzle(levelKey, rng) {
  const level = LEVELS[levelKey];
  const { houses: n, categories: c } = level;
  const keys = ["name", ...shuffle(Object.keys(CATEGORIES).filter((key) => key !== "name"), rng).slice(0, c - 1)];
  const categories = keys.map((key) => ({ key, values: shuffle([...CATEGORIES[key].values.keys()], rng).slice(0, n).sort((x, y) => x - y) }));
  // positions[cat][value] = house.
  const positions = categories.map(() => shuffle([...Array(n).keys()], rng));

  let clues = [];
  const seen = new Set();
  let domains = initialDomains(n, c);
  for (let attempt = 0; attempt < 20000 && !isSettled(domains); attempt++) {
    const clue = randomClue(weightedType(level.weights, rng), positions, n, c, rng);
    if (!clue || seen.has(clueKey(clue))) continue;
    // Few clues that simply say where something is, so most of the solving is reasoning.
    if (clue.type === "at" && clues.filter((other) => other.type === "at").length >= level.maxPlaced) continue;
    seen.add(clueKey(clue));
    const next = propagate(domains, [...clues, clue], n, c);
    if (next.some((mask, i) => mask !== domains[i])) { clues.push(clue); domains = next; }
  }

  // Drop every clue the others already imply.
  for (const clue of shuffle(clues, rng)) {
    const rest = clues.filter((other) => other !== clue);
    if (isSettled(propagate(initialDomains(n, c), rest, n, c))) clues = rest;
  }

  const solution = positions.map((row) => {
    const byHouse = new Array(n);
    row.forEach((house, value) => { byHouse[house] = value; });
    return byHouse;
  });
  return { houses: n, categories, clues: shuffle(clues, rng), solution };
}

// ---- Words ------------------------------------------------------------------

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const ordinal = (p, n) => (p === 0 ? "the first house" : p === n - 1 ? "the last house" : `house ${p + 1}`);

export function valueOf(categories, [cat, value]) {
  const category = categories[cat];
  return CATEGORIES[category.key].values[category.values[value]];
}

export function clueText(clue, categories, n) {
  const a = valueOf(categories, clue.a);
  const b = clue.b ? valueOf(categories, clue.b) : null;
  switch (clue.type) {
    case "same": return `${capital(a.subject)} ${b.is}.`;
    case "notSame": return `${capital(a.subject)} ${b.isNot}.`;
    case "leftOf": return `${capital(a.subject)} lives directly left of ${b.subject}.`;
    case "nextTo": return `${capital(a.subject)} lives next to ${b.subject}.`;
    case "before": return `${capital(a.subject)} lives somewhere left of ${b.subject}.`;
    case "at": return `${capital(a.subject)} lives in ${ordinal(clue.p, n)}.`;
    case "notAt": return `${capital(a.subject)} does not live in ${ordinal(clue.p, n)}.`;
    case "end": return `${capital(a.subject)} lives in one of the end houses.`;
  }
  return "";
}

// ---- Checking the player's grid -----------------------------------------------
// The grid has one cell per category and house. `placed[cell]` is the value the
// player chose there, or -1.

export const cellIndex = (n, cat, house) => cat * n + house;

// Whether a clue is already settled by the player's answers ("done"), cannot
// hold with them ("broken"), or still needs more answers ("open"). This only
// compares the clue with the grid, never with the solution.
export function clueState(clue, puzzle, placed) {
  const n = puzzle.houses;
  const where = ([cat, value]) => {
    for (let house = 0; house < n; house++) if (placed[cellIndex(n, cat, house)] === value) return house;
    return -1;
  };
  const holds = (cat, house, value) => {
    const here = placed[cellIndex(n, cat, house)];
    return here < 0 || here === value;
  };
  const a = where(clue.a);
  const b = clue.b ? where(clue.b) : -1;
  const verdict = (ok) => (ok ? "done" : "broken");
  switch (clue.type) {
    case "same":
      if (a >= 0 && b >= 0) return verdict(a === b);
      if (a >= 0 && !holds(clue.b[0], a, clue.b[1])) return "broken";
      if (b >= 0 && !holds(clue.a[0], b, clue.a[1])) return "broken";
      return "open";
    case "notSame":
      return a >= 0 && b >= 0 ? verdict(a !== b) : "open";
    case "leftOf":
      if (a >= 0 && b >= 0) return verdict(b === a + 1);
      return a === n - 1 || b === 0 ? "broken" : "open";
    case "nextTo":
      return a >= 0 && b >= 0 ? verdict(Math.abs(a - b) === 1) : "open";
    case "before":
      if (a >= 0 && b >= 0) return verdict(a < b);
      return a === n - 1 || b === 0 ? "broken" : "open";
    case "at":
      if (a >= 0) return verdict(a === clue.p);
      return holds(clue.a[0], clue.p, clue.a[1]) ? "open" : "broken";
    case "notAt":
      return a >= 0 ? verdict(a !== clue.p) : "open";
    case "end":
      return a >= 0 ? verdict(a === 0 || a === n - 1) : "open";
  }
  return "open";
}

// True when every cell holds the right value.
export function isComplete(puzzle, placed) {
  const n = puzzle.houses;
  return puzzle.solution.every((row, cat) => row.every((value, house) => placed[cellIndex(n, cat, house)] === value));
}
