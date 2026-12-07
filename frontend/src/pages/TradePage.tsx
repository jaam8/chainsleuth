import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import clsx from "clsx";
import { OrderBook } from "../components/trade/OrderBook";
import { OrderForm } from "../components/trade/OrderForm";
import { OrdersPanel } from "../components/trade/OrdersPanel";
import { PortfolioCard } from "../components/trade/PortfolioCard";
import { PriceChart } from "../components/trade/PriceChart";
import { Skeleton } from "../components/ui";
import { formatNumber, formatPercent, formatPrice, trendClass } from "../lib/format";
import { useTicker } from "../lib/queries";
import type { Asset } from "../lib/types";

const PAIRS: Asset[] = ["BTC", "ETH"];

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="num text-sm">{children}</p>
    </div>
  );
}

function MarketHeader({ asset }: { asset: Asset }) {
  const { data: t } = useTicker(asset);
  const previous = useRef<number | null>(null);
  const [flash, setFlash] = useState("");

  useEffect(() => {
    if (!t) return;
    const price = Number(t.price);
    if (previous.current !== null && price !== previous.current) {
      setFlash(price > previous.current ? "flash-up" : "flash-down");
      const timer = setTimeout(() => setFlash(""), 700);
      previous.current = price;
      return () => clearTimeout(timer);
    }
    previous.current = price;
  }, [t]);

  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line px-4 py-3">
      <div className="flex rounded-md border border-line bg-bg p-0.5">
        {PAIRS.map((pair) => (
          <Link
            key={pair}
            to={`/trade/${pair}`}
            className={clsx("rounded px-3 py-1.5 text-sm font-semibold transition", pair === asset ? "bg-panel2 text-fg" : "text-muted hover:text-fg")}
          >
            {pair}/USD
          </Link>
        ))}
      </div>
      {t ? (
        <>
          <div>
            <p className={clsx("num rounded px-1 text-2xl leading-tight font-semibold", trendClass(t.change_pct), flash)}>${formatPrice(t.price)}</p>
          </div>
          <Stat label="24h change">
            <span className={trendClass(t.change_pct)}>{formatPercent(t.change_pct)}</span>
          </Stat>
          <Stat label="24h high">{formatPrice(t.high_24h)}</Stat>
          <Stat label="24h low">{formatPrice(t.low_24h)}</Stat>
          <Stat label={`24h volume (${asset})`}>{formatNumber(t.volume_24h, 2)}</Stat>
        </>
      ) : (
        <Skeleton className="h-9 w-96" />
      )}
    </div>
  );
}

export default function TradePage() {
  const { asset } = useParams();
  const [picked, setPicked] = useState<{ price: string; key: number } | null>(null);
  const upper = asset?.toUpperCase();
  if (upper !== "BTC" && upper !== "ETH") return <Navigate to="/trade/BTC" replace />;
  const current = upper as Asset;

  return (
    <div className="flex min-h-full flex-col">
      <MarketHeader asset={current} />
      <div className="grid flex-1 gap-px bg-line xl:grid-cols-[minmax(0,1fr)_290px_320px] xl:grid-rows-[minmax(420px,1fr)_300px]">
        <div className="h-[460px] bg-panel xl:h-auto">
          <PriceChart asset={current} />
        </div>
        <div className="h-[430px] bg-panel xl:h-auto">
          <OrderBook asset={current} onPickPrice={(price) => setPicked({ price, key: Date.now() })} />
        </div>
        <div className="bg-panel xl:row-span-2">
          <div className="flex h-full flex-col">
            <div className="border-b border-line">
              <OrderForm asset={current} picked={picked} />
            </div>
            <div className="border-t border-line">
              <PortfolioCard />
            </div>
          </div>
        </div>
        <div className="h-[300px] bg-panel xl:col-span-2 xl:h-auto">
          <OrdersPanel />
        </div>
      </div>
    </div>
  );
}
