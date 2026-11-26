// The Zebra scratchpad: a canvas of nodes for thinking a puzzle through.
// A node collects values that belong to the same house, at most one per
// category, and each value can sit in only one node. Nodes can be dragged,
// linked ("next to", "left of"), and placed into a house on the grid.
// It never checks nodes against the answer.
import { CATEGORIES, valueOf } from "./zebra-core.js";

export const RELATIONS = {
  nextTo: { label: "next to", directed: false },
  leftOf: { label: "directly left of", directed: true },
  before: { label: "somewhere left of", directed: true },
  apart: { label: "not in the same house as", directed: false },
};
const MAX_NODES = 20;
const STEP = 0.02;

// ---- Rules, free of DOM so they can be tested ---------------------------------

export const emptyScratch = () => ({ nodes: [], links: [], next: 1 });

export function nodeHolding(scratch, cat, value) {
  return scratch.nodes.find((node) => node.items.some(([c, v]) => c === cat && v === value)) || null;
}

// Adds a value to a node, replacing any other value of the same category.
// Returns a reason when the rules do not allow it.
export function toggleValue(scratch, nodeId, cat, value) {
  const node = scratch.nodes.find((each) => each.id === nodeId);
  if (!node) return { ok: false, reason: "That node no longer exists." };
  const index = node.items.findIndex(([c, v]) => c === cat && v === value);
  if (index >= 0) { node.items.splice(index, 1); return { ok: true, removed: true }; }
  const holder = nodeHolding(scratch, cat, value);
  if (holder) return { ok: false, reason: "That value is already in another node. Remove it there first." };
  node.items = node.items.filter(([c]) => c !== cat);
  node.items.push([cat, value]);
  node.items.sort((a, b) => a[0] - b[0]);
  return { ok: true };
}

export function addLink(scratch, from, to, type) {
  if (from === to) return { ok: false, reason: "Choose a different node to link to." };
  if (!RELATIONS[type]) return { ok: false, reason: "Choose how the nodes are related." };
  const same = (link) => link.type === type && ((link.from === from && link.to === to) || (!RELATIONS[type].directed && link.from === to && link.to === from));
  if (scratch.links.some(same)) return { ok: false, reason: "Those nodes already have that link." };
  scratch.links.push({ id: scratch.next++, from, to, type });
  return { ok: true };
}

export function removeNode(scratch, id) {
  scratch.nodes = scratch.nodes.filter((node) => node.id !== id);
  scratch.links = scratch.links.filter((link) => link.from !== id && link.to !== id);
}

// ---- The canvas ---------------------------------------------------------------

