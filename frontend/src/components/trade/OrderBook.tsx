import { useMemo } from "react";
import clsx from "clsx";
import { useBook, useTicker } from "../../lib/queries";
import { formatNumber, formatPrice, toNumber, trendClass } from "../../lib/format";
import type { Asset, BookLevel } from "../../lib/types";
import { Skeleton } from "../ui";

function Row({ level, max, side, onPick }: { level: BookLevel & { total: number }; max: number; side: "ask" | "bid"; onPick: (price: string) => void }) {
  const width = max > 0 ? Math.min(100, (level.total / max) * 100) : 0;
  return (
    <button onClick={() => onPick(level.price)} className="group relative grid w-full cursor-pointer grid-cols-3 px-3 py-[3px] text-xs hover:bg-panel2">
      <span
        className={clsx("absolute inset-y-0 right-0", side === "ask" ? "bg-down/10" : "bg-up/10")}
        style={{ width: `${width}%` }}
      />
      <span className={clsx("num relative text-left", side === "ask" ? "text-down" : "text-up")}>{formatPrice(level.price)}</span>
      <span className="num relative text-right">{formatNumber(level.size, 5)}</span>
      <span className="num relative text-right text-muted">{formatNumber(level.total, 4)}</span>
    </button>
  );
}

function cumulative(levels: BookLevel[]) {
  let sum = 0;
  return levels.map((level) => {
    sum += toNumber(level.size);
    return { ...level, total: sum };
  });
}

export function OrderBook({ asset, onPickPrice }: { asset: Asset; onPickPrice: (price: string) => void }) {
  const { data: book, isLoading } = useBook(asset);
  const { data: ticker } = useTicker(asset);

  const { asks, bids, max } = useMemo(() => {
    if (!book) return { asks: [], bids: [], max: 0 };
    const askRows = cumulative(book.asks);
    const bidRows = cumulative(book.bids);
    return { asks: [...askRows].reverse(), bids: bidRows, max: Math.max(askRows.at(-1)?.total ?? 0, bidRows.at(-1)?.total ?? 0) };
  }, [book]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line px-3 py-2 text-xs font-semibold">Order book</div>
      <div className="grid grid-cols-3 px-3 py-1.5 text-[11px] text-muted">
        <span>Price (USD)</span>
        <span className="text-right">Size ({asset})</span>
        <span className="text-right">Total</span>
      </div>
      {isLoading ? (
        <div className="space-y-1.5 p-3">
          {Array.from({ length: 14 }).map((_, i) => (
            <Skeleton key={i} className="h-4" />
          ))}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-center">
          <div className="flex flex-col justify-end">
            {asks.map((level) => (
              <Row key={level.price} level={level} max={max} side="ask" onPick={onPickPrice} />
            ))}
          </div>
          <div className="my-1 flex items-center justify-between border-y border-line bg-panel2/50 px-3 py-1.5">
            <span className={clsx("num text-base font-semibold", trendClass(ticker?.change_pct))}>{ticker ? formatPrice(ticker.price) : "—"}</span>
            <span className="num text-[11px] text-muted">Spread {book ? formatPrice(book.spread) : "—"}</span>
          </div>
          <div>
            {bids.map((level) => (
              <Row key={level.price} level={level} max={max} side="bid" onPick={onPickPrice} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
