import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useCandles, useOrders, useTicker, useTrades } from "../../lib/queries";
import { formatNumber, formatPrice, toNumber, trendClass } from "../../lib/format";
import type { Asset } from "../../lib/types";
import { Segmented, Skeleton } from "../ui";

export const TIMEFRAMES = [
  { value: 60, label: "1m" },
  { value: 300, label: "5m" },
  { value: 900, label: "15m" },
  { value: 3600, label: "1h" },
  { value: 21600, label: "6h" },
  { value: 86400, label: "1d" },
];

const UP = "#0ecb81";
const DOWN = "#f6465d";

interface Hover {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function PriceChart({ asset }: { asset: Asset }) {
  const [granularity, setGranularity] = useState(3600);
  const { data: candles, isLoading, isError } = useCandles(asset, granularity);
  const { data: ticker } = useTicker(asset);
  const { data: openOrders } = useOrders("open");
  const { data: trades } = useTrades();
  const live = useRef<{ time: number; open: number; high: number; low: number; close: number } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeries = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeries = useRef<ISeriesApi<"Histogram"> | null>(null);
  const lines = useRef<IPriceLine[]>([]);
  const markersApi = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const fitted = useRef("");
  const [hover, setHover] = useState<Hover | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const chart = createChart(container.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8a94a3", fontFamily: "Inter, system-ui, sans-serif", fontSize: 11 },
      grid: { vertLines: { color: "#161c25" }, horzLines: { color: "#161c25" } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#4a5568", labelBackgroundColor: "#232a34" }, horzLine: { color: "#4a5568", labelBackgroundColor: "#232a34" } },
      rightPriceScale: { borderColor: "#232a34", scaleMargins: { top: 0.08, bottom: 0.22 } },
      timeScale: { borderColor: "#232a34", timeVisible: true, secondsVisible: false },
    });
    const candlesApi = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    const volumeApi = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "volume" });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chart.subscribeCrosshairMove((param) => {
      const bar = param.seriesData.get(candlesApi) as { open: number; high: number; low: number; close: number } | undefined;
      const vol = param.seriesData.get(volumeApi) as { value: number } | undefined;
      setHover(bar ? { ...bar, volume: vol?.value ?? 0 } : null);
    });
    chartRef.current = chart;
    candleSeries.current = candlesApi;
    markersApi.current = createSeriesMarkers(candlesApi, []);
    volumeSeries.current = volumeApi;
    return () => {
      markersApi.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  const parsed = useMemo(
    () =>
      (candles ?? []).map((c) => ({
        time: c.time as UTCTimestamp,
        open: toNumber(c.open),
        high: toNumber(c.high),
        low: toNumber(c.low),
        close: toNumber(c.close),
        volume: toNumber(c.volume),
      })),
    [candles],
  );

  useEffect(() => {
    if (!candleSeries.current || !volumeSeries.current || !parsed.length) return;
    candleSeries.current.setData(parsed.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    volumeSeries.current.setData(parsed.map((c) => ({ time: c.time, value: c.volume, color: c.close >= c.open ? "rgba(14,203,129,0.35)" : "rgba(246,70,93,0.35)" })));
    const marker = `${asset}-${granularity}`;
    if (fitted.current !== marker) {
      chartRef.current?.timeScale().fitContent();
      fitted.current = marker;
    }
  }, [parsed, asset, granularity]);

  useEffect(() => {
    const series = candleSeries.current;
    if (!series || !ticker || parsed.length === 0) return;
    const price = toNumber(ticker.price);
    if (price <= 0) return;
    const last = parsed[parsed.length - 1];
    const bucket = Math.floor(Date.now() / 1000 / granularity) * granularity;
    let base: { time: number; open: number; high: number; low: number; close: number };
    if (last.time >= bucket) {
      base = last;
    } else if (live.current && live.current.time === bucket) {
      base = live.current;
    } else {
      base = { time: bucket, open: last.close, high: last.close, low: last.close, close: last.close };
    }
    const bar = { time: base.time as UTCTimestamp, open: base.open, high: Math.max(base.high, price), low: Math.min(base.low, price), close: price };
    live.current = bar;
    series.update(bar);
  }, [ticker, parsed, granularity]);

  useEffect(() => {
    live.current = null;
  }, [asset, granularity]);

  useEffect(() => {
    const series = candleSeries.current;
    if (!series) return;
    lines.current.forEach((line) => series.removePriceLine(line));
    lines.current = (openOrders ?? [])
      .filter((o) => o.asset === asset && o.limit_price)
      .map((o) =>
        series.createPriceLine({
          price: toNumber(o.limit_price),
          color: o.side === "buy" ? UP : DOWN,
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: `${o.side === "buy" ? "Buy" : "Sell"} ${formatNumber(o.quantity, 6)}`,
        }),
      );
  }, [openOrders, asset, parsed.length]);

  useEffect(() => {
    const plugin = markersApi.current;
    if (!plugin) return;
    const first = parsed[0]?.time ?? 0;
    const markers = (trades ?? [])
      .filter((t) => t.asset === asset)
      .map((t) => {
        const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(t.created_at) ? t.created_at : `${t.created_at}Z`;
        const seconds = Math.floor(Date.parse(iso) / 1000);
        return { trade: t, time: (Math.floor(seconds / granularity) * granularity) as UTCTimestamp };
      })
      .filter((m) => Number.isFinite(m.time) && m.time >= first)
      .sort((a, b) => a.time - b.time)
      .map<SeriesMarker<Time>>(({ trade, time }) => {
        const buy = trade.side === "buy";
        return {
          time,
          position: buy ? "belowBar" : "aboveBar",
          shape: buy ? "arrowUp" : "arrowDown",
          color: buy ? UP : DOWN,
          text: `${buy ? "Buy" : "Sell"} ${formatNumber(trade.quantity, 6)} @ ${formatPrice(trade.price)}`,
        };
      });
    plugin.setMarkers(markers);
  }, [trades, asset, granularity, parsed]);

  const last = parsed.at(-1);
  const shown = hover ?? last;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-center gap-3">
          <Segmented items={TIMEFRAMES} value={granularity} onChange={setGranularity} size="sm" />
          <span className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="size-1.5 animate-pulse rounded-full bg-up" />
            Live
          </span>
        </div>
        {shown && (
          <div className="num flex flex-wrap gap-x-3 text-xs text-muted">
            <span>
              O <span className={trendClass(shown.close - shown.open)}>{formatPrice(shown.open)}</span>
            </span>
            <span>
              H <span className={trendClass(shown.close - shown.open)}>{formatPrice(shown.high)}</span>
            </span>
            <span>
              L <span className={trendClass(shown.close - shown.open)}>{formatPrice(shown.low)}</span>
            </span>
            <span>
              C <span className={trendClass(shown.close - shown.open)}>{formatPrice(shown.close)}</span>
            </span>
            <span>
              Vol <span className="text-fg">{formatNumber(shown.volume, 2)}</span>
            </span>
          </div>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={container} className="absolute inset-0" />
        {isLoading && <Skeleton className="absolute inset-3" />}
        {isError && <div className="absolute inset-0 grid place-items-center text-sm text-down">Could not load market data</div>}
      </div>
    </div>
  );
}
