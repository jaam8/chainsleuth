import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, BellPlus, FolderPlus, Network, RefreshCw } from "lucide-react";
import { BalanceChart } from "../components/BalanceChart";
import clsx from "clsx";
import { Button, Card, CardHeader, ChainBadge, Segmented, CopyButton, EmptyState, EntityBadge, ErrorState, Input, Modal, Select, Skeleton, TableWrap, Td, Th } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { CHAINS, assetLabel, historyNote, maxHistoryDays, periodsFor, usdPrice } from "../lib/chains";
import { formatDateTime, formatNumber, formatUsd, shortAddress, timeAgo, toNumber } from "../lib/format";
import { keys, useAction, useCases, useSnapshots, useSpot, useTransfers, useWallet } from "../lib/queries";
import type { Transfer, Wallet } from "../lib/types";

function describeTransfer(wallet: Wallet, t: Transfer) {
  const outgoing = Object.hasOwn(t.sources, wallet.address);
  const peers = Object.entries(outgoing ? t.targets : t.sources).filter(([address]) => address !== wallet.address);
  const amount = outgoing ? peers.reduce((sum, [, v]) => sum + toNumber(v), 0) : toNumber(t.targets[wallet.address]);
  return { outgoing, peers: peers.map(([address]) => address), amount };
}

