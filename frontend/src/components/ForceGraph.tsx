import { useEffect, useRef, useState } from "react";
import { drag } from "d3-drag";
import { forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { select } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { shortAddress, formatNumber } from "../lib/format";
import type { TraceGraph, TraceNode } from "../lib/types";
import { CATEGORY_COLOR } from "./ui";

interface GNode extends SimulationNodeDatum, TraceNode {
  id: string;
}

interface GLink extends SimulationLinkDatum<GNode> {
  value: number;
  txCount: number;
}


function labelOf(node: TraceNode): string {
  if (node.address === "coinbase") return "Mining reward";
  return node.entity ?? node.label ?? shortAddress(node.address, 6, 4);
}

export interface Emphasis {
  nodes: Set<string>;
  edges: Set<string>;
}

export function ForceGraph({
  graph,
  selected,
  onSelect,
  roots,
  emphasis,
}: {
  graph: TraceGraph;
  selected: string | null;
  onSelect: (node: TraceNode | null) => void;
  roots?: Set<string>;
  emphasis?: Emphasis | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const rootsRef = useRef(roots);
  rootsRef.current = roots;
  const holder = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 640 });
  const [tip, setTip] = useState<{ x: number; y: number; lines: string[] } | null>(null);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.clientWidth / 40) * 40;
      const h = Math.round(el.clientHeight / 40) * 40;
      if (w > 0 && h > 0) setSize((current) => (current.w === w && current.h === h ? current : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const WIDTH = size.w;
    const HEIGHT = size.h;
    const svg = select(svgEl);
    svg.selectAll("*").remove();

    const isRoot = (n: TraceNode) => (rootsRef.current ? rootsRef.current.has(n.address) : n.depth === 0);
    const nodes: GNode[] = graph.nodes.map((n) => ({ ...n, id: n.address }));
    if (graph.edges.some((e) => e.source === "coinbase") && !nodes.some((n) => n.id === "coinbase")) {
      nodes.push({ id: "coinbase", address: "coinbase", depth: 1, entity: null, category: null, label: null });
    }
    const known = new Set(nodes.map((n) => n.id));
    const links: GLink[] = graph.edges
      .filter((e) => known.has(e.source) && known.has(e.target))
      .map((e) => ({ source: e.source, target: e.target, value: Number(e.value), txCount: e.tx_count }));
    const maxValue = Math.max(...links.map((l) => l.value), 1e-9);

    svg
      .append("defs")
      .append("marker")
      .attr("id", "arrow")
      .attr("viewBox", "0 0 10 10")
      .attr("refX", 10)
      .attr("refY", 5)
      .attr("markerUnits", "userSpaceOnUse")
      .attr("markerWidth", 9)
      .attr("markerHeight", 9)
      .attr("orient", "auto")
      .append("path")
      .attr("d", "M0,0 L10,5 L0,10 z")
      .attr("fill", "#4a5568");

    const layer = svg.append("g");
    const ringLayer = layer.append("g");
    const linkSel = layer
      .append("g")
      .selectAll<SVGLineElement, GLink>("line")
      .data(links)
      .join("line")
      .attr("stroke", "#3b4452")
      .attr("data-w", (d) => 1 + 3.5 * Math.sqrt(d.value / maxValue))
      .attr("stroke-width", (d) => 1 + 3.5 * Math.sqrt(d.value / maxValue))
      .attr("marker-end", "url(#arrow)")
      .style("cursor", "default");

    const nodeSel = layer
      .append("g")
      .selectAll<SVGGElement, GNode>("g")
      .data(nodes)
      .join("g")
      .style("cursor", "pointer");

    nodeSel
      .append("circle")
      .attr("r", (d) => (isRoot(d) ? 18 : 12))
      .attr("fill", (d) => (d.address === "coinbase" ? "#0ecb81" : CATEGORY_COLOR[d.category ?? "unknown"]))
      .attr("stroke", "#0b0e11")
      .attr("stroke-width", 2.5);
    nodeSel
      .append("text")
      .text((d) => labelOf(d))
      .attr("y", (d) => (isRoot(d) ? 34 : 27))
      .attr("text-anchor", "middle")
      .attr("font-size", 12)
      .attr("fill", "#e6e8ec")
      .attr("opacity", (d) => (d.entity || isRoot(d) ? 1 : 0.7))
      .attr("paint-order", "stroke")
      .attr("stroke", "#0b0e11")
      .attr("stroke-width", 3)
      .style("pointer-events", "none");

    const maxDepth = Math.max(1, ...nodes.map((n) => n.depth));
    const ringStep = Math.min(150, (Math.min(WIDTH, HEIGHT) / 2 - 50) / maxDepth);
    for (let d = 1; d <= maxDepth; d++) {
      ringLayer.append("circle").attr("cx", WIDTH / 2).attr("cy", HEIGHT / 2).attr("r", ringStep * d).attr("fill", "none").attr("stroke", "#1b222c").attr("stroke-dasharray", "2 6");
    }

    const sim = forceSimulation<GNode>(nodes)
      .force("link", forceLink<GNode, GLink>(links).id((d) => d.id).distance(ringStep * 0.9).strength(0.25))
      .force("charge", forceManyBody().strength(-260))
      .force("radial", forceRadial<GNode>((d) => d.depth * ringStep, WIDTH / 2, HEIGHT / 2).strength(0.9))
      .force("collide", forceCollide(30))
      .on("tick", () => {
        linkSel
          .attr("x1", (d) => shorten(d, "x1"))
          .attr("y1", (d) => shorten(d, "y1"))
          .attr("x2", (d) => shorten(d, "x2"))
          .attr("y2", (d) => shorten(d, "y2"));
        nodeSel.attr("transform", (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
      });

    function shorten(link: GLink, key: "x1" | "y1" | "x2" | "y2"): number {
      const s = link.source as GNode;
      const t = link.target as GNode;
      const dx = (t.x ?? 0) - (s.x ?? 0);
      const dy = (t.y ?? 0) - (s.y ?? 0);
      const len = Math.hypot(dx, dy) || 1;
      const sr = isRoot(s) ? 18 : 12;
      const tr = (isRoot(t) ? 18 : 12) + 3;
      if (key === "x1") return (s.x ?? 0) + (dx / len) * sr;
      if (key === "y1") return (s.y ?? 0) + (dy / len) * sr;
      if (key === "x2") return (t.x ?? 0) - (dx / len) * tr;
      return (t.y ?? 0) - (dy / len) * tr;
    }

    nodeSel.call(
      drag<SVGGElement, GNode>()
        .on("start", (event, d) => {
          if (!event.active) sim.alphaTarget(0.25).restart();
          d.fx = d.x;
          d.fy = d.y;
        })
        .on("drag", (event, d) => {
          d.fx = event.x;
          d.fy = event.y;
        })
        .on("end", (event, d) => {
          if (!event.active) sim.alphaTarget(0);
          d.fx = null;
          d.fy = null;
        }),
    );

    nodeSel
      .on("click", (event, d) => {
        event.stopPropagation();
        selectRef.current(d);
      })
      .on("mousemove", (event: MouseEvent, d) => {
        const box = svgEl.getBoundingClientRect();
        setTip({ x: event.clientX - box.left, y: event.clientY - box.top, lines: [labelOf(d), d.address === "coinbase" ? "Newly mined coins" : d.address, d.category ? `${d.category} · step ${d.depth}` : `step ${d.depth}`] });
      })
      .on("mouseleave", () => setTip(null));

    linkSel
      .on("mousemove", (event: MouseEvent, d) => {
        const box = svgEl.getBoundingClientRect();
        const s = d.source as GNode;
        const t = d.target as GNode;
        setTip({ x: event.clientX - box.left, y: event.clientY - box.top, lines: [`${labelOf(s)} → ${labelOf(t)}`, `${formatNumber(d.value, 8)} · ${d.txCount} transaction${d.txCount === 1 ? "" : "s"}`] });
      })
      .on("mouseleave", () => setTip(null));

    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.25, 4])
      .on("zoom", (event) => layer.attr("transform", event.transform.toString()));
    zoomRef.current = behavior;
    svg.call(behavior).on("dblclick.zoom", null);
    svg.on("click", () => selectRef.current(null));

    sim.on("end.fit", () => fit());

    function fit() {
      const xs = nodes.map((n) => n.x ?? 0);
      const ys = nodes.map((n) => n.y ?? 0);
      const minX = Math.min(...xs) - 70;
      const maxX = Math.max(...xs) + 70;
      const minY = Math.min(...ys) - 50;
      const maxY = Math.max(...ys) + 60;
      const scale = Math.min(1.7, Math.min(WIDTH / (maxX - minX), HEIGHT / (maxY - minY)));
      const tx = WIDTH / 2 - ((minX + maxX) / 2) * scale;
      const ty = HEIGHT / 2 - ((minY + maxY) / 2) * scale;
      svg.transition().duration(450).call(behavior.transform, zoomIdentity.translate(tx, ty).scale(scale));
    }

    return () => {
      sim.stop();
      svg.on(".zoom", null);
    };
  }, [graph, size]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = select(svgEl);
    const neighbors = new Set<string>();
    if (selected) {
      neighbors.add(selected);
      graph.edges.forEach((e) => {
        if (e.source === selected) neighbors.add(e.target);
        if (e.target === selected) neighbors.add(e.source);
      });
    }
    const marked = emphasis && emphasis.nodes.size > 0 ? emphasis : null;
    svg.selectAll<SVGGElement, GNode>("g > g > g").style("opacity", (d) => {
      if (selected) return neighbors.has(d.id) ? 1 : 0.25;
      if (marked) return marked.nodes.has(d.id) ? 1 : 0.3;
      return 1;
    });
    svg.selectAll<SVGCircleElement, GNode>("g > g > g > circle").attr("stroke", (d) => {
      if (d.id === selected) return "#ffffff";
      if (marked?.nodes.has(d.id)) return "#f0b90b";
      return "#0b0e11";
    });
    svg.selectAll<SVGLineElement, GLink>("g > g > line").each(function (d) {
      const sourceId = (d.source as GNode).id;
      const targetId = (d.target as GNode).id;
      const base = Number(this.getAttribute("data-w") ?? 1);
      const onPath = marked?.edges.has(`${sourceId}->${targetId}`) ?? false;
      let opacity = 1;
      if (selected) opacity = sourceId === selected || targetId === selected ? 1 : 0.12;
      else if (marked) opacity = onPath ? 1 : 0.15;
      select(this)
        .style("opacity", opacity)
        .attr("stroke", onPath ? "#f0b90b" : "#3b4452")
        .attr("stroke-width", onPath ? base + 1.5 : base);
    });
  }, [selected, graph, emphasis]);

  function zoomBy(factor: number) {
    if (svgRef.current && zoomRef.current) select(svgRef.current).transition().duration(200).call(zoomRef.current.scaleBy, factor);
  }

  return (
    <div ref={holder} className="relative h-full w-full overflow-hidden rounded-lg border border-line bg-bg">
      <svg ref={svgRef} className="size-full" role="img" aria-label="Counterparty graph" />
      <div className="absolute top-3 right-3 flex flex-col gap-1">
        {[
          { icon: ZoomIn, label: "Zoom in", action: () => zoomBy(1.4) },
          { icon: ZoomOut, label: "Zoom out", action: () => zoomBy(1 / 1.4) },
          { icon: Maximize2, label: "Fit to screen", action: () => svgRef.current && zoomRef.current && select(svgRef.current).transition().duration(300).call(zoomRef.current.transform, zoomIdentity) },
        ].map(({ icon: Icon, label, action }) => (
          <button key={label} onClick={action} aria-label={label} title={label} className="grid size-8 cursor-pointer place-items-center rounded-md border border-line bg-panel text-muted transition hover:text-fg">
            <Icon className="size-4" />
          </button>
        ))}
      </div>
      {tip && (
        <div className="pointer-events-none absolute z-10 max-w-xs -translate-x-1/2 -translate-y-[115%] rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs shadow-lg" style={{ left: tip.x, top: tip.y }}>
          {tip.lines.map((line, i) => (
            <div key={i} className={i === 0 ? "font-medium" : "font-mono break-all text-muted"}>
              {line}
            </div>
          ))}
        </div>
      )}
      <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-muted">Scroll to zoom · drag to pan · drag a node to move it</p>
    </div>
  );
}
