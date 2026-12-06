import { h, num, short } from "./dom.js";
import { svg } from "./charts.js";

const CATEGORY_COLOR = {
  founder: "var(--c-founder)",
  exchange: "var(--c-exchange)",
  whale: "var(--c-whale)",
  contract: "var(--c-contract)",
  other: "var(--c-other)",
};

export const LEGEND = [
  ["founder", "Founder"],
  ["exchange", "Exchange"],
  ["whale", "Whale"],
  ["contract", "Contract"],
  ["other", "Other known"],
  ["unknown", "Unlabelled"],
];

function colorOf(node) {
  return CATEGORY_COLOR[node.category] || "var(--c-unknown)";
}

function nodeLabel(node) {
  return node.entity || node.label || short(node.address, 6, 4);
}

function layout(graph, width, height) {
  const cx = width / 2;
  const cy = height / 2;
  const maxDepth = Math.max(1, ...graph.nodes.map((n) => n.depth));
  const step = (Math.min(width, height) / 2 - 56) / maxDepth;
  const byDepth = new Map();
  for (const node of graph.nodes) {
    if (!byDepth.has(node.depth)) byDepth.set(node.depth, []);
    byDepth.get(node.depth).push(node);
  }
  const positions = new Map();
  for (const [depth, nodes] of byDepth) {
    if (depth === 0) {
      for (const node of nodes) positions.set(node.address, { x: cx, y: cy });
      continue;
    }
    nodes.forEach((node, i) => {
      const angle = (i / nodes.length) * Math.PI * 2 + depth * 0.45 - Math.PI / 2;
      positions.set(node.address, { x: cx + Math.cos(angle) * step * depth, y: cy + Math.sin(angle) * step * depth });
    });
  }
  return { positions, step, maxDepth, cx, cy };
}

export function renderGraph(graph, { onSelect }) {
  const width = 1000;
  const height = 620;
  const { positions, step, maxDepth, cx, cy } = layout(graph, width, height);
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Counterparty graph" });
  root.append(
    svg(
      "defs",
      {},
      svg("marker", { id: "arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerUnits: "userSpaceOnUse", markerWidth: 9, markerHeight: 9, orient: "auto-start-reverse" }, svg("path", { d: "M0,0 L10,5 L0,10 z", fill: "#5b5f66" })),
    ),
  );
  for (let d = 1; d <= maxDepth; d++) root.append(svg("circle", { class: "ring", cx, cy, r: step * d }));

  const tip = h("div", { class: "tooltip", hidden: true });
  const box = h("div", { class: "graph-box" }, root, tip);

  const showTip = (event, lines) => {
    const rect = box.getBoundingClientRect();
    tip.hidden = false;
    tip.style.left = `${event.clientX - rect.left}px`;
    tip.style.top = `${event.clientY - rect.top}px`;
    tip.replaceChildren(...lines.map((line, i) => h("div", { class: i ? "muted" : "" }, line)));
  };
  const hideTip = () => {
    tip.hidden = true;
  };

  const maxValue = Math.max(...graph.edges.map((e) => Number(e.value)), 1e-9);
  for (const edge of graph.edges) {
    const a = positions.get(edge.source);
    const b = positions.get(edge.target);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const shrink = 14;
    const weight = 1 + 3.5 * Math.sqrt(Number(edge.value) / maxValue);
    const line = svg("line", {
      class: "edge",
      x1: a.x + (dx / len) * shrink,
      y1: a.y + (dy / len) * shrink,
      x2: b.x - (dx / len) * (shrink + 2),
      y2: b.y - (dy / len) * (shrink + 2),
      "stroke-width": weight.toFixed(2),
      "marker-end": "url(#arrow)",
    });
    line.addEventListener("pointermove", (event) =>
      showTip(event, [`${short(edge.source, 6, 4)} → ${short(edge.target, 6, 4)}`, `${num(edge.value, 8)} · ${edge.tx_count} tx`]),
    );
    line.addEventListener("pointerleave", hideTip);
    root.append(line);
  }

  let selected = null;
  for (const node of graph.nodes) {
    const pos = positions.get(node.address);
    if (!pos) continue;
    const isRoot = node.depth === 0;
    const g = svg(
      "g",
      { class: "node", transform: `translate(${pos.x},${pos.y})`, tabindex: 0, role: "button", "aria-label": nodeLabel(node) },
      svg("circle", { r: isRoot ? 14 : 10, fill: colorOf(node) }),
      svg("text", { y: isRoot ? 28 : 24, "text-anchor": "middle" }, nodeLabel(node)),
    );
    const select = () => {
      if (selected) selected.classList.remove("selected");
      selected = g;
      g.classList.add("selected");
      onSelect(node);
    };
    g.addEventListener("click", select);
    g.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") select();
    });
    g.addEventListener("pointermove", (event) =>
      showTip(event, [nodeLabel(node), node.address, node.category ? `${node.category} · depth ${node.depth}` : `depth ${node.depth}`]),
    );
    g.addEventListener("pointerleave", hideTip);
    root.append(g);
  }
  return box;
}
