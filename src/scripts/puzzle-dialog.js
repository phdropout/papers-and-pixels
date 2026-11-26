// The "Puzzle solved" message: a dialog over the blurred page.
// Any button inside closes it; Play another also starts a new puzzle through
// the page's own handler. Clicking outside or pressing Escape closes it too.
export function bindSolvedDialog(dialog) {
  if (!dialog) return { show() {}, close() {} };
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target.closest("button")) dialog.close();
  });
  return {
    show() {
      if (dialog.open) return;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
}