function WatchModal({ wallet, initialAsset, onClose }: { wallet: Wallet; initialAsset: string; onClose: () => void }) {
  const [threshold, setThreshold] = useState("");
  const [asset, setAsset] = useState(initialAsset);
  const symbol = asset;
  const watch = useAction(() => api("/watches", { method: "POST", body: { wallet_id: wallet.id, asset, threshold } }), {
    success: "Watching this wallet. You will be notified about large movements.",
    invalidate: [keys.watches],
    onSuccess: onClose,
  });
  return (
    <Modal open onClose={onClose} title="Watch for movements">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          watch.mutate(undefined);
        }}
      >
        <p className="text-sm text-muted">Get a notification when the balance of the chosen coin changes by at least this amount.</p>
        <Select label="Coin" value={asset} onChange={(e) => setAsset(e.target.value)}>
          {wallet.balances.map((b) => (
            <option key={b.asset} value={b.asset}>
              {assetLabel(wallet.chain, b.asset)}
            </option>
          ))}
        </Select>
        <Input label="Minimum change" type="number" step="any" min="0" value={threshold} onChange={(e) => setThreshold(e.target.value)} suffix={symbol} placeholder="0.5" required autoFocus />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={watch.isPending} disabled={!(toNumber(threshold) > 0)}>
            Start watching
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CaseModal({ wallet, onClose }: { wallet: Wallet; onClose: () => void }) {
  const cases = useCases();
  const [caseId, setCaseId] = useState("");
  const add = useAction(() => api(`/investigations/${caseId}/wallets/${wallet.id}`, { method: "PUT" }), {
    success: "Added to the case",
    invalidate: [keys.cases],
    onSuccess: onClose,
  });
  const items = cases.data ?? [];
  return (
    <Modal open onClose={onClose} title="Add to a case">
      {items.length === 0 ? (
        <EmptyState title="You have no cases yet" hint="Create a case first, then attach wallets to it." action={<Link to="/cases"><Button variant="primary">Go to cases</Button></Link>} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate(undefined);
          }}
        >
          <Select label="Case" value={caseId} onChange={(e) => setCaseId(e.target.value)} required>
            <option value="">Choose a case…</option>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={add.isPending} disabled={!caseId}>
              Add
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function WalletPage() {
  const id = Number(useParams().id);
  const wallet = useWallet(id);
  if (wallet.isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (wallet.isError || !wallet.data) return <ErrorState message="Wallet not found" />;
  return <WalletDetail wallet={wallet.data} refetchWallet={() => wallet.refetch()} />;
}

function WalletDetail({ wallet: w, refetchWallet }: { wallet: Wallet; refetchWallet: () => void }) {
  const [params, setParams] = useSearchParams();
  const requested = params.get("coin");
  const asset = w.balances.some((b) => b.asset === requested) ? (requested as string) : w.native_asset;
  const meta = CHAINS[w.chain];
  const isToken = asset !== w.native_asset;
  const current = w.balances.find((b) => b.asset === asset);

  const requestedDays = Number(params.get("days") ?? 0);
  const days = Math.min(requestedDays, maxHistoryDays(w.chain, asset));
  const periods = periodsFor(w.chain, asset);
  const [visible, setVisible] = useState(25);
  const snapshots = useSnapshots(w.id, asset);
  const transfers = useTransfers(w.id, asset, days);
  const spot = useSpot();
  const [modal, setModal] = useState<"watch" | "case" | null>(null);

  const prices = Object.fromEntries(Object.entries(spot.data ?? {}).map(([k, v]) => [k, toNumber(v)]));
  const price = usdPrice(asset, prices);
  const synced = w.last_synced_at !== null;

  const sync = useAction(() => api(`/wallets/${w.id}/sync`, { method: "POST" }), {
    success: "Refreshing balances…",
    onSuccess: () => {
      setTimeout(() => {
        refetchWallet();
        snapshots.refetch();
        transfers.refetch();
      }, 2500);
    },
  });

  function pick(next: string) {
    const nextParams = new URLSearchParams(params);
    if (next === w.native_asset) nextParams.delete("coin");
    else nextParams.set("coin", next);
    setVisible(25);
    setParams(nextParams, { replace: true });
  }

  function pickPeriod(next: number) {
    const nextParams = new URLSearchParams(params);
    if (next === 0) nextParams.delete("days");
    else nextParams.set("days", String(next));
    setVisible(25);
    setParams(nextParams, { replace: true });
  }

  const traceQuery = [isToken ? `coin=${asset}` : null, days ? `days=${days}` : null].filter(Boolean).join("&");
  const traceLink = `/trace/${w.chain}/${w.address}${traceQuery ? `?${traceQuery}` : ""}`;
  const note = historyNote(w.chain, asset);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <Link to="/explorer" className="text-sm text-muted hover:text-fg">
        ← Explorer
      </Link>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ChainBadge chain={w.chain} />
              <h1 className="text-lg font-semibold">{w.entity ? <EntityBadge entity={w.entity} /> : w.label ?? "Wallet"}</h1>
              {w.entity && w.label && <span className="text-sm text-muted">· {w.label}</span>}
              <span className="text-xs text-muted">{meta.name}</span>
            </div>
            <p className="mt-2 flex items-center gap-1 font-mono text-sm break-all text-muted">
              {w.address}
              <CopyButton value={w.address} />
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={traceLink}>
              <Button>
                <Network className="size-4" /> Trace
              </Button>
            </Link>
            <Button onClick={() => setModal("watch")}>
              <BellPlus className="size-4" /> Watch
            </Button>
            <Button onClick={() => setModal("case")}>
              <FolderPlus className="size-4" /> Add to case
            </Button>
            <Button variant="ghost" loading={sync.isPending} onClick={() => sync.mutate(undefined)} aria-label="Refresh">
              <RefreshCw className="size-4" />
            </Button>
          </div>
        </div>

        {w.balances.length > 1 && (
          <div className="mt-5 grid gap-2 sm:grid-cols-3 lg:grid-cols-5" role="tablist" aria-label="Coin">
            {w.balances.map((b) => {
              const active = b.asset === asset;
              const unit = usdPrice(b.asset, prices);
              return (
                <button
                  key={b.asset}
                  role="tab"
                  aria-selected={active}
                  onClick={() => pick(b.asset)}
                  className={clsx(
                    "cursor-pointer rounded-md border px-3 py-2 text-left transition",
                    active ? "border-accent/60 bg-accent-dim/40" : "border-line bg-bg hover:border-muted/50",
                  )}
                >
                  <span className="flex items-center justify-between text-xs text-muted">
                    <span className={clsx("font-semibold", active ? "text-accent" : "text-fg")}>{b.asset}</span>
                    {b.asset === w.native_asset && <span>native</span>}
                  </span>
                  <span className="num mt-1 block truncate text-sm">{synced ? formatNumber(b.balance, 4) : "…"}</span>
                  <span className="num block text-[11px] text-muted">{synced && unit !== null ? formatUsd(toNumber(b.balance) * unit, 0) : "—"}</span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted">{assetLabel(w.chain, asset)} balance</p>
          {synced ? (
            <>
              <p className="num mt-1 text-2xl font-semibold">
                {formatNumber(current?.balance, 8)} <span className="text-base text-muted">{asset}</span>
              </p>
              {price !== null && <p className="num text-sm text-muted">≈ {formatUsd(toNumber(current?.balance) * price, 0)}</p>}
            </>
          ) : (
            <Skeleton className="mt-2 h-8" />
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">{w.chain === "bnb" ? "Transactions sent" : "Transactions"}</p>
          <p className="num mt-1 text-2xl font-semibold">{synced ? formatNumber(w.tx_count, 0) : "—"}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">Last updated</p>
          <p className="mt-1 text-2xl font-semibold">{timeAgo(w.last_synced_at)}</p>
        </Card>
      </div>

      <Card>
        <CardHeader title={`${asset} balance history`} subtitle="One point for every refresh" />
        <div className="p-4">
          {snapshots.isLoading ? (
            <Skeleton className="h-64" />
          ) : (snapshots.data ?? []).length < 2 ? (
            <EmptyState title="History is just starting" hint="A new point is added each time the balance is refreshed, so the chart fills in over time." />
          ) : (
            <BalanceChart key={asset} snapshots={snapshots.data ?? []} />
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title={`${asset} transfers`}
          subtitle={note ?? (days ? `Last ${days === 1 ? "24 hours" : `${days} days`}, newest first` : "Latest transactions")}
          actions={
            periods.length > 0 ? (
              <Segmented
                size="sm"
                value={days}
                onChange={pickPeriod}
                items={[{ value: 0, label: "Latest" }, ...periods.map((p) => ({ value: p.days, label: p.label }))]}
              />
            ) : undefined
          }
        />
        {transfers.isLoading ? (
          <Skeleton className="m-4 h-40" />
        ) : transfers.isError ? (
          transfers.error instanceof ApiError && transfers.error.status === 501 ? (
            <EmptyState title={`${asset} history is not available`} hint={`${transfers.error.message} Pick a token above to see its transfers.`} />
          ) : (
            <ErrorState message={(transfers.error as Error).message} onRetry={() => transfers.refetch()} />
          )
        ) : (transfers.data ?? []).length === 0 ? (
          <EmptyState title={`No ${asset} transfers${days ? " in this period" : ""}`} hint={note ?? (days ? "Try a longer period." : undefined)} />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th />
                <Th>Counterparty</Th>
                <Th align="right">Amount</Th>
                <Th align="right">Time</Th>
              </tr>
            </thead>
            <tbody>
              {(transfers.data ?? []).slice(0, visible).map((t) => {
                const { outgoing, peers, amount } = describeTransfer(w, t);
                return (
                  <tr key={`${t.txid}-${peers.join()}-${amount}`} className="border-t border-line">
                    <Td className="w-10">
                      <span className={outgoing ? "text-down" : "text-up"}>{outgoing ? <ArrowUpRight className="size-4" /> : <ArrowDownLeft className="size-4" />}</span>
                    </Td>
                    <Td>
                      {peers.slice(0, 2).map((peer) => (
                        <Link key={peer} to={`/trace/${w.chain}/${peer}${traceQuery ? `?${traceQuery}` : ""}`} className="mr-3 font-mono text-xs text-info hover:underline" title={peer}>
                          {shortAddress(peer, 8, 6)}
                        </Link>
                      ))}
                      {peers.length > 2 && <span className="text-xs text-muted">+{peers.length - 2}</span>}
                      {peers.length === 0 && <span className="text-xs text-muted">self</span>}
                    </Td>
                    <Td align="right" className={outgoing ? "text-down" : "text-up"}>
                      {outgoing ? "−" : "+"}
                      {formatNumber(amount, 8)} {asset}
                    </Td>
                    <Td align="right" className="text-muted">
                      {t.timestamp ? formatDateTime(t.timestamp) : "pending"}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
        {(transfers.data ?? []).length > visible && (
          <div className="flex justify-center border-t border-line p-3">
            <Button size="sm" onClick={() => setVisible((v) => v + 25)}>
              Show more ({(transfers.data ?? []).length - visible} left)
            </Button>
          </div>
        )}
      </Card>

      {modal === "watch" && <WatchModal wallet={w} initialAsset={asset} onClose={() => setModal(null)} />}
      {modal === "case" && <CaseModal wallet={w} onClose={() => setModal(null)} />}
    </div>
  );
}
