import { h, num } from "./dom.js";

const NS = "http://www.w3.org/2000/svg";

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  for (const child of children.flat()) {
    if (child === undefined || child === null) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

function niceTicks(min, max, count) {
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => min + step * i);
}

function dateLabel(date) {
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function lineChart(points, { unit = "" } = {}) {
  const width = 760;
  const height = 280;
  const margin = { top: 12, right: 16, bottom: 28, left: 64 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const times = points.map((p) => p.t.getTime());
  const values = points.map((p) => p.v);
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 4);
  const vMin = ticks[0];
  const vMax = ticks[ticks.length - 1];
  const x = (t) => margin.left + (tMax === tMin ? innerW / 2 : ((t - tMin) / (tMax - tMin)) * innerW);
  const y = (v) => margin.top + innerH - ((v - vMin) / (vMax - vMin)) * innerH;

  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Balance history" });
  const axis = svg("g", { class: "axis" });
  for (const tick of ticks) {
    axis.append(svg("line", { class: "grid-line", x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick) }));
    axis.append(svg("text", { x: margin.left - 8, y: y(tick) + 4, "text-anchor": "end" }, num(tick, 4)));
  }
  const labelIdx = points.length > 1 ? [0, points.length - 1] : [0];
  for (const i of labelIdx) {
    axis.append(
      svg(
        "text",
        { x: x(times[i]), y: height - 8, "text-anchor": i === 0 && points.length > 1 ? "start" : points.length > 1 ? "end" : "middle" },
        dateLabel(points[i].t),
      ),
    );
  }
  root.append(axis);

  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t.getTime())},${y(p.v)}`).join(" ");
  if (points.length > 1) {
    const baseline = margin.top + innerH;
    root.append(svg("path", { class: "area", d: `${d} L${x(tMax)},${baseline} L${x(tMin)},${baseline} Z` }));
  }
  root.append(svg("path", { class: "series", d }));
  const cross = svg("line", { class: "cross", y1: margin.top, y2: margin.top + innerH, visibility: "hidden" });
  const marker = svg("circle", { class: "marker", r: 5, visibility: "hidden" });
  root.append(cross, marker);
  if (points.length === 1) {
    marker.setAttribute("cx", x(times[0]));
    marker.setAttribute("cy", y(values[0]));
    marker.setAttribute("visibility", "visible");
  }

  const tip = h("div", { class: "tooltip", hidden: true });
  const wrap = h("div", { class: "chart" }, root, tip);

  root.addEventListener("pointermove", (event) => {
    const box = root.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(x(times[i]) - px) < Math.abs(x(times[best]) - px)) best = i;
    }
    const cx = x(times[best]);
    const cy = y(values[best]);
    cross.setAttribute("x1", cx);
    cross.setAttribute("x2", cx);
    cross.setAttribute("visibility", "visible");
    marker.setAttribute("cx", cx);
    marker.setAttribute("cy", cy);
    marker.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.style.left = `${(cx / width) * box.width}px`;
    tip.style.top = `${(cy / height) * box.height}px`;
    tip.replaceChildren(
      h("div", { class: "muted" }, dateLabel(points[best].t)),
      h("strong", {}, `${num(values[best], 8)} ${unit}`),
    );
  });
  root.addEventListener("pointerleave", () => {
    tip.hidden = true;
    cross.setAttribute("visibility", "hidden");
    if (points.length > 1) marker.setAttribute("visibility", "hidden");
  });
  return wrap;
}
