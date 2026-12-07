import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, createChart, type UTCTimestamp } from "lightweight-charts";
import { toNumber } from "../lib/format";
import type { Snapshot } from "../lib/types";

export function BalanceChart({ snapshots }: { snapshots: Snapshot[] }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    const chart = createChart(container.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8a94a3", fontSize: 11 },
      grid: { vertLines: { color: "#161c25" }, horzLines: { color: "#161c25" } },
      rightPriceScale: { borderColor: "#232a34" },
      timeScale: { borderColor: "#232a34", timeVisible: true },
      crosshair: { vertLine: { labelBackgroundColor: "#232a34" }, horzLine: { labelBackgroundColor: "#232a34" } },
    });
    const series = chart.addSeries(AreaSeries, {
      lineColor: "#f0b90b",
      topColor: "rgba(240,185,11,0.25)",
      bottomColor: "rgba(240,185,11,0)",
      lineWidth: 2,
      priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
    });
    const seen = new Set<number>();
    const points = [...snapshots]
      .reverse()
      .map((s) => ({ time: Math.floor(new Date(s.taken_at).getTime() / 1000) as UTCTimestamp, value: toNumber(s.balance) }))
      .filter((p) => (seen.has(p.time) ? false : (seen.add(p.time), true)));
    series.setData(points);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [snapshots]);

  return <div ref={container} className="h-64 w-full" />;
}
