// Small SVG symbols shared by the puzzle boards. All are decorative: each cell
// carries its own text label.
const SVG_NS = "http://www.w3.org/2000/svg";

function svg(className, children) {
  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("viewBox", "0 0 24 24");
  root.setAttribute("aria-hidden", "true");
  root.setAttribute("class", className);
  for (const [tag, attributes] of children) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) child.setAttribute(name, value);
    root.append(child);
  }
  return root;
}

export const starIcon = () => svg("pz-icon pz-star", [["path", { d: "M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" }]]);
export const markIcon = () => svg("pz-icon pz-mark", [["path", { d: "M8 8l8 8M16 8l-8 8" }]]);
export const dotIcon = () => svg("pz-icon pz-dot", [["circle", { cx: "12", cy: "12", r: "3" }]]);
export const bulbIcon = () => svg("pz-icon pz-bulb", [["path", { d: "M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2V17h5v-1c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" }], ["path", { d: "M10 20h4" }]]);
export const mineIcon = () => svg("pz-icon pz-mine", [["circle", { cx: "12", cy: "12", r: "5.5" }], ["path", { d: "M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" }]]);
export const flagIcon = () => svg("pz-icon pz-flag", [["path", { d: "M6 21V4" }], ["path", { d: "M6 4h11l-2.5 4L17 12H6" }]]);
