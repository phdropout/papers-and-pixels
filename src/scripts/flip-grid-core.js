// Flip Grid logic. Selecting a tile flips it and the tiles above, below, left,
// and right of it on or off. The goal is every tile off.

export const LEVELS = {
  easy: { label: "4 × 4", size: 4, presses: 4 },
  medium: { label: "5 × 5", size: 5, presses: 7 },
  hard: { label: "6 × 6", size: 6, presses: 11 },
};

export function press(lit, n, index) {
  const next = [...lit];
  const row = Math.floor(index / n), col = index % n;
  for (const [r, c] of [[row, col], [row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]) {
    if (r >= 0 && c >= 0 && r < n && c < n) next[r * n + c] = next[r * n + c] ? 0 : 1;
  }
  return next;
}

export const isSolved = (lit) => lit.every((value) => !value);

// A start made by pressing random tiles on a grid that is all off, so it can always be solved.
// The tiles pressed are kept as one way to solve it.
export function generatePuzzle(levelKey, rng) {
  const { size: n, presses } = LEVELS[levelKey] || LEVELS.medium;
  for (;;) {
    const chosen = new Set();
    while (chosen.size < presses) chosen.add(Math.floor(rng() * n * n));
    let lit = new Array(n * n).fill(0);
    for (const index of chosen) lit = press(lit, n, index);
    if (!isSolved(lit)) return { size: n, lit, answer: [...chosen].sort((a, b) => a - b) };
  }
}