export function createScratchpad(section, { context, colorFor, placeAll }) {
  const canvas = section.querySelector("[data-scratch-canvas]");
  const layer = section.querySelector("[data-scratch-nodes]");
  const svg = section.querySelector("[data-scratch-links]");
  const empty = section.querySelector("[data-scratch-empty]");
  const key = section.querySelector("[data-scratch-key]");
  const panel = section.querySelector("[data-scratch-panel]");
  const note = section.querySelector("[data-scratch-note]");
  const clearButton = section.querySelector("[data-scratch-clear]");
  const elements = new Map(); // node id -> element
  let selected = null;
  let drag = null;
  let clearArmed = 0;

  const state = () => context()?.state;
  const pad = () => {
    const current = state();
    if (current && !current.scratch) current.scratch = emptyScratch();
    return current?.scratch;
  };
  const save = () => context()?.save();
  const say = (text) => { note.textContent = text; };
  const nodeById = (id) => pad()?.nodes.find((node) => node.id === id);
  const valueLabel = ([cat, value]) => valueOf(state().categories, [cat, value]).label;
  const describe = (node) => (node.items.length ? node.items.map(valueLabel).join(" · ") : "Empty node");
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function changed() {
    save();
    render();
  }

  // ---- Actions ----

  function addNode() {
    const scratch = pad();
    if (!scratch) return;
    if (scratch.nodes.length >= MAX_NODES) return say(`The scratchpad holds up to ${MAX_NODES} nodes. Delete one to add another.`);
    const count = scratch.nodes.length;
    const node = { id: scratch.next++, x: 0.14 + (count % 4) * 0.24, y: 0.18 + (Math.floor(count / 4) % 3) * 0.3, items: [] };
    scratch.nodes.push(node);
    selected = node.id;
    say("Node added. Choose its values below.");
    changed();
    elements.get(node.id)?.focus();
  }

  function deleteNode(id) {
    removeNode(pad(), id);
    if (selected === id) selected = null;
    say("Node deleted.");
    changed();
  }

  function clearAll() {
    if (Date.now() - clearArmed > 4000) {
      clearArmed = Date.now();
      clearButton.textContent = "Select again to clear";
      setTimeout(() => { clearButton.textContent = "Clear"; }, 4000);
      return;
    }
    clearArmed = 0;
    clearButton.textContent = "Clear";
    const current = state();
    if (!current) return;
    current.scratch = emptyScratch();
    selected = null;
    say("Scratchpad cleared.");
    changed();
  }

  function select(id) {
    selected = selected === id ? null : id;
    render();
  }

  // ---- Drawing ----

  // Where a node is drawn: its saved spot, nudged so the whole node stays on the canvas.
  function shownAt(node) {
    const element = elements.get(node.id);
    const width = canvas.clientWidth || 1, height = canvas.clientHeight || 1;
    const hw = Math.min(0.5, (element?.offsetWidth || 0) / 2 / width + 0.01);
    const hh = Math.min(0.5, (element?.offsetHeight || 0) / 2 / height + 0.01);
    return [clamp(node.x, hw, 1 - hw), clamp(node.y, hh, 1 - hh)];
  }

  function nodeElement(node) {
    let element = elements.get(node.id);
    if (!element) {
      element = document.createElement("div");
      element.className = "zs-node";
      element.tabIndex = 0;
      element.setAttribute("role", "button");
      element.dataset.node = String(node.id);
      elements.set(node.id, element);
      layer.append(element);
    }
    return element;
  }

  function renderNodes() {
    const scratch = pad();
    const alive = new Set(scratch.nodes.map((node) => node.id));
    for (const [id, element] of elements) if (!alive.has(id)) { element.remove(); elements.delete(id); }
    for (const node of scratch.nodes) {
      const element = nodeElement(node);
      element.classList.toggle("is-selected", node.id === selected);
      element.setAttribute("aria-pressed", String(node.id === selected));
      element.setAttribute("aria-label", `Node: ${describe(node)}. Select to edit, arrow keys to move.`);
      const key = JSON.stringify(node.items);
      if (element.dataset.key !== key) {
        element.dataset.key = key;
        element.replaceChildren(...(node.items.length ? node.items.map((it) => {
          const chip = document.createElement("span");
          chip.className = "zs-chip";
          chip.style.setProperty("--cat", colorFor(it[0]));
          chip.textContent = valueLabel(it);
          return chip;
        }) : [Object.assign(document.createElement("span"), { className: "zs-chip-empty", textContent: "Empty node" })]));
      }
      const [x, y] = shownAt(node);
      element.style.left = `${x * 100}%`;
      element.style.top = `${y * 100}%`;
    }
    empty.hidden = scratch.nodes.length > 0;
  }

  // Where a line from a node's center toward (dx, dy) leaves the node's box.
  function edge(node, dx, dy) {
    const element = elements.get(node.id);
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const [x, y] = shownAt(node);
    const cx = x * width, cy = y * height;
    const hw = (element?.offsetWidth || 80) / 2 + 6, hh = (element?.offsetHeight || 30) / 2 + 6;
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [cx + dx * t, cy + dy * t];
  }

  // True when a box on the canvas would sit over any node.
  function coversNode(x, y, w, h) {
    const box = canvas.getBoundingClientRect();
    return [...elements.values()].some((element) => {
      const r = element.getBoundingClientRect();
      const left = r.left - box.left - 2, top = r.top - box.top - 2;
      return x < left + r.width + 4 && x + w > left && y < top + r.height + 4 && y + h > top;
    });
  }

  // Lines show the relationship by their style (see the key in the corner).
  // A label is added only for the selected node's links, and only when the
  // line is long enough to hold it.
  function renderLinks() {
    const scratch = pad();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const parts = [`<defs><marker id="zs-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="zs-arrowhead"/></marker></defs>`];
    const labels = [];
    for (const link of scratch.links) {
      const from = nodeById(link.from), to = nodeById(link.to);
      if (!from || !to) continue;
      const [fx, fy] = shownAt(from), [tx, ty] = shownAt(to);
      const dx = (tx - fx) * width, dy = (ty - fy) * height;
      if (Math.hypot(dx, dy) < 1) continue;
      const [x1, y1] = edge(from, dx, dy);
      const [x2, y2] = edge(to, -dx, -dy);
      const relation = RELATIONS[link.type];
      const mid = [(x1 + x2) / 2, (y1 + y2) / 2];
      const length = Math.hypot(x2 - x1, y2 - y1);
      const active = selected !== null && (link.from === selected || link.to === selected);
      parts.push(`<line class="zs-link zs-link-${link.type}${active ? " is-active" : ""}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"${relation.directed ? ' marker-end="url(#zs-arrow)"' : ""}/>`);
      if (link.type === "apart" && length > 22) {
        parts.push(`<g class="zs-apart-mark" transform="translate(${mid[0].toFixed(1)} ${mid[1].toFixed(1)})"><circle r="8"/><text y="0.5">≠</text></g>`);
      }
      const offset = link.type === "apart" ? 14 : 7;
      const labelWidth = relation.label.length * 6.2;
      if (active && length > labelWidth + 24 && !coversNode(mid[0] - labelWidth / 2, mid[1] - offset - 11, labelWidth, 14)) {
        labels.push(`<text class="zs-link-label" x="${mid[0].toFixed(1)}" y="${(mid[1] - offset).toFixed(1)}">${relation.label}</text>`);
      }
    }
    svg.innerHTML = parts.join("") + labels.join("");
    key.hidden = scratch.links.length === 0;
  }


  // The panel below the canvas edits the selected node.
  function renderPanel() {
    const node = selected === null ? null : nodeById(selected);
    panel.hidden = !node;
    if (!node) return;
    const scratch = pad();
    const { categories, houses } = state();
    const focusKey = panel.contains(document.activeElement) ? document.activeElement.dataset.key : null;

    const head = el("div", "zs-panel-head");
    head.append(el("h3", "", "Selected node"), el("p", "zs-panel-summary", describe(node)), button("Delete node", { act: "delete", key: "delete" }, "pz-secondary zs-small"));

    const values = el("div", "zs-values");
    categories.forEach((category, cat) => {
      const row = el("div", "zs-value-row");
      const name = el("span", "zs-value-cat", CATEGORIES[category.key].label);
      name.style.setProperty("--cat", colorFor(cat));
      const list = el("div", "zs-value-list");
      for (let value = 0; value < houses; value++) {
        const inNode = node.items.some(([c, v]) => c === cat && v === value);
        const holder = nodeHolding(scratch, cat, value);
        const item = button(valueLabel([cat, value]), { cat, value, key: `v${cat}-${value}` }, "zs-value");
        item.style.setProperty("--cat", colorFor(cat));
        item.setAttribute("aria-pressed", String(inNode));
        if (holder && holder.id !== node.id) {
          item.disabled = true;
          item.title = "Already in another node";
        }
        list.append(item);
      }
      row.append(name, list);
      values.append(row);
    });

    const others = scratch.nodes.filter((other) => other.id !== node.id);
    const linkForm = el("div", "zs-link-form");
    if (others.length) {
      const type = dropdown(Object.entries(RELATIONS).map(([key, relation]) => [key, relation.label]), "zs-link-type", "This node is");
      const target = dropdown(others.map((other) => [String(other.id), describe(other)]), "zs-link-target", "Other node");
      linkForm.append(el("span", "", "This node is"), type, target, button("Add link", { act: "link", key: "link" }, "pz-secondary zs-small"));
    } else {
      linkForm.append(el("span", "zs-muted", "Add another node to link the two."));
    }

    const links = scratch.links.filter((link) => link.from === node.id || link.to === node.id);
    const linkList = el("ul", "zs-link-list");
    for (const link of links) {
      const other = nodeById(link.from === node.id ? link.to : link.from);
      const relation = RELATIONS[link.type];
      const text = link.from === node.id || !relation.directed
        ? `This node is ${relation.label} ${describe(other)}`
        : `${describe(other)} is ${relation.label} this node`;
      const item = el("li", "", text);
      item.append(button("Remove", { act: "unlink", link: link.id, key: `u${link.id}` }, "zs-text-button"));
      linkList.append(item);
    }

    const placeRow = el("div", "zs-place");
    placeRow.append(el("span", "", "Place in"));
    for (let house = 0; house < houses; house++) {
      const item = button(`House ${house + 1}`, { act: "place", house, key: `p${house}` }, "pz-secondary zs-small");
      item.disabled = !node.items.length || Boolean(state().solved);
      placeRow.append(item);
    }

    panel.replaceChildren(head, values, linkForm, ...(links.length ? [linkList] : []), placeRow);
    if (focusKey) panel.querySelector(`[data-key="${focusKey}"]`)?.focus();
  }

  function render() {
    if (!pad()) return;
    renderNodes();
    renderLinks();
    renderPanel();
  }

  function mount() {
    for (const element of elements.values()) element.remove();
    elements.clear();
    selected = null;
    say("");
    render();
  }

  // ---- Small DOM helpers ----

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(text, data, className) {
    const node = el("button", className, text);
    node.type = "button";
    for (const [key, value] of Object.entries(data)) node.dataset[key] = String(value);
    return node;
  }

  function dropdown(options, name, label) {
    const node = document.createElement("select");
    node.dataset.key = name;
    node.dataset[name === "zs-link-type" ? "linkType" : "linkTarget"] = "";
    node.setAttribute("aria-label", label);
    for (const [value, text] of options) node.append(Object.assign(document.createElement("option"), { value, textContent: text }));
    return node;
  }

  // ---- Events ----

  section.addEventListener("click", (event) => {
    if (event.target.closest("[data-scratch-add]")) return addNode();
    if (event.target.closest("[data-scratch-clear]")) return clearAll();
    const target = event.target.closest("button");
    if (!target || !panel.contains(target) || selected === null) return;
    const node = nodeById(selected);
    if (!node) return;
    if (target.dataset.cat !== undefined) {
      const result = toggleValue(pad(), node.id, Number(target.dataset.cat), Number(target.dataset.value));
      say(result.ok ? "" : result.reason);
      if (result.ok) changed();
      return;
    }
    const act = target.dataset.act;
    if (act === "delete") deleteNode(node.id);
    else if (act === "link") {
      const type = panel.querySelector("[data-link-type]").value;
      const to = Number(panel.querySelector("[data-link-target]").value);
      const result = addLink(pad(), node.id, to, type);
      say(result.ok ? "Link added." : result.reason);
      if (result.ok) changed();
    } else if (act === "unlink") {
      const scratch = pad();
      scratch.links = scratch.links.filter((link) => link.id !== Number(target.dataset.link));
      say("Link removed.");
      changed();
    } else if (act === "place") {
      const house = Number(target.dataset.house);
      placeAll(node.items, house);
      say(`Placed ${describe(node)} in house ${house + 1}.`);
    }
  });

  layer.addEventListener("pointerdown", (event) => {
    const element = event.target.closest("[data-node]");
    if (!element || event.button !== 0) return;
    const node = nodeById(Number(element.dataset.node));
    if (!node) return;
    const [ox, oy] = shownAt(node);
    drag = { node, element, x: event.clientX, y: event.clientY, ox, oy, rect: canvas.getBoundingClientRect(), moved: false };
    try { element.setPointerCapture(event.pointerId); } catch { /* Dragging still follows the pointer over the canvas. */ }
  });

  layer.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    drag.element.classList.add("is-dragging");
    const hw = drag.element.offsetWidth / 2 / drag.rect.width, hh = drag.element.offsetHeight / 2 / drag.rect.height;
    drag.node.x = clamp(drag.ox + dx / drag.rect.width, hw, 1 - hw);
    drag.node.y = clamp(drag.oy + dy / drag.rect.height, hh, 1 - hh);
    drag.element.style.left = `${drag.node.x * 100}%`;
    drag.element.style.top = `${drag.node.y * 100}%`;
    renderLinks();
  });

  const endDrag = () => {
    if (!drag) return;
    const { node, element, moved } = drag;
    drag = null;
    element.classList.remove("is-dragging");
    if (moved) save();
    else select(node.id);
  };
  layer.addEventListener("pointerup", endDrag);
  layer.addEventListener("pointercancel", () => { if (drag) { drag.element.classList.remove("is-dragging"); drag = null; save(); } });

  layer.addEventListener("keydown", (event) => {
    const element = event.target.closest("[data-node]");
    if (!element) return;
    const node = nodeById(Number(element.dataset.node));
    if (!node) return;
    const step = event.shiftKey ? STEP * 3 : STEP;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      node.x = clamp(node.x + moves[event.key][0], 0.06, 0.94);
      node.y = clamp(node.y + moves[event.key][1], 0.08, 0.92);
      changed();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select(node.id);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteNode(node.id);
    }
  });

  try { new ResizeObserver(() => { if (pad()) { renderNodes(); renderLinks(); } }).observe(canvas); } catch { /* Links redraw on the next change. */ }

  return { mount, render };
}
