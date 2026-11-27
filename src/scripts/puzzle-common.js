// Helpers shared by the puzzle games: seeded randomness, dates, saved progress.
// Free of DOM so they can be tested in Node.

// A small, fast seeded generator (mulberry32). The same seed always gives the
// same puzzle, which is how "Today's puzzle" matches for everyone.
export function createRng(seed) {
  let state = hashString(String(seed));
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function shuffle(items, rng) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(rng() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

export function randomSeed() {
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

// The local calendar date, so the daily puzzle changes at the player's midnight.
export function todayKey(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Daily puzzles are numbered from the day they started: 21 November 2026 is #1.
export const FIRST_DAILY = "2026-11-21";
export function dailyNumber(key = todayKey()) {
  const days = (text) => {
    const [year, month, day] = String(text).split("-").map(Number);
    return Date.UTC(year, month - 1, day) / 86400000;
  };
  const number = Math.round(days(key) - days(FIRST_DAILY)) + 1;
  return Number.isFinite(number) && number > 0 ? number : 1;
}

export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

// Saved games live in this browser only. Storage can be unavailable (private
// windows, blocked site data), so every access is guarded and the game still works.
export function loadSaved(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

export function saveProgress(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Progress is kept for this visit only.
  }
}

// Switching levels keeps the puzzle you leave, one per level, under "<key>-levels",
// so coming back to a level picks up where you were.
const shelfKey = (key) => `${key}-levels`;

export function shelvePuzzle(key, levelKey, state) {
  if (!state) return;
  const shelf = loadSaved(shelfKey(key)) || {};
  shelf[levelKey] = state;
  saveProgress(shelfKey(key), shelf);
}

// Takes a level's shelved puzzle off the shelf. Returns null when there is none.
export function takeShelved(key, levelKey) {
  const shelf = loadSaved(shelfKey(key)) || {};
  const state = shelf[levelKey] || null;
  if (state) {
    delete shelf[levelKey];
    saveProgress(shelfKey(key), shelf);
  }
  return state && typeof state === "object" ? state : null;
}

export function shelvedPuzzles(key) {
  return Object.values(loadSaved(shelfKey(key)) || {}).filter((state) => state && typeof state === "object");
}

// A capped undo history of plain snapshots.
export function createHistory(limit = 300) {
  const stack = [];
  return {
    push(snapshot) {
      stack.push(snapshot);
      if (stack.length > limit) stack.shift();
    },
    pop() {
      return stack.pop();
    },
    clear() {
      stack.length = 0;
    },
    get size() {
      return stack.length;
    },
  };
}

// A one-second ticker for the optional timer. It starts on the player's first
// move rather than on page load, and skips seconds while the tab is hidden.
export function createTicker(onSecond) {
  let id = 0;
  return {
    start() {
      if (!id) id = setInterval(() => { if (!document.hidden) onSecond(); }, 1000);
    },
    stop() {
      clearInterval(id);
      id = 0;
    },
    get running() {
      return id !== 0;
    },
  };
}

// Preferences shared by every puzzle, such as whether to show the timer.
export const PREFERENCES_KEY = "papers-pixels-puzzle-prefs-v1";

export function loadPreferences() {
  const saved = loadSaved(PREFERENCES_KEY);
  return { showTimer: saved?.showTimer === true };
}

export function savePreferences(preferences) {
  saveProgress(PREFERENCES_KEY, preferences);
}
