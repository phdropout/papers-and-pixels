// Homepage: today's date, today's three games with the player's progress,
// and the filter chips for the games grid.
import { createRng, dailyNumber, formatDuration, loadPreferences, loadSaved, shelvedPuzzles, shuffle, todayKey } from "./puzzle-common.js";

// The same three games for everyone on a given day; the set changes at local midnight.
export function pickToday(ids, key = todayKey(), count = 3) {
  return shuffle(ids, createRng(`home-${key}`)).slice(0, count);
}

// What the status pill on a today card says, from the game's saved progress.
export function todayStatus(saved, key = todayKey(), showTimer = false) {
  if (!saved || saved.daily !== key) return { text: "Play today’s puzzle", tone: "go" };
  const time = showTimer && saved.elapsed > 0 ? formatDuration(saved.elapsed) : "";
  if (saved.solved) return { text: time ? `Solved in ${time}` : "Solved today", tone: "done" };
  return { text: time ? `In progress · ${time}` : "In progress", tone: "busy" };
}

export function initHome(doc) {
  const date = doc.querySelector("[data-today-date]");
  if (date) date.textContent = `${new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} · Daily puzzles #${dailyNumber()}`;

  const cards = [...doc.querySelectorAll("[data-today-card]")];
  const picks = pickToday(cards.map((card) => card.dataset.todayCard));
  const { showTimer } = loadPreferences();
  for (const card of cards) {
    const place = picks.indexOf(card.dataset.todayCard);
    card.hidden = place < 0;
    card.style.order = String(Math.max(place, 0));
    card.classList.toggle("is-lead", place === 0);
    if (place < 0) continue;
    // Today's puzzle may be the current one, or set aside while the player tried another level.
    const key = card.dataset.storageKey;
    const saves = [loadSaved(key), ...shelvedPuzzles(key)];
    const today = saves.find((save) => save?.daily === todayKey()) || saves[0];
    const status = todayStatus(today, todayKey(), showTimer);
    const pill = card.querySelector("[data-status]");
    pill.textContent = status.text;
    pill.className = `status-pill is-${status.tone}`;
  }

  const chips = doc.querySelector("[data-chips]");
  if (!chips) return;
  chips.hidden = false;
  const items = [...doc.querySelectorAll("[data-category]")];
  chips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    const filter = button.dataset.filter;
    for (const chip of chips.querySelectorAll("[data-filter]")) chip.setAttribute("aria-pressed", String(chip === button));
    for (const item of items) item.hidden = filter !== "all" && item.dataset.category !== filter;
  });
}
