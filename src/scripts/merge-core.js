// Merge Tiles: slide numbered tiles; two equal tiles that meet merge into one
// with their sum. Reach the 2048 tile to win. Free of DOM so it can be tested.
import { createRng } from "./puzzle-common.js";

export const LEVELS = {
  classic: { label: "4 × 4", size: 4 },
  roomy: { label: "5 × 5", size: 5 },
  big: { label: "6 × 6", size: 6 },
};
export const GOAL = 2048;
export const DIRECTIONS = ["left", "right", "up", "down"];

// The cells of each line in the order tiles travel, for a direction.
function lines(size, direction) {
  const result = [];
  for (let i = 0; i < size; i++) {
    const line = [];
    for (let j = 0; j < size; j++) {
      if (direction === "left") line.push(i * size + j);
      else if (direction === "right") line.push(i * size + (size - 1 - j));
      else if (direction === "up") line.push(j * size + i);
      else line.push((size - 1 - j) * size + i);
    }
    result.push(line);
  }
  return result;
}

// Slides every tile as far as it goes. Each tile merges at most once per move.
// Returns the new tiles, whether anything moved, the points gained, and which
// tiles were made by merging (with the two tiles they came from).
export function slide(tiles, size, direction, nextId) {
  const at = new Map(tiles.map((tile) => [tile.cell, tile]));
  const result = [];
  let moved = false;
  let gained = 0;
  let id = nextId;
  for (const line of lines(size, direction)) {
    const row = line.map((cell) => at.get(cell)).filter(Boolean);
    let target = 0;
    for (let k = 0; k < row.length; k++) {
      const tile = row[k];
      const next = row[k + 1];
      if (next && next.value === tile.value) {
        const value = tile.value * 2;
        result.push({ id: id++, value, cell: line[target], from: [tile.id, next.id] });
        gained += value;
        moved = true;
        k++;
      } else {
        if (tile.cell !== line[target]) moved = true;
        result.push({ id: tile.id, value: tile.value, cell: line[target] });
      }
      target++;
    }
  }
  return { tiles: result, moved, gained, nextId: id };
}

// The tile that appears after each move. It depends only on the game's seed and
// how many tiles have appeared, so today's game is the same for everyone and
// undo cannot change what comes next.
export function spawn(tiles, size, seed, count, nextId) {
  const taken = new Set(tiles.map((tile) => tile.cell));
  const free = [];
  for (let cell = 0; cell < size * size; cell++) if (!taken.has(cell)) free.push(cell);
  if (!free.length) return { tiles, nextId };
  const rng = createRng(`${seed}-${count}`);
  const cell = free[Math.floor(rng() * free.length)];
  const value = rng() < 0.9 ? 2 : 4;
  return { tiles: [...tiles, { id: nextId, value, cell, fresh: true }], nextId: nextId + 1 };
}

export function newGame(levelKey, rng) {
  const { size } = LEVELS[levelKey];
  const seed = Math.floor(rng() * 2 ** 32);
  let tiles = [];
  let nextId = 1;
  ({ tiles, nextId } = spawn(tiles, size, seed, 0, nextId));
  ({ tiles, nextId } = spawn(tiles, size, seed, 1, nextId));
  return { size, seed, tiles, nextId, spawns: 2, score: 0 };
}

// One full turn: slide, score, and add a tile. Returns null when nothing moves.
export function play(game, direction) {
  const result = slide(game.tiles, game.size, direction, game.nextId);
  if (!result.moved) return null;
  const { tiles, nextId } = spawn(result.tiles, game.size, game.seed, game.spawns, result.nextId);
  return { tiles, nextId, spawns: game.spawns + 1, score: game.score + result.gained, gained: result.gained };
}

export function canMove(tiles, size) {
  return DIRECTIONS.some((direction) => slide(tiles, size, direction, 0).moved);
}

export const highest = (tiles) => tiles.reduce((max, tile) => Math.max(max, tile.value), 0);
