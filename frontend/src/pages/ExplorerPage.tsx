import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { api } from "../lib/api";
import { CHAINS, EVM_CHAINS, usdPrice } from "../lib/chains";
import { detectKind, formatNumber, formatUsd, shortAddress, timeAgo, toNumber } from "../lib/format";
import { useAction, useSpot, useTopWallets, useWallets } from "../lib/queries";
import type { Chain, Wallet } from "../lib/types";
import { Button, Card, ChainBadge, EmptyState, EntityBadge, ErrorState, PageHeader, Segmented, Skeleton, Tabs, TableWrap, Td, Th } from "../components/ui";

const EXAMPLES: { label: string; chain: Chain; address: string }[] = [
  { label: "Satoshi · genesis block", chain: "btc", address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa" },
  { label: "Vitalik Buterin", chain: "eth", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" },
  { label: "Binance hot wallet · BNB Chain", chain: "bnb", address: "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3" },
];

function WalletTable({ wallets, prices }: { wallets: Wallet[]; prices: Record<string, number> }) {
  return (
    <TableWrap>
      <thead>
        <tr>
          <Th>Wallet</Th>
          <Th align="right">Balance</Th>
          <Th align="right">Value</Th>
          <Th align="right">Transactions</Th>
          <Th align="right">Updated</Th>
        </tr>
      </thead>
      <tbody>
        {wallets.map((w) => {
          const synced = w.last_synced_at !== null;
          const symbol = w.native_asset;
          const price = usdPrice(symbol, prices);
          return (
            <tr key={w.id} className="border-t border-line transition hover:bg-panel2/50">
              <Td>
                <Link to={`/wallets/${w.id}`} className="flex items-center gap-3">
                  <ChainBadge chain={w.chain} />
                  <span className="min-w-0">
                    <span className="block text-sm">{w.entity ? <EntityBadge entity={w.entity} /> : w.label ?? "Wallet"}</span>
                    <span className="block font-mono text-xs text-muted">{shortAddress(w.address, 10, 8)}</span>
                  </span>
                </Link>
              </Td>
              <Td align="right">{synced ? `${formatNumber(w.balance, 4)} ${symbol}` : <span className="text-muted">syncing…</span>}</Td>
              <Td align="right" className="text-muted">
                {synced && price !== null ? formatUsd(toNumber(w.balance) * price, 0) : "—"}
              </Td>
              <Td align="right">{synced ? formatNumber(w.tx_count, 0) : "—"}</Td>
              <Td align="right" className="text-muted">
                {timeAgo(w.last_synced_at)}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

export default function ExplorerPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"top" | "all">("top");
  const [topChain, setTopChain] = useState<Chain>("btc");
  const [evmChain, setEvmChain] = useState<Chain>("eth");
  const kind = detectKind(query);
  const chain: Chain | null = kind === "btc" ? "btc" : kind === "evm" ? evmChain : null;
  const spot = useSpot();
  const prices = Object.fromEntries(Object.entries(spot.data ?? {}).map(([k, v]) => [k, toNumber(v)]));
  const top = useTopWallets(topChain);
  const all = useWallets();

  const lookup = useAction((vars: { chain: Chain; address: string }) => api<Wallet>("/wallets", { method: "POST", body: { chain: vars.chain, address: vars.address.trim() } }), {
    onSuccess: (wallet) => navigate(`/wallets/${wallet.id}`),
    invalidate: [["wallets"], ["wallets-top"]],
  });

  function go(address: string, target: Chain | null) {
    if (!target) return;
    lookup.mutate({ chain: target, address });
  }

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader title="Explorer" subtitle="Look up any Bitcoin, Ethereum or BNB Chain address and see who holds what" />

      <Card className="p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            go(query, chain);
          }}
        >
          <div className="flex gap-2">
            <label className="flex h-11 flex-1 items-center gap-3 rounded-md border border-line bg-bg px-3.5 focus-within:border-accent/70 focus-within:ring-1 focus-within:ring-accent/30">
              <Search className="size-4 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Paste a Bitcoin, Ethereum or BNB Chain address"
                aria-label="Address"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted/60"
              />
              {chain && <ChainBadge chain={chain} />}
            </label>
            <Button type="submit" variant="primary" size="lg" loading={lookup.isPending} disabled={!chain}>
              Look up <ArrowRight className="size-4" />
            </Button>
          </div>
          {kind === "evm" && (
            <div className="mt-3 flex items-center gap-3 text-sm">
              <span className="text-muted">This address exists on several networks. Which one?</span>
              <Segmented
                items={EVM_CHAINS.map((c) => ({ value: c, label: CHAINS[c].name }))}
                value={evmChain}
                onChange={setEvmChain}
                size="sm"
              />
            </div>
          )}
          {query.trim() && !kind && <p className="mt-2 text-xs text-down">This does not look like a Bitcoin, Ethereum or BNB Chain address.</p>}
        </form>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">Try:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example.address}
              onClick={() => {
                setQuery(example.address);
                if (example.chain !== "btc") setEvmChain(example.chain);
                go(example.address, example.chain);
              }}
              className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-1 text-muted transition hover:border-accent/50 hover:text-fg"
            >
              {example.label}
            </button>
          ))}
        </div>
      </Card>

      <Card className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pr-4">
          <Tabs
            className="border-b-0 px-2"
            value={tab}
            onChange={setTab}
            items={[
              { value: "top", label: "Top holders" },
              { value: "all", label: "All tracked", count: all.data?.length },
            ]}
          />
          {tab === "top" && (
            <Segmented
              items={(Object.keys(CHAINS) as Chain[]).map((c) => ({ value: c, label: CHAINS[c].name }))}
              value={topChain}
              onChange={setTopChain}
              size="sm"
            />
          )}
        </div>
        <div className="border-t border-line">
          {tab === "top" ? (
            top.isLoading ? (
              <Skeleton className="m-4 h-48" />
            ) : top.isError ? (
              <ErrorState message="Could not load wallets" onRetry={() => top.refetch()} />
            ) : (top.data ?? []).length === 0 ? (
              <EmptyState title="Nothing synced yet" hint="Wallets appear here as soon as their balances are fetched." />
            ) : (
              <WalletTable wallets={top.data ?? []} prices={prices} />
            )
          ) : all.isLoading ? (
            <Skeleton className="m-4 h-48" />
          ) : (all.data ?? []).length === 0 ? (
            <EmptyState title="No wallets tracked" hint="Paste an address above to start tracking it." />
          ) : (
            <WalletTable wallets={all.data ?? []} prices={prices} />
          )}
        </div>
      </Card>
    </div>
  );
}
