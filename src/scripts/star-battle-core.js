// Star Battle logic (one star per row, column, and region; no two stars touch,
// not even diagonally). A board is n x n cells, row by row. `regions` gives each
// cell's region number; a solution is the star's column in each row.
import { shuffle } from "./puzzle-common.js";

export const LEVELS = {
  easy: { label: "6 × 6", size: 6 },
  medium: { label: "8 × 8", size: 8 },
  hard: { label: "10 × 10", size: 10 },
};

const neighbours4 = (index, n) => {
  const row = Math.floor(index / n), col = index % n, out = [];
  if (row > 0) out.push(index - n);
  if (row < n - 1) out.push(index + n);
  if (col > 0) out.push(index - 1);
  if (col < n - 1) out.push(index + 1);
  return out;
};

// A random star layout: one per row and column, no two touching.
export function placeStars(n, rng) {
  const cols = [];
  const used = new Set();
  const search = (row) => {
    if (row === n) return true;
    for (const col of shuffle([...Array(n).keys()], rng)) {
      if (used.has(col) || (row > 0 && Math.abs(col - cols[row - 1]) <= 1)) continue;
      cols.push(col); used.add(col);
      if (search(row + 1)) return true;
      cols.pop(); used.delete(col);
    }
    return false;
  };
  search(0);
  return cols;
}

// Grows one region around each star until every cell belongs to one.
export function growRegions(n, stars, rng) {
  const regions = new Array(n * n).fill(-1);
  stars.forEach((col, row) => { regions[row * n + col] = row; });
  let left = n * n - n;
  while (left > 0) {
    const region = Math.floor(rng() * n);
    const edge = [];
    regions.forEach((owner, index) => {
      if (owner !== region) return;
      for (const next of neighbours4(index, n)) if (regions[next] === -1) edge.push(next);
    });
    if (!edge.length) continue;
    regions[edge[Math.floor(rng() * edge.length)]] = region;
    left--;
  }
  return regions;
}

// Counts solutions up to `limit`, returning them (each a list of columns by row).
export function solve(n, regions, limit = 2) {
  const solutions = [];
  const cols = new Array(n);
  // The rows each region reaches, to stop early when a region can no longer get a star.
  const regionRows = new Array(n).fill(0);
  regions.forEach((region, index) => { regionRows[region] |= 1 << Math.floor(index / n); });
  const search = (row, usedCols, usedRegions) => {
    if (row === n) { solutions.push([...cols]); return solutions.length >= limit; }
    const later = ~((1 << (row + 1)) - 1);
    for (let col = 0; col < n; col++) {
      const region = regions[row * n + col];
      if (usedCols & (1 << col) || usedRegions & (1 << region) || (row > 0 && Math.abs(col - cols[row - 1]) <= 1)) continue;
      const nextRegions = usedRegions | (1 << region);
      let viable = true;
      for (let other = 0; other < n; other++) {
        if (!(nextRegions & (1 << other)) && !(regionRows[other] & later)) { viable = false; break; }
      }
      if (!viable) continue;
      cols[row] = col;
      if (search(row + 1, usedCols | (1 << col), nextRegions)) return true;
    }
    return false;
  };
  search(0, 0, 0);
  return solutions;
}

// Keeps a region in one piece: cells cut off from the part holding its star are
// handed to neighbouring regions, one touching cell at a time.
function mendRegion(regions, n, region, anchor, rng) {
  const kept = new Set([anchor]);
  const queue = [anchor];
  while (queue.length) {
    const index = queue.pop();
    for (const next of neighbours4(index, n)) {
      if (regions[next] === region && !kept.has(next)) { kept.add(next); queue.push(next); }
    }
  }
  let orphans = regions.reduce((list, owner, index) => (owner === region && !kept.has(index) ? [...list, index] : list), []);
  while (orphans.length) {
    const waiting = [];
    for (const index of shuffle(orphans, rng)) {
      const owners = neighbours4(index, n).map((next) => regions[next]).filter((owner) => owner !== region);
      if (owners.length) regions[index] = owners[Math.floor(rng() * owners.length)];
      else waiting.push(index);
    }
    if (waiting.length === orphans.length) return false;
    orphans = waiting;
  }
  return true;
}

// A puzzle with exactly one solution. Starting from random regions, each time a
// second solution exists, one of its stars is moved into a neighbouring region,
// which rules that solution out. Rarely this stalls; then it starts again.
export function generatePuzzle(levelKey, rng) {
  const { size: n } = LEVELS[levelKey] || LEVELS.medium;
  for (let attempt = 0; attempt < 60; attempt++) {
    const stars = placeStars(n, rng);
    const regions = growRegions(n, stars, rng);
    for (let step = 0; step < 400; step++) {
      const found = solve(n, regions, 2);
      const other = found.find((solution) => solution.some((col, row) => col !== stars[row]));
      if (!other) return { size: n, regions, solution: stars };
      let moved = false;
      for (const row of shuffle([...Array(n).keys()], rng)) {
        if (other[row] === stars[row]) continue;
        const cell = row * n + other[row];
        const region = regions[cell];
        if (cell === row * n + stars[row] || stars.some((col, r) => r * n + col === cell)) continue;
        const targets = shuffle([...new Set(neighbours4(cell, n).map((next) => regions[next]))].filter((owner) => owner !== region), rng);
        if (!targets.length) continue;
        const before = [...regions];
        regions[cell] = targets[0];
        // The region's own star is the cell in its row of the intended solution.
        if (!mendRegion(regions, n, region, region * n + stars[region], rng)) { regions.splice(0, regions.length, ...before); continue; }
        moved = true;
        break;
      }
      if (!moved) break;
    }
  }
  throw new Error("Could not build a Star Battle puzzle.");
}

// Stars that break a rule: sharing a row, column, or region, or touching.
export function conflicts(n, regions, marks) {
  const stars = [];
  marks.forEach((mark, index) => { if (mark === 1) stars.push(index); });
  const found = new Set();
  for (let a = 0; a < stars.length; a++) {
    for (let b = a + 1; b < stars.length; b++) {
      const i = stars[a], j = stars[b];
      const ri = Math.floor(i / n), ci = i % n, rj = Math.floor(j / n), cj = j % n;
      if (ri === rj || ci === cj || regions[i] === regions[j] || (Math.abs(ri - rj) <= 1 && Math.abs(ci - cj) <= 1)) {
        found.add(i); found.add(j);
      }
    }
  }
  return found;
}

export function isSolved(n, marks, solution) {
  const stars = marks.reduce((list, mark, index) => (mark === 1 ? [...list, index] : list), []);
  return stars.length === n && solution.every((col, row) => marks[row * n + col] === 1);
}
