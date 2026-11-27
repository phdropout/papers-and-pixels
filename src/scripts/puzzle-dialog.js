// The message at the end of a puzzle: a dialog over the blurred page.
// It waits a moment so the last move can finish and the board can glow,
// then fades in. Any button inside closes it; Play another, Keep going, and
// Undo are handled by the page. Clicking outside or pressing Escape closes it.

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// A short saffron glow around the board when a puzzle ends.
export function celebrate(board) {
  if (!board || reducedMotion()) return;
  board.classList.remove("pz-celebrate");
  void board.offsetWidth; // Restart the animation if it is already running.
  board.classList.add("pz-celebrate");
  setTimeout(() => board.classList.remove("pz-celebrate"), 1400);
}

export function bindSolvedDialog(dialog) {
  if (!dialog) return { show() {}, close() {}, cancel() {} };
  const find = (name) => dialog.querySelector(`[data-${name}]`);
  const title = find("solved-title");
  const detail = find("solved-detail");
  const keepGoing = find("keep-going");
  const undo = find("dialog-undo");
  const playAnother = find("new");
  let timer = 0;

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target.closest("button")) dialog.close();
  });

  const open = () => {
    if (dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  };

  return {
    // options: title, detail (text; when left out, the page's own text stays),
    // keepGoing (offer to carry on), undo (offer to take back the last move),
    // mood ("solved" or "over"), and delay in milliseconds.
    show({ title: heading = "Puzzle solved", detail: text, keepGoing: canKeepGoing = false, undo: canUndo = false, mood = "solved", delay = 950 } = {}) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        title.textContent = heading;
        if (text !== undefined) detail.textContent = text;
        dialog.dataset.mood = mood;
        if (keepGoing) keepGoing.hidden = !canKeepGoing;
        if (undo) undo.hidden = !canUndo;
        // The main choice gets the filled button.
        if (playAnother) playAnother.className = canKeepGoing || canUndo ? "pz-secondary" : "pz-primary";
        open();
      }, reducedMotion() ? Math.min(delay, 250) : delay);
    },
    // A newer move, undo, or new puzzle cancels a message that has not shown yet.
    cancel() {
      clearTimeout(timer);
    },
    close() {
      clearTimeout(timer);
      if (dialog.open) dialog.close();
    },
  };
}
