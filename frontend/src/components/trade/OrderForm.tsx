import { useEffect, useState } from "react";
import clsx from "clsx";
import { api } from "../../lib/api";
import { formatNumber, formatPrice, formatUsd, toNumber } from "../../lib/format";
import { keys, useAction, usePortfolio, useTicker } from "../../lib/queries";
import type { Asset, Order, OrderType, Side } from "../../lib/types";
import { Button, Input, Segmented } from "../ui";

const PERCENTS = [25, 50, 75, 100];

function trim(value: number, digits: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return value.toFixed(digits).replace(/\.?0+$/, "");
}

export function OrderForm({ asset, picked }: { asset: Asset; picked: { price: string; key: number } | null }) {
  const { data: ticker } = useTicker(asset);
  const { data: portfolio } = usePortfolio();
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<OrderType>("market");
  const [price, setPrice] = useState("");
  const [driver, setDriver] = useState<"amount" | "total">("amount");
  const [amountStr, setAmountStr] = useState("");
  const [totalStr, setTotalStr] = useState("");

  useEffect(() => {
    if (picked) {
      setType("limit");
      setPrice(String(toNumber(picked.price)));
    }
  }, [picked]);

  useEffect(() => {
    if (type === "limit" && !price && ticker) setPrice(String(toNumber(ticker.price)));
  }, [type, price, ticker]);

  useEffect(() => {
    setAmountStr("");
    setTotalStr("");
    setPrice("");
  }, [asset]);

  const market = toNumber(ticker?.price);
  const px = type === "limit" ? toNumber(price) : market;
  const amountNum = driver === "amount" ? toNumber(amountStr) : px > 0 ? toNumber(totalStr) / px : 0;
  const totalNum = driver === "amount" ? amountNum * px : toNumber(totalStr);
  const amountShown = driver === "amount" ? amountStr : trim(amountNum, 8);
  const totalShown = driver === "total" ? totalStr : trim(totalNum, 2);

  const usd = toNumber(portfolio?.usd_balance);
  const holding = toNumber(portfolio?.positions.find((p) => p.asset === asset)?.amount);
  const available = side === "buy" ? usd : holding;

  let problem = "";
  if (amountNum > 0 && type === "limit" && px <= 0) problem = "Enter a limit price";
  else if (amountNum > 0 && side === "buy" && totalNum > usd + 0.005) problem = "Not enough USD";
  else if (amountNum > 0 && side === "sell" && amountNum > holding + 1e-9) problem = `Not enough ${asset}`;
  const canSubmit = amountNum > 0 && px > 0 && !problem;

  const submit = useAction(
    () =>
      api<Order>("/trading/orders", {
        method: "POST",
        body: {
          asset,
          side,
          order_type: type,
          quantity: amountNum.toFixed(8),
          ...(type === "limit" ? { limit_price: String(px) } : {}),
        },
      }),
    {
      invalidate: [keys.portfolio, keys.orders(), keys.orders("open"), keys.trades, keys.notifications, keys.leaderboard],
      success: (order) =>
        order.status === "filled"
          ? `${side === "buy" ? "Bought" : "Sold"} ${formatNumber(order.quantity, 6)} ${asset} at ${formatUsd(order.fill_price)}`
          : `Limit order placed at ${formatUsd(order.limit_price)}`,
      onSuccess: () => {
        setAmountStr("");
        setTotalStr("");
      },
    },
  );

  function setPercent(percent: number) {
    if (px <= 0) return;
    setDriver("amount");
    if (side === "buy") {
      const spend = usd * (percent / 100) * (percent === 100 ? 0.995 : 1);
      setAmountStr(trim(Math.floor((spend / px) * 1e8) / 1e8, 8));
    } else {
      setAmountStr(trim(Math.floor(holding * (percent / 100) * 1e8) / 1e8, 8));
    }
  }

  const buy = side === "buy";

  return (
    <form
      className="flex h-full flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) submit.mutate(undefined);
      }}
    >
      <div className="grid grid-cols-2 gap-1 p-3 pb-0">
        <button
          type="button"
          onClick={() => setSide("buy")}
          className={clsx("h-9 cursor-pointer rounded-md text-sm font-semibold transition", buy ? "bg-up text-bg" : "bg-panel2 text-muted hover:text-fg")}
        >
          Buy
        </button>
        <button
          type="button"
          onClick={() => setSide("sell")}
          className={clsx("h-9 cursor-pointer rounded-md text-sm font-semibold transition", !buy ? "bg-down text-white" : "bg-panel2 text-muted hover:text-fg")}
        >
          Sell
        </button>
      </div>

      <div className="space-y-3 p-3">
        <Segmented
          items={[
            { value: "market" as OrderType, label: "Market" },
            { value: "limit" as OrderType, label: "Limit" },
          ]}
          value={type}
          onChange={setType}
        />

        <div className="flex items-center justify-between text-xs">
          <span className="text-muted">Available</span>
          <span className="num">{buy ? formatUsd(usd) : `${formatNumber(holding, 6)} ${asset}`}</span>
        </div>

        {type === "limit" ? (
          <Input label="Limit price" type="number" inputMode="decimal" step="any" min="0" value={price} onChange={(e) => setPrice(e.target.value)} suffix="USD" />
        ) : (
          <Input label="Price" value={market ? `≈ ${formatPrice(market)}` : "…"} readOnly suffix="USD" disabled />
        )}

        <Input
          label="Amount"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          placeholder="0.00"
          value={amountShown}
          onChange={(e) => {
            setDriver("amount");
            setAmountStr(e.target.value);
          }}
          suffix={asset}
        />

        <div className="grid grid-cols-4 gap-1.5">
          {PERCENTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPercent(p)}
              disabled={available <= 0}
              className="h-7 cursor-pointer rounded border border-line bg-bg text-xs text-muted transition hover:border-muted/50 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
            >
              {p}%
            </button>
          ))}
        </div>

        <Input
          label="Total"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          placeholder="0.00"
          value={totalShown}
          onChange={(e) => {
            setDriver("total");
            setTotalStr(e.target.value);
          }}
          suffix="USD"
        />

        {type === "limit" && px > 0 && market > 0 && (
          <p className="text-xs text-muted">
            {buy ? "Fills when the price falls to" : "Fills when the price rises to"} <span className="num text-fg">{formatUsd(px)}</span>. Checked every 30 seconds.
          </p>
        )}
        {problem && <p className="text-xs text-down">{problem}</p>}
      </div>

      <div className="mt-auto p-3 pt-0">
        <Button type="submit" variant={buy ? "buy" : "sell"} size="lg" className="w-full" loading={submit.isPending} disabled={!canSubmit}>
          {buy ? "Buy" : "Sell"} {asset}
        </Button>
        <p className="mt-2 text-center text-[11px] text-muted">Virtual funds · no fees</p>
      </div>
    </form>
  );
}
