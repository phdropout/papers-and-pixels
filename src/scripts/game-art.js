// Small drawings of each game for the homepage. Each returns an SVG string
// on a 64×64 canvas. Colors come from CSS classes (see home.css), so the
// drawings follow the light and dark themes.

const S = 64;
const svg = (body) =>
  `<svg class="game-art" viewBox="0 0 ${S} ${S}" aria-hidden="true" focusable="false">${body}</svg>`;

// A square grid of n×n cells inside a 56px frame.
function frame(n, { pad = 4 } = {}) {
  const size = (S - pad * 2) / n;
  const at = (row, col) => ({ x: pad + col * size, y: pad + row * size, size });
  let lines = "";
  for (let i = 1; i < n; i++) {
    const p = pad + i * size;
    lines += `<path class="ga-thin" d="M${p} ${pad}V${S - pad}M${pad} ${p}H${S - pad}"/>`;
  }
  const box = `<rect class="ga-bg" x="${pad}" y="${pad}" width="${S - pad * 2}" height="${S - pad * 2}"/>`;
  const edge = `<rect class="ga-line" x="${pad}" y="${pad}" width="${S - pad * 2}" height="${S - pad * 2}"/>`;
  return { at, size, box, lines, edge };
}

const text = (x, y, value, cls = "ga-text", size = 11) =>
  `<text class="${cls}" x="${x}" y="${y}" font-size="${size}">${value}</text>`;

const cellText = (cell, value, cls, size) => text(cell.x + cell.size / 2, cell.y + cell.size / 2 + 0.5, value, cls, size);

const star = (cx, cy, r) => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 ? r * 0.45 : r;
    return `${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`;
  });
  return `<polygon class="ga-ink" points="${points.join(" ")}"/>`;
};

