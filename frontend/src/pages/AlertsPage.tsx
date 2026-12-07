import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Bell, CheckCircle2, XCircle } from "lucide-react";
import clsx from "clsx";
import { Button, Card, CardHeader, ChainBadge, EmptyState, EntityBadge, PageHeader, Skeleton, Tabs, TableWrap, Td, Th } from "../components/ui";
import { api } from "../lib/api";
import { formatNumber, shortAddress, timeAgo } from "../lib/format";
import { keys, useAction, useNotifications, useWatches } from "../lib/queries";
import type { Notification } from "../lib/types";

function KindIcon({ kind }: { kind: Notification["kind"] }) {
  if (kind === "order_filled") return <CheckCircle2 className="size-5 text-up" />;
  if (kind === "order_rejected") return <XCircle className="size-5 text-down" />;
  return <Activity className="size-5 text-accent" />;
}

export default function AlertsPage() {
  const [tab, setTab] = useState<"notifications" | "watches">("notifications");
  const notifications = useNotifications();
  const watches = useWatches();

  const readOne = useAction((id: number) => api(`/notifications/${id}/read`, { method: "POST" }), { invalidate: [keys.notifications] });
  const readAll = useAction(() => api("/notifications/read-all", { method: "POST" }), { invalidate: [keys.notifications], success: "All marked as read" });
  const removeWatch = useAction((id: number) => api(`/watches/${id}`, { method: "DELETE" }), { invalidate: [keys.watches], success: "Stopped watching" });

  const items = notifications.data ?? [];
  const unread = items.filter((n) => !n.is_read).length;

  return (
    <div className="mx-auto max-w-3xl p-6">
      <PageHeader
        title="Alerts"
        subtitle="Order updates and wallet movements"
        actions={
          tab === "notifications" && unread > 0 ? (
            <Button onClick={() => readAll.mutate(undefined)} loading={readAll.isPending}>
              Mark all as read
            </Button>
          ) : undefined
        }
      />
      <Card>
        <Tabs
          className="px-2"
          value={tab}
          onChange={setTab}
          items={[
            { value: "notifications", label: "Notifications", count: unread },
            { value: "watches", label: "Watched wallets", count: watches.data?.length },
          ]}
        />
        {tab === "notifications" ? (
          notifications.isLoading ? (
            <Skeleton className="m-4 h-40" />
          ) : items.length === 0 ? (
            <EmptyState icon={<Bell className="size-7" />} title="You are all caught up" hint="Filled orders and big wallet movements will show up here." />
          ) : (
            <ul>
              {items.map((n) => (
                <li key={n.id} className={clsx("flex items-start gap-3 border-b border-line px-4 py-3 last:border-b-0", !n.is_read && "bg-accent-dim/20")}>
                  <KindIcon kind={n.kind} />
                  <div className="min-w-0 flex-1">
                    <p className={clsx("text-sm", !n.is_read && "font-medium")}>{n.message}</p>
                    <p className="mt-0.5 text-xs text-muted">{timeAgo(n.created_at)}</p>
                  </div>
                  {n.wallet_id && (
                    <Link to={`/wallets/${n.wallet_id}`} className="text-xs text-accent hover:underline">
                      Open
                    </Link>
                  )}
                  {!n.is_read && (
                    <Button size="sm" variant="ghost" onClick={() => readOne.mutate(n.id)}>
                      Mark read
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        ) : watches.isLoading ? (
          <Skeleton className="m-4 h-40" />
        ) : (watches.data ?? []).length === 0 ? (
          <EmptyState icon={<Activity className="size-7" />} title="Not watching any wallets" hint="Open a wallet and press “Watch” to get notified about large movements." action={<Link to="/explorer"><Button variant="primary">Find a wallet</Button></Link>} />
        ) : (
          <>
            <CardHeader title="You are notified when the balance changes by at least the threshold" />
            <TableWrap>
              <thead>
                <tr>
                  <Th>Wallet</Th>
                  <Th align="right">Threshold</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {(watches.data ?? []).map((w) => (
                  <tr key={w.id} className="border-t border-line">
                    <Td>
                      <Link to={`/wallets/${w.wallet.id}`} className="flex items-center gap-3">
                        <ChainBadge chain={w.wallet.chain} />
                        <span>
                          <span className="block text-sm">{w.wallet.entity ? <EntityBadge entity={w.wallet.entity} /> : w.wallet.label ?? "Wallet"}</span>
                          <span className="block font-mono text-xs text-muted">{shortAddress(w.wallet.address, 10, 8)} · watching {w.asset}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td align="right">
                      {formatNumber(w.threshold, 8)} {w.asset}
                    </Td>
                    <Td align="right">
                      <Button size="sm" variant="ghost" onClick={() => removeWatch.mutate(w.id)}>
                        Stop
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </>
        )}
      </Card>
    </div>
  );
}
