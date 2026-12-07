import { Link } from "react-router-dom";
import { formatPercent, formatSigned, formatUsd, trendClass } from "../../lib/format";
import { usePortfolio } from "../../lib/queries";
import { Skeleton } from "../ui";

export function PortfolioCard() {
  const { data, isLoading } = usePortfolio();
  return (
    <div className="p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold">Your account</h3>
        <Link to="/portfolio" className="text-xs text-accent hover:underline">
          Details
        </Link>
      </div>
      {isLoading || !data ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-7" />
          <Skeleton className="h-4" />
          <Skeleton className="h-4" />
        </div>
      ) : (
        <>
          <p className="num mt-3 text-2xl font-semibold">{formatUsd(data.equity_usd)}</p>
          <p className={`num text-xs ${trendClass(data.pnl_usd)}`}>
            {formatSigned(data.pnl_usd)} ({formatPercent(data.pnl_pct)}) all time
          </p>
          <dl className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-muted">Cash</dt>
              <dd className="num">{formatUsd(data.usd_balance)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">In positions</dt>
              <dd className="num">{formatUsd(Number(data.equity_usd) - Number(data.usd_balance))}</dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}
