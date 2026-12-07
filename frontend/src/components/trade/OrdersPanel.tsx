import { useState } from "react";
import { Inbox } from "lucide-react";
import { api } from "../../lib/api";
import { formatDateTime, formatNumber, formatPercent, formatSigned, formatUsd, trendClass } from "../../lib/format";
import { keys, useAction, useOrders, usePortfolio, useTrades } from "../../lib/queries";
import type { Order } from "../../lib/types";
import { Badge, Button, EmptyState, Skeleton, Tabs, TableWrap, Td, Th } from "../ui";

type Tab = "open" | "history" | "trades" | "positions";

function SideBadge({ side }: { side: "buy" | "sell" }) {
  return <span className={side === "buy" ? "font-medium text-up" : "font-medium text-down"}>{side === "buy" ? "Buy" : "Sell"}</span>;
}

function StatusBadge({ status }: { status: Order["status"] }) {
  const tone = status === "filled" ? "up" : status === "rejected" ? "down" : status === "open" ? "accent" : "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

export function OrdersPanel() {
  const [tab, setTab] = useState<Tab>("open");
  const openOrders = useOrders("open");
  const allOrders = useOrders();
  const trades = useTrades();
  const portfolio = usePortfolio();

  const cancel = useAction((id: number) => api<Order>(`/trading/orders/${id}`, { method: "DELETE" }), {
    invalidate: [keys.orders(), keys.orders("open")],
    success: "Order cancelled",
  });

  const open = openOrders.data ?? [];
  const history = (allOrders.data ?? []).filter((o) => o.status !== "open");
  const positions = (portfolio.data?.positions ?? []).filter((p) => Number(p.amount) > 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Tabs
        className="px-2"
        value={tab}
        onChange={setTab}
        items={[
          { value: "open", label: "Open orders", count: open.length },
          { value: "history", label: "Order history" },
          { value: "trades", label: "Trades" },
          { value: "positions", label: "Positions", count: positions.length },
        ]}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "open" &&
          (openOrders.isLoading ? (
            <Skeleton className="m-4 h-16" />
          ) : open.length === 0 ? (
            <EmptyState icon={<Inbox className="size-6" />} title="No open orders" hint="Limit orders wait here until the price reaches your level." />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th>Time</Th>
                  <Th>Pair</Th>
                  <Th>Side</Th>
                  <Th align="right">Price</Th>
                  <Th align="right">Amount</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {open.map((o) => (
                  <tr key={o.id} className="border-t border-line">
                    <Td className="text-muted">{formatDateTime(o.created_at)}</Td>
                    <Td>{o.asset}/USD</Td>
                    <Td>
                      <SideBadge side={o.side} />
                    </Td>
                    <Td align="right">{formatUsd(o.limit_price)}</Td>
                    <Td align="right">{formatNumber(o.quantity, 6)}</Td>
                    <Td align="right">
                      <Button size="sm" variant="danger" loading={cancel.isPending && cancel.variables === o.id} onClick={() => cancel.mutate(o.id)}>
                        Cancel
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ))}

        {tab === "history" &&
          (history.length === 0 ? (
            <EmptyState icon={<Inbox className="size-6" />} title="No finished orders yet" />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th>Time</Th>
                  <Th>Pair</Th>
                  <Th>Type</Th>
                  <Th>Side</Th>
                  <Th align="right">Price</Th>
                  <Th align="right">Amount</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {history.map((o) => (
                  <tr key={o.id} className="border-t border-line">
                    <Td className="text-muted">{formatDateTime(o.created_at)}</Td>
                    <Td>{o.asset}/USD</Td>
                    <Td className="capitalize">{o.order_type}</Td>
                    <Td>
                      <SideBadge side={o.side} />
                    </Td>
                    <Td align="right">{formatUsd(o.fill_price ?? o.limit_price)}</Td>
                    <Td align="right">{formatNumber(o.quantity, 6)}</Td>
                    <Td>
                      <StatusBadge status={o.status} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ))}

        {tab === "trades" &&
          ((trades.data ?? []).length === 0 ? (
            <EmptyState icon={<Inbox className="size-6" />} title="No trades yet" hint="Your executed trades will appear here." />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th>Time</Th>
                  <Th>Pair</Th>
                  <Th>Side</Th>
                  <Th align="right">Price</Th>
                  <Th align="right">Amount</Th>
                  <Th align="right">Total</Th>
                </tr>
              </thead>
              <tbody>
                {(trades.data ?? []).map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <Td className="text-muted">{formatDateTime(t.created_at)}</Td>
                    <Td>{t.asset}/USD</Td>
                    <Td>
                      <SideBadge side={t.side} />
                    </Td>
                    <Td align="right">{formatUsd(t.price)}</Td>
                    <Td align="right">{formatNumber(t.quantity, 6)}</Td>
                    <Td align="right">{formatUsd(Number(t.price) * Number(t.quantity))}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ))}

        {tab === "positions" &&
          (positions.length === 0 ? (
            <EmptyState icon={<Inbox className="size-6" />} title="No positions" hint="Buy BTC or ETH to open your first position." />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th>Asset</Th>
                  <Th align="right">Amount</Th>
                  <Th align="right">Avg. entry</Th>
                  <Th align="right">Price</Th>
                  <Th align="right">Value</Th>
                  <Th align="right">PnL</Th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.asset} className="border-t border-line">
                    <Td className="font-medium">{p.asset}</Td>
                    <Td align="right">{formatNumber(p.amount, 6)}</Td>
                    <Td align="right">{p.avg_price ? formatUsd(p.avg_price) : "—"}</Td>
                    <Td align="right">{formatUsd(p.price)}</Td>
                    <Td align="right">{formatUsd(p.value_usd)}</Td>
                    <Td align="right" className={trendClass(p.pnl_usd)}>
                      {formatSigned(p.pnl_usd)} <span className="text-xs">({formatPercent(p.pnl_pct)})</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ))}
      </div>
    </div>
  );
}
