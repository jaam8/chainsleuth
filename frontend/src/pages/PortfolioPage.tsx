import { Link } from "react-router-dom";
import { Wallet2 } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, PageHeader, Skeleton, TableWrap, Td, Th } from "../components/ui";
import { formatNumber, formatPercent, formatSigned, formatUsd, toNumber, trendClass } from "../lib/format";
import { usePortfolio } from "../lib/queries";

const COLORS: Record<string, string> = { USD: "#5c6675", BTC: "#f0b90b", ETH: "#5b8cff" };

export default function PortfolioPage() {
  const { data, isLoading } = usePortfolio();

  if (isLoading || !data) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <Skeleton className="h-96" />
      </div>
    );
  }

  const equity = toNumber(data.equity_usd);
  const slices = [
    { key: "USD", value: toNumber(data.usd_balance) },
    ...data.positions.map((p) => ({ key: p.asset as string, value: toNumber(p.value_usd) })),
  ].filter((s) => s.value > 0);
  const positions = data.positions.filter((p) => toNumber(p.amount) > 0);

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title="Portfolio"
        subtitle="Your virtual account, marked to the live market"
        actions={
          <Link to="/trade/BTC">
            <Button variant="primary">Trade</Button>
          </Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs text-muted">Total equity</p>
          <p className="num mt-1 text-3xl font-semibold">{formatUsd(equity)}</p>
          <p className={`num mt-1 text-sm ${trendClass(data.pnl_usd)}`}>
            {formatSigned(data.pnl_usd)} ({formatPercent(data.pnl_pct)})
          </p>
          <p className="mt-1 text-xs text-muted">Started with {formatUsd(data.starting_balance_usd, 0)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted">Cash</p>
          <p className="num mt-1 text-3xl font-semibold">{formatUsd(data.usd_balance)}</p>
          <p className="mt-1 text-xs text-muted">{equity > 0 ? formatPercent((toNumber(data.usd_balance) / equity) * 100, false) : "0%"} of equity</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted">Allocation</p>
          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-panel2">
            {slices.map((s) => (
              <div key={s.key} style={{ width: `${(s.value / equity) * 100}%`, background: COLORS[s.key] ?? "#a78bfa" }} title={`${s.key} ${formatUsd(s.value)}`} />
            ))}
          </div>
          <ul className="mt-3 space-y-1 text-xs">
            {slices.map((s) => (
              <li key={s.key} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-full" style={{ background: COLORS[s.key] ?? "#a78bfa" }} />
                  {s.key}
                </span>
                <span className="num text-muted">{formatPercent((s.value / equity) * 100, false)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Positions" />
        {positions.length === 0 ? (
          <EmptyState
            icon={<Wallet2 className="size-7" />}
            title="You are fully in cash"
            hint="Buy BTC or ETH on the trade screen to open a position."
            action={
              <Link to="/trade/BTC">
                <Button variant="primary">Go to trading</Button>
              </Link>
            }
          />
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
                  <Td className="font-medium">
                    <Link to={`/trade/${p.asset}`} className="hover:text-accent">
                      {p.asset}
                    </Link>
                  </Td>
                  <Td align="right">{formatNumber(p.amount, 8)}</Td>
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
        )}
      </Card>
    </div>
  );
}
