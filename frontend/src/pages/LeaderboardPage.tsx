import { Trophy } from "lucide-react";
import clsx from "clsx";
import { Badge, Card, EmptyState, PageHeader, Skeleton, TableWrap, Td, Th } from "../components/ui";
import { useAuth } from "../lib/auth";
import { formatPercent, formatUsd, trendClass } from "../lib/format";
import { useLeaderboard } from "../lib/queries";

export default function LeaderboardPage() {
  const { user } = useAuth();
  const { data, isLoading } = useLeaderboard();

  return (
    <div className="mx-auto max-w-3xl p-6">
      <PageHeader title="Leaderboard" subtitle="Ranked by total equity: cash plus positions at live prices" />
      <Card>
        {isLoading ? (
          <Skeleton className="m-4 h-64" />
        ) : !data || data.length === 0 ? (
          <EmptyState icon={<Trophy className="size-7" />} title="No traders yet" hint="Place your first order to appear here." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th className="w-16">#</Th>
                <Th>Trader</Th>
                <Th align="right">Equity</Th>
                <Th align="right">Return</Th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => {
                const me = row.username === user?.username;
                return (
                  <tr key={row.rank} className={clsx("border-t border-line", me && "bg-accent-dim/40")}>
                    <Td className="text-muted">{row.rank <= 3 ? ["🥇", "🥈", "🥉"][row.rank - 1] : row.rank}</Td>
                    <Td className="font-medium">
                      {row.username} {me && <Badge tone="accent">you</Badge>}
                    </Td>
                    <Td align="right">{formatUsd(row.equity_usd)}</Td>
                    <Td align="right" className={trendClass(row.return_pct)}>
                      {formatPercent(row.return_pct)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
