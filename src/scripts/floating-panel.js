// A floating window that opens over the page, moves by its title bar, and
// resizes from its corner. Its place, size, and whether it is open are kept
// for this browser. On small screens it becomes a sheet along the bottom.
import { loadSaved, saveProgress } from "./puzzle-common.js";

const SMALL = "(max-width: 700px)";
const MARGIN = 8;

export function floatingPanel(panel, { toggle, handle, close, storageKey, width = 560, height = 520, onChange = () => {} }) {
  const small = window.matchMedia(SMALL);
  const saved = loadSaved(storageKey) || {};
  const place = {
    open: Boolean(saved.open),
    w: Number(saved.w) || width,
    h: Number(saved.h) || height,
    x: Number.isFinite(saved.x) ? saved.x : null,
    y: Number.isFinite(saved.y) ? saved.y : null,
  };
  let drag = null;
  let shown = { x: 0, y: 0, w: 0, h: 0 }; // Where the window is drawn now, squeezed to fit the screen.

  const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
  const remember = () => saveProgress(storageKey, place);

  // Keeps the window on screen without forgetting where it was left, so it
  // returns to its place and size when the browser window grows again.
  function fit() {
    if (small.matches) {
      panel.style.left = panel.style.top = panel.style.width = panel.style.height = "";
      return;
    }
    const w = clamp(place.w, 320, window.innerWidth - MARGIN * 2);
    const h = clamp(place.h, 280, window.innerHeight - MARGIN * 2);
    const x = place.x ?? window.innerWidth - w - 24;
    const y = place.y ?? window.innerHeight - h - 24;
    shown = { w, h, x: clamp(x, MARGIN, window.innerWidth - w - MARGIN), y: clamp(y, MARGIN, window.innerHeight - h - MARGIN) };
    Object.assign(panel.style, { left: `${shown.x}px`, top: `${shown.y}px`, width: `${shown.w}px`, height: `${shown.h}px` });
  }

  function show(open, { focus = true } = {}) {
    place.open = open;
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-pressed", String(open));
    if (open) {
      fit();
      if (focus) panel.focus();
      onChange(true);
    } else if (focus && panel.contains(document.activeElement)) {
      toggle.focus();
    }
    remember();
  }

  toggle.addEventListener("click", () => show(!place.open));
  close.addEventListener("click", () => show(false));
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      show(false);
    }
  });

  handle.addEventListener("pointerdown", (event) => {
    if (small.matches || event.button !== 0 || event.target.closest("button")) return;
    drag = { x: event.clientX - shown.x, y: event.clientY - shown.y };
    try { handle.setPointerCapture(event.pointerId); } catch { /* Moving still works while the pointer stays on the bar. */ }
    panel.classList.add("is-moving");
  });
  handle.addEventListener("pointermove", (event) => {
    if (!drag) return;
    place.x = event.clientX - drag.x;
    place.y = event.clientY - drag.y;
    fit();
    place.x = shown.x;
    place.y = shown.y;
  });
  const stop = () => {
    if (!drag) return;
    drag = null;
    panel.classList.remove("is-moving");
    remember();
  };
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);

  // The browser's own resize corner changes the size; keep it within the screen and remember it.
  let resizeTimer = 0;
  try {
    new ResizeObserver(() => {
      if (small.matches || panel.hidden || drag) return;
      // Only a change the player made with the corner counts, not squeezing to fit.
      const w = panel.offsetWidth, h = panel.offsetHeight;
      if (Math.abs(w - shown.w) < 1 && Math.abs(h - shown.h) < 1) return;
      place.w = shown.w = w;
      place.h = shown.h = h;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { fit(); remember(); }, 150);
      onChange(false);
    }).observe(panel);
  } catch { /* The window keeps its size. */ }

  window.addEventListener("resize", () => { if (!panel.hidden) fit(); });
  small.addEventListener?.("change", () => { if (!panel.hidden) fit(); });

  show(place.open, { focus: false });
  return { show, get open() { return place.open; } };
}