export const gameArt = {
  sudoku() {
    const g = frame(3);
    const digits = ["5", "3", "", "6", "", "1", "", "9", "8"];
    let body = g.box + `<rect class="ga-hi" x="${g.at(1, 1).x}" y="${g.at(1, 1).y}" width="${g.size}" height="${g.size}"/>`;
    body += g.lines + g.edge;
    digits.forEach((d, i) => { if (d) body += cellText(g.at(Math.floor(i / 3), i % 3), d, "ga-text", 12); });
    body += cellText(g.at(1, 1), "4", "ga-text ga-on-hi", 12);
    return svg(body);
  },

  "star-battle"() {
    const g = frame(5);
    const region = new Set([0, 1, 5, 6, 10, 13, 14, 18, 19, 24]);
    let body = g.box;
    region.forEach((i) => { const c = g.at(Math.floor(i / 5), i % 5); body += `<rect class="ga-soft" x="${c.x}" y="${c.y}" width="${c.size}" height="${c.size}"/>`; });
    body += g.lines + g.edge;
    for (const i of [1, 8, 15, 22]) { const c = g.at(Math.floor(i / 5), i % 5); body += star(c.x + c.size / 2, c.y + c.size / 2, 4.6); }
    return svg(body);
  },

  "binary-puzzle"() {
    const g = frame(4);
    const layout = ["1", "0", "", "1", "", "1", "1", "0", "0", "", "0", "1", "1", "0", "", ""];
    let body = g.box + g.lines + g.edge;
    layout.forEach((m, i) => {
      if (!m) return;
      const c = g.at(Math.floor(i / 4), i % 4);
      const cx = c.x + c.size / 2, cy = c.y + c.size / 2;
      body += m === "1"
        ? `<circle class="ga-ink" cx="${cx}" cy="${cy}" r="4.4"/>`
        : `<circle class="ga-ring" cx="${cx}" cy="${cy}" r="3.8"/>`;
    });
    return svg(body);
  },

  nonogram() {
    const g = frame(5);
    const picture = ["01010", "11111", "11111", "01110", "00100"].join("");
    let body = g.box;
    [...picture].forEach((v, i) => { if (v === "1") { const c = g.at(Math.floor(i / 5), i % 5); body += `<rect class="ga-ink" x="${c.x}" y="${c.y}" width="${c.size}" height="${c.size}"/>`; } });
    const hi = g.at(1, 0);
    body += `<rect class="ga-hi" x="${hi.x}" y="${hi.y}" width="${hi.size}" height="${hi.size}"/>`;
    body += g.lines + g.edge;
    return svg(body);
  },

  kakuro() {
    const g = frame(3);
    let body = g.box;
    const clue = (row, col, right, down) => {
      const c = g.at(row, col);
      let out = `<rect class="ga-ink" x="${c.x}" y="${c.y}" width="${c.size}" height="${c.size}"/>`;
      out += `<path class="ga-thin-light" d="M${c.x} ${c.y}L${c.x + c.size} ${c.y + c.size}"/>`;
      if (right) out += text(c.x + c.size * 0.7, c.y + c.size * 0.32, right, "ga-text ga-on-ink", 6.5);
      if (down) out += text(c.x + c.size * 0.3, c.y + c.size * 0.74, down, "ga-text ga-on-ink", 6.5);
      return out;
    };
    body += clue(0, 0, "", "") + clue(0, 1, "", "17") + clue(0, 2, "", "8") + clue(1, 0, "16", "") + clue(2, 0, "9", "");
    body += `<rect class="ga-hi" x="${g.at(2, 2).x}" y="${g.at(2, 2).y}" width="${g.size}" height="${g.size}"/>`;
    body += g.lines + g.edge;
    body += cellText(g.at(1, 1), "9", "ga-text", 12) + cellText(g.at(1, 2), "7", "ga-text", 12) + cellText(g.at(2, 1), "8", "ga-text", 12) + cellText(g.at(2, 2), "1", "ga-text ga-on-hi", 12);
    return svg(body);
  },

  calcudoku() {
    const g = frame(3);
    let body = g.box + `<rect class="ga-hi" x="${g.at(0, 2).x}" y="${g.at(0, 2).y}" width="${g.size}" height="${g.size * 2}"/>` + g.lines;
    const p = (row, col) => [4 + col * g.size, 4 + row * g.size];
    const seg = (a, b) => `M${p(...a).join(" ")}L${p(...b).join(" ")}`;
    body += `<path class="ga-line" d="${seg([1, 0], [1, 2])}${seg([0, 2], [3, 2])}${seg([2, 0], [2, 2])}${seg([2, 2], [2, 3])}"/>`;
    body += g.edge;
    const label = (row, col, value, cls = "ga-label") => text(4 + col * g.size + 2, 4 + row * g.size + 5.5, value, cls, 5.8);
    body += label(0, 0, "4+") + label(0, 2, "2÷", "ga-label ga-on-hi") + label(1, 0, "6×") + label(2, 0, "5+") + label(2, 2, "3");
    body += cellText(g.at(0, 0), "1", "ga-text", 11) + cellText(g.at(0, 1), "3", "ga-text", 11) + cellText(g.at(0, 2), "2", "ga-text ga-on-hi", 11) + cellText(g.at(1, 2), "1", "ga-text ga-on-hi", 11);
    return svg(body);
  },

  bridges() {
    // A small, valid layout: bridges run only across or down, and each number
    // matches its bridges (one double bridge across the top).
    const islands = [[12, 14, "3"], [52, 14, "3"], [12, 50, "2"], [32, 50, "2"], [52, 50, "2"]];
    let body = `<rect class="ga-bg" x="4" y="4" width="56" height="56" rx="6"/>`;
    body += `<path class="ga-line" d="M18 12.4H46M18 15.6H46M12 20V44M52 20V44M18 50H26M38 50H46"/>`;
    for (const [x, y, n] of islands) body += `<circle class="${n === "3" ? "ga-hi-ring" : "ga-ring-solid"}" cx="${x}" cy="${y}" r="6"/>` + text(x, y + 0.5, n, `ga-text${n === "3" ? " ga-on-hi" : ""}`, 8);
    return svg(body);
  },


  "light-up"() {
    const g = frame(5);
    let body = g.box;
    for (const i of [5, 6, 8, 9, 2, 12, 17, 22]) { const c = g.at(Math.floor(i / 5), i % 5); body += `<rect class="ga-soft" x="${c.x}" y="${c.y}" width="${c.size}" height="${c.size}"/>`; }
    const black = [[1, 2], [3, 0], [3, 3]];
    body += g.lines;
    for (const [r, c] of black) { const cell = g.at(r, c); body += `<rect class="ga-ink" x="${cell.x}" y="${cell.y}" width="${cell.size}" height="${cell.size}"/>`; }
    body += cellText(g.at(1, 2), "1", "ga-text ga-on-ink", 7.5);
    const bulb = g.at(1, 1);
    body += `<circle class="ga-hi" cx="${bulb.x + bulb.size / 2}" cy="${bulb.y + bulb.size / 2}" r="4.2"/><circle class="ga-ring" cx="${bulb.x + bulb.size / 2}" cy="${bulb.y + bulb.size / 2}" r="4.2"/>`;
    const bulb2 = g.at(4, 2);
    body += `<circle class="ga-hi" cx="${bulb2.x + bulb2.size / 2}" cy="${bulb2.y + bulb2.size / 2}" r="4.2"/><circle class="ga-ring" cx="${bulb2.x + bulb2.size / 2}" cy="${bulb2.y + bulb2.size / 2}" r="4.2"/>`;
    body += g.edge;
    return svg(body);
  },

  mines() {
    const g = frame(5);
    const open = { 0: "", 1: "1", 5: "1", 6: "2", 10: "1", 2: "1", 7: "", 11: "2", 12: "1", 15: "", 16: "1" };
    let body = g.box;
    for (let i = 0; i < 25; i++) {
      if (i in open) continue;
      const c = g.at(Math.floor(i / 5), i % 5);
      body += `<rect class="ga-closed" x="${c.x}" y="${c.y}" width="${c.size}" height="${c.size}"/>`;
    }
    body += g.lines;
    for (const [i, v] of Object.entries(open)) if (v) body += cellText(g.at(Math.floor(i / 5), i % 5), v, "ga-text", 8);
    const f = g.at(1, 3);
    body += `<path class="ga-ink" d="M${f.x + 4.5} ${f.y + 3}V${f.y + f.size - 2.5}" stroke-width="1.4"/><path class="ga-hi" d="M${f.x + 5} ${f.y + 3}L${f.x + 10} ${f.y + 5.2}L${f.x + 5} ${f.y + 7.4}Z"/>`;
    body += g.edge;
    return svg(body);
  },

  "sliding-puzzle"() {
    const order = [1, 2, 3, 4, 6, 0, 7, 5, 8];
    const size = 17.33, gap = 2.3;
    let body = `<rect class="ga-closed" x="4" y="4" width="56" height="56" rx="6"/>`;
    order.forEach((n, i) => {
      if (!n) return;
      const x = 4 + gap / 2 + (i % 3) * (size + gap / 3), y = 4 + gap / 2 + Math.floor(i / 3) * (size + gap / 3);
      const cls = n === 5 ? "ga-hi" : "ga-bg";
      body += `<rect class="${cls} ga-tile" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(size - gap / 2).toFixed(1)}" height="${(size - gap / 2).toFixed(1)}" rx="3"/>`;
      body += text(x + size / 2 - gap / 4, y + size / 2 - gap / 4 + 0.5, String(n), `ga-text${n === 5 ? " ga-on-hi" : ""}`, 9.5);
    });
    return svg(body);
  },

  zebra() {
    let body = `<path class="ga-thin" d="M4 52H60"/>`;
    const houses = [[6, "ga-bg"], [24, "ga-hi"], [42, "ga-bg"]];
    houses.forEach(([x, cls], i) => {
      body += `<path class="${cls} ga-tile" d="M${x} 52V30L${x + 8} 21L${x + 16} 30V52Z"/>`;
      body += `<rect class="ga-ink" x="${x + 5.5}" y="42" width="5" height="10" rx="1"/>`;
      body += text(x + 8, 34.5, String(i + 1), `ga-text${cls === "ga-hi" ? " ga-on-hi" : ""}`, 7.5);
    });
    body += `<path class="ga-line" d="M14 13C22 7 30 7 32 13M32 13C34 7 42 7 50 13" stroke-dasharray="2 2.5"/>`;
    return svg(body);
  },

  "merge-tiles"() {
    // Two 2s ready to merge, above an 8 and a saffron 16.
    const tiles = [[5, 5, "2", "ga-bg"], [33, 5, "2", "ga-bg"], [5, 33, "8", "ga-soft"], [33, 33, "16", "ga-hi"]];
    let body = `<rect class="ga-closed" x="2" y="2" width="60" height="60" rx="8"/>`;
    for (const [x, y, n, cls] of tiles) {
      body += `<rect class="${cls} ga-tile" x="${x}" y="${y}" width="26" height="26" rx="5"/>`;
      body += text(x + 13, y + 13.5, n, `ga-text${cls === "ga-hi" ? " ga-on-hi" : ""}`, n.length > 1 ? 11 : 13);
    }
    return svg(body);
  },

  "flip-grid"() {
    const lit = new Set([1, 4, 5, 6, 9, 15]);
    let body = "";
    for (let i = 0; i < 16; i++) {
      const x = 5 + (i % 4) * 14, y = 5 + Math.floor(i / 4) * 14;
      body += `<rect class="${lit.has(i) ? "ga-hi ga-tile" : "ga-bg ga-tile"}" x="${x}" y="${y}" width="12" height="12" rx="3"/>`;
    }
    return svg(body);
  },
};

/** @param {string} id */
export function artFor(id) {
  const draw = /** @type {Record<string, () => string>} */ (gameArt)[id];
  return draw ? draw() : "";
}
