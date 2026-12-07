import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ExternalLink, Network, Search } from "lucide-react";
import { ForceGraph } from "../components/ForceGraph";
import { Badge, Button, Card, CardHeader, CATEGORY_COLOR, CopyButton, EmptyState, ErrorState, PageHeader, Segmented, Select, Skeleton, TableWrap, Td, Th } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { CHAINS, EVM_CHAINS, assetLabel, maxHistoryDays, periodsFor } from "../lib/chains";
import { detectKind, formatNumber, shortAddress } from "../lib/format";
import { useAction, useTrace } from "../lib/queries";
import type { Chain, TraceNode, Wallet } from "../lib/types";
import { ChainBadge } from "../components/ui";

const EXAMPLES: { label: string; chain: Chain; address: string; coin?: string }[] = [
  { label: "Satoshi · block 9", chain: "btc", address: "12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S" },
  { label: "Binance hot wallet · USDT (BEP-20)", chain: "bnb", address: "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3", coin: "USDT" },
  { label: "Vitalik Buterin", chain: "eth", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" },
];

const LEGEND = [
  ["founder", "Founder"],
  ["exchange", "Exchange"],
  ["whale", "Whale"],
  ["contract", "Contract"],
  ["other", "Other known"],
  ["unknown", "Unlabelled"],
] as const;

function nodeName(node: TraceNode): string {
  if (node.address === "coinbase") return "Mining reward";
  return node.entity ?? node.label ?? shortAddress(node.address, 8, 6);
}

export default function TracePage() {
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const routeChain = (params.chain === "btc" || params.chain === "eth" || params.chain === "bnb" ? params.chain : null) as Chain | null;
  const address = params.address ?? null;
  const depth = Number(search.get("depth") ?? 2);
  const breadth = Number(search.get("breadth") ?? 5);
  const routeCoin = search.get("coin");
  const routeDays = Number(search.get("days") ?? 0);

  const [query, setQuery] = useState(address ?? "");
  const [evmChain, setEvmChain] = useState<Chain>(routeChain === "bnb" ? "bnb" : "eth");
  const [coin, setCoin] = useState<string>(routeCoin ?? "");
  const [period, setPeriod] = useState<number>(routeDays);
  const [selected, setSelected] = useState<TraceNode | null>(null);
  const kind = detectKind(query);
  const formChain: Chain | null = kind === "btc" ? "btc" : kind === "evm" ? evmChain : null;
  const chain = routeChain;
  const trace = useTrace(chain, address, depth, breadth, routeCoin, routeDays);

  const open = useAction((node: TraceNode) => api<Wallet>("/wallets", { method: "POST", body: { chain, address: node.address } }), {
    onSuccess: (wallet) => navigate(`/wallets/${wallet.id}`),
  });

  function run(nextChain: Chain, nextAddress: string, nextCoin = "", nextDays = period) {
    setSelected(null);
    const native = CHAINS[nextChain].native;
    const asset = nextCoin || native;
    const coinPart = nextCoin && nextCoin !== native ? `&coin=${nextCoin}` : "";
    const effective = Math.min(nextDays, maxHistoryDays(nextChain, asset));
    const daysPart = effective ? `&days=${effective}` : "";
    navigate(`/trace/${nextChain}/${nextAddress.trim()}?depth=${depth}&breadth=${breadth}${coinPart}${daysPart}`);
  }

  function setOption(key: "depth" | "breadth", value: number) {
    const next = new URLSearchParams(search);
    next.set(key, String(value));
    setSearch(next, { replace: true });
  }

  const graph = trace.data;
  const connections = useMemo(() => {
    if (!graph || !selected) return [];
    return graph.edges
      .filter((e) => e.source === selected.address || e.target === selected.address)
      .map((e) => {
        const outgoing = e.source === selected.address;
        const otherAddress = outgoing ? e.target : e.source;
        return { outgoing, node: graph.nodes.find((n) => n.address === otherAddress), address: otherAddress, value: Number(e.value), count: e.tx_count };
      })
      .sort((a, b) => b.value - a.value);
  }, [graph, selected]);

  return (
    <div className="mx-auto max-w-[1400px] p-6">
      <PageHeader title="Trace" subtitle="Map who an address sends money to and receives it from" />

      <Card className="p-4">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (formChain) run(formChain, query, coin);
          }}
        >
          <label className="flex h-10 min-w-72 flex-1 items-center gap-3 rounded-md border border-line bg-bg px-3 focus-within:border-accent/70 focus-within:ring-1 focus-within:ring-accent/30">
            <Search className="size-4 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Paste a Bitcoin, Ethereum or BNB Chain address"
              aria-label="Address"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted/60"
            />
            {formChain && <ChainBadge chain={formChain} />}
          </label>
          {kind === "evm" && (
            <Segmented
              items={EVM_CHAINS.map((c) => ({ value: c, label: CHAINS[c].name }))}
              value={evmChain}
              onChange={(next) => {
                setEvmChain(next);
                setCoin("");
              }}
              size="sm"
            />
          )}
          {formChain && CHAINS[formChain].assets.length > 1 && (
            <div className="w-40">
              <Select aria-label="Coin" value={coin || CHAINS[formChain].native} onChange={(e) => setCoin(e.target.value)}>
                {CHAINS[formChain].assets.map((a) => (
                  <option key={a} value={a}>
                    {assetLabel(formChain, a)}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {formChain && periodsFor(formChain, coin || CHAINS[formChain].native).length > 0 && (
            <div className="w-36">
              <Select aria-label="Period" value={Math.min(period, maxHistoryDays(formChain, coin || CHAINS[formChain].native))} onChange={(e) => setPeriod(Number(e.target.value))}>
                <option value={0}>Latest activity</option>
                {periodsFor(formChain, coin || CHAINS[formChain].native).map((p) => (
                  <option key={p.days} value={p.days}>
                    Last {p.label}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <Segmented
            items={[
              { value: 1, label: "1 step" },
              { value: 2, label: "2 steps" },
              { value: 3, label: "3 steps" },
            ]}
            value={depth}
            onChange={(v) => (chain && address ? setOption("depth", v) : setSearch({ depth: String(v), breadth: String(breadth) }, { replace: true }))}
          />
          <div className="w-36">
            <Select aria-label="Counterparties per node" value={breadth} onChange={(e) => (chain && address ? setOption("breadth", Number(e.target.value)) : setSearch({ depth: String(depth), breadth: e.target.value }, { replace: true }))}>
              {[3, 5, 8, 10].map((b) => (
                <option key={b} value={b}>
                  {b} per node
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" variant="primary" size="lg" disabled={!formChain} loading={trace.isFetching}>
            Trace
          </Button>
        </form>
        {query.trim() && !kind && <p className="mt-2 text-xs text-down">This does not look like a Bitcoin, Ethereum or BNB Chain address.</p>}
        {!address && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted">Try:</span>
            {EXAMPLES.map((example) => (
              <button
                key={example.address}
                onClick={() => {
                  setQuery(example.address);
                  setCoin(example.coin ?? "");
                  setPeriod(0);
                  if (example.chain !== "btc") setEvmChain(example.chain);
                  run(example.chain, example.address, example.coin);
                }}
                className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-1 text-muted transition hover:border-accent/50 hover:text-fg"
              >
                {example.label}
              </button>
            ))}
          </div>
        )}
      </Card>

      <div className="mt-4">
        {!address ? (
          <Card>
            <EmptyState
              icon={<Network className="size-8" />}
              title="Nothing traced yet"
              hint="Paste an address above, or pick an example. The graph shows the biggest counterparties, step by step."
            />
          </Card>
        ) : trace.isLoading ? (
          <Card className="p-4">
            <Skeleton className="h-[560px]" />
            <p className="mt-3 text-center text-sm text-muted">Tracing counterparties on the blockchain. Wider and deeper traces take longer.</p>
          </Card>
        ) : trace.isError ? (
          <Card>
            {trace.error instanceof ApiError && trace.error.status === 501 ? (
              <EmptyState icon={<Network className="size-8" />} title="This trace is not available" hint={`${trace.error.message} Choose a token in the coin list and trace again.`} />
            ) : (
              <ErrorState message={(trace.error as Error).message} onRetry={() => trace.refetch()} />
            )}
          </Card>
        ) : graph ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                {LEGEND.map(([key, label]) => (
                  <span key={key} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: CATEGORY_COLOR[key] }} />
                    {label}
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted">
                <Badge tone="accent">{assetLabel(graph.chain, graph.asset)}</Badge>{" "}
                <Badge>{graph.days ? `last ${graph.days === 1 ? "24 hours" : `${graph.days} days`}` : "latest activity"}</Badge> {graph.nodes.length} addresses · {graph.edges.length} flows {graph.truncated && <Badge tone="accent">limited to the largest</Badge>}
              </p>
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="h-[640px]">
                <ForceGraph graph={graph} selected={selected?.address ?? null} onSelect={setSelected} />
              </div>
              <Card className="h-[640px] overflow-y-auto">
                {selected ? (
                  <div className="p-4">
                    <div className="flex items-center gap-2">
                      <span className="size-3 rounded-full" style={{ background: CATEGORY_COLOR[selected.category ?? "unknown"] }} />
                      <h3 className="font-semibold">{nodeName(selected)}</h3>
                    </div>
                    {selected.address !== "coinbase" && (
                      <p className="mt-2 flex items-start gap-1 font-mono text-xs break-all text-muted">
                        {selected.address}
                        <CopyButton value={selected.address} />
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge>{selected.depth === 0 ? "Starting point" : `${selected.depth} step${selected.depth > 1 ? "s" : ""} away`}</Badge>
                      {selected.category && <Badge tone="accent">{selected.category}</Badge>}
                    </div>
                    {selected.address !== "coinbase" && (
                      <div className="mt-4 flex gap-2">
                        {selected.depth !== 0 && (
                          <Button size="sm" variant="primary" onClick={() => chain && run(chain, selected.address, graph.asset, graph.days ?? 0)}>
                            Trace from here
                          </Button>
                        )}
                        <Button size="sm" loading={open.isPending} onClick={() => open.mutate(selected)}>
                          <ExternalLink className="size-3.5" /> Open wallet
                        </Button>
                      </div>
                    )}
                    <h4 className="mt-5 mb-2 text-xs font-semibold tracking-wider text-muted uppercase">Connections ({connections.length})</h4>
                    <ul className="space-y-1">
                      {connections.map((c) => (
                        <li key={`${c.address}-${c.outgoing}`}>
                          <button
                            onClick={() => c.node && setSelected(c.node)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition hover:bg-panel2"
                          >
                            <span className="min-w-0">
                              <span className={c.outgoing ? "text-down" : "text-up"}>{c.outgoing ? "→ sent to" : "← received from"}</span>
                              <span className="block truncate">{c.node ? nodeName(c.node) : shortAddress(c.address)}</span>
                            </span>
                            <span className="num shrink-0 text-right">
                              {formatNumber(c.value, 6)} {graph.asset}
                              <span className="block text-muted">{c.count} tx</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <EmptyState icon={<Network className="size-6" />} title="Select an address" hint="Click any dot on the graph to see who it is and how it is connected." />
                )}
              </Card>
            </div>

            <Card>
              <CardHeader title="All flows" subtitle="Largest first" />
              <TableWrap>
                <thead>
                  <tr>
                    <Th>From</Th>
                    <Th>To</Th>
                    <Th align="right">Amount ({graph.asset})</Th>
                    <Th align="right">Transactions</Th>
                  </tr>
                </thead>
                <tbody>
                  {[...graph.edges]
                    .sort((a, b) => Number(b.value) - Number(a.value))
                    .map((e) => {
                      const from = graph.nodes.find((n) => n.address === e.source);
                      const to = graph.nodes.find((n) => n.address === e.target);
                      return (
                        <tr key={`${e.source}-${e.target}`} className="border-t border-line">
                          <Td className="font-mono text-xs">{from ? nodeName(from) : shortAddress(e.source, 10, 6)}</Td>
                          <Td className="font-mono text-xs">{to ? nodeName(to) : shortAddress(e.target, 10, 6)}</Td>
                          <Td align="right">{formatNumber(e.value, 8)}</Td>
                          <Td align="right">{e.tx_count}</Td>
                        </tr>
                      );
                    })}
                </tbody>
              </TableWrap>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
