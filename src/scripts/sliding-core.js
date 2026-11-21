// Sliding puzzle logic. Tiles 1 to n*n-1 and one gap (0), row by row. A tile
// next to the gap slides into it; the goal is the tiles in order, gap last.

export const LEVELS = {
  easy: { label: "3 × 3", size: 3 },
  medium: { label: "4 × 4", size: 4 },
  hard: { label: "5 × 5", size: 5 },
};

export const solved = (n) => Array.from({ length: n * n }, (_, index) => (index + 1) % (n * n));

export function isSolved(tiles) {
  return tiles.every((tile, index) => tile === (index + 1) % tiles.length);
}

// Tiles that slide when this one is chosen: every tile between it and the gap,
// when they share a row or column. Returns the new tiles, or null.
export function slide(tiles, n, index) {
  const gap = tiles.indexOf(0);
  if (index === gap) return null;
  const sameRow = Math.floor(index / n) === Math.floor(gap / n), sameCol = index % n === gap % n;
  if (!sameRow && !sameCol) return null;
  const step = sameRow ? (index > gap ? 1 : -1) : (index > gap ? n : -n);
  const next = [...tiles];
  for (let at = gap; at !== index; at += step) next[at] = next[at + step];
  next[index] = 0;
  return next;
}

// The tile that moves into the gap for an arrow key (the tile moves that way).
export function tileForArrow(tiles, n, key) {
  const gap = tiles.indexOf(0), row = Math.floor(gap / n), col = gap % n;
  if (key === "ArrowUp" && row < n - 1) return gap + n;
  if (key === "ArrowDown" && row > 0) return gap - n;
  if (key === "ArrowLeft" && col < n - 1) return gap + 1;
  if (key === "ArrowRight" && col > 0) return gap - 1;
  return -1;
}

// A scramble made of real moves from the solved order, so it can always be solved.
export function generatePuzzle(levelKey, rng) {
  const { size: n } = LEVELS[levelKey] || LEVELS.medium;
  let tiles = solved(n);
  let previous = -1;
  for (let move = 0; move < n * n * 25 || isSolved(tiles); move++) {
    const gap = tiles.indexOf(0), row = Math.floor(gap / n), col = gap % n;
    const options = [row > 0 ? gap - n : -1, row < n - 1 ? gap + n : -1, col > 0 ? gap - 1 : -1, col < n - 1 ? gap + 1 : -1].filter((cell) => cell >= 0 && cell !== previous);
    const pick = options[Math.floor(rng() * options.length)];
    previous = gap;
    tiles = slide(tiles, n, pick);
  }
  return { size: n, tiles };
}
