import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, GitCompareArrows, Link2, Link2Off } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { CHAINS, PERIODS, assetLabel } from "../lib/chains";
import { formatNumber, shortAddress } from "../lib/format";
import { useToast } from "../lib/toast";
import type { CaseGraph, CaseLink, CaseLinks, Chain, Investigation, TraceGraph, TraceNode } from "../lib/types";
import { Badge, Button, Card, CardHeader, ChainBadge, CopyButton, EmptyState, Segmented, Select, Skeleton } from "./ui";
import { ForceGraph, type Emphasis } from "./ForceGraph";

function periodLabel(days: number | null) {
  if (!days) return "latest activity";
  return days === 1 ? "last 24 hours" : `last ${days} days`;
}

function GroupResult({ group, names }: { group: CaseGraph; names: Map<string, string> }) {
  const [active, setActive] = useState<number | null>(null);
  const [focus, setFocus] = useState<TraceNode | null>(null);
  const [showAll, setShowAll] = useState(false);

  const nameOf = (address: string) => {
    const known = names.get(address.toLowerCase()) ?? names.get(address);
    if (known) return known;
    const node = group.nodes.find((n) => n.address === address);
    return node?.entity ?? node?.label ?? shortAddress(address, 6, 4);
  };

  const sorted = useMemo(
    () =>
      group.links
        .map((link, index) => ({ link, index }))
        .sort((x, y) => {
          const rank = (l: CaseLink) => (l.kind === "direct" ? 0 : l.kind === "indirect" ? l.hops ?? 9 : 99);
          return rank(x.link) - rank(y.link);
        }),
    [group.links],
  );

  const relevant = useMemo(() => {
    const keep = new Set<string>(group.roots);
    group.links.forEach((l) => l.path.forEach((a) => keep.add(a)));
    group.shared.forEach((s) => keep.add(s.address));
    return keep;
  }, [group]);

  const graph = useMemo<TraceGraph>(() => {
    const visible = (address: string) => showAll || relevant.has(address);
    const nodes = group.nodes.filter((n) => visible(n.address));
    return {
      chain: group.chain,
      asset: group.asset,
      days: group.days,
      root: group.roots[0],
      depth: Math.max(1, ...nodes.map((n) => n.depth)),
      nodes: nodes.map(({ address, depth, entity, category, label, is_root }) => ({
        address,
        depth,
        entity: is_root ? names.get(address) ?? entity : entity,
        category,
        label,
      })),
      edges: group.edges.filter((e) => visible(e.source) && visible(e.target)),
      truncated: group.truncated,
    };
  }, [group, showAll, relevant, names]);
  const roots = useMemo(() => new Set(group.roots), [group.roots]);

  const emphasis = useMemo<Emphasis | null>(() => {
    if (active === null) return null;
    const link = group.links[active];
    if (!link || !link.connected) return null;
    return { nodes: new Set(link.path), edges: new Set(link.steps.map((s) => `${s.source}->${s.target}`)) };
  }, [active, group.links]);

  const connected = group.links.filter((l) => l.connected).length;
  const meta = CHAINS[group.chain];

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <ChainBadge chain={group.chain} /> {meta.name}
            <Badge tone="accent">{assetLabel(group.chain, group.asset)}</Badge>
            <Badge>{periodLabel(group.days)}</Badge>
          </span>
        }
        subtitle={
          group.error
            ? undefined
            : `${connected} of ${group.links.length} pairs connected · ${group.nodes.length} addresses · ${group.edges.length} flows${group.truncated ? " · limited to the most relevant" : ""}${group.unreachable ? ` · ${group.unreachable} addresses could not be loaded, results may be incomplete` : ""}`
        }
      />
      {group.error ? (
        <EmptyState title="Could not search this network" hint={`${group.error} Try another coin.`} />
      ) : (
        <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="space-y-4">
            <ul className="space-y-2">
              {sorted.map(({ link, index }) => {
                const selected = active === index;
                return (
                  <li key={`${link.a}-${link.b}`}>
                    <button
                      type="button"
                      onClick={() => setActive(selected ? null : index)}
                      disabled={!link.connected}
                      className={clsx(
                        "w-full rounded-lg border p-3 text-left transition",
                        link.connected ? "cursor-pointer hover:border-muted/60" : "cursor-default opacity-70",
                        selected ? "border-accent/70 bg-accent-dim/30" : "border-line bg-bg",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{nameOf(link.a)}</span>
                        <span className="text-muted">↔</span>
                        <span className="font-medium">{nameOf(link.b)}</span>
                        <span className="ml-auto">
                          {link.kind === "direct" && (
                            <Badge tone="up">
                              <Link2 className="size-3" /> Direct transfer
                            </Badge>
                          )}
                          {link.kind === "indirect" && (
                            <Badge tone="accent">
                              <Link2 className="size-3" /> {link.hops} hops
                            </Badge>
                          )}
                          {link.kind === "none" && (
                            <Badge>
                              <Link2Off className="size-3" /> Not connected
                            </Badge>
                          )}
                        </span>
                      </div>
                      {link.connected ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                          {link.path.map((address, i) => {
                            const step = link.steps[i];
                            const forward = step ? step.source === address : true;
                            return (
                              <span key={`${address}-${i}`} className="inline-flex items-center gap-1.5">
                                <span
                                  className={clsx("rounded border px-1.5 py-0.5", i === 0 || i === link.path.length - 1 ? "border-accent/50 text-fg" : "border-line text-muted")}
                                  title={address}
                                >
                                  {nameOf(address)}
                                </span>
                                {step && (
                                  <span className={clsx("inline-flex items-center gap-1", forward ? "text-up" : "text-down")}>
                                    {forward ? <ArrowRight className="size-3" /> : <ArrowLeft className="size-3" />}
                                    <span className="num text-muted">
                                      {formatNumber(step.value, 4)} {group.asset}
                                    </span>
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-muted">No path found within the searched range. Try more steps or a longer period.</p>
                      )}
                      {link.connected && link.flow === "mixed" && <p className="mt-1.5 text-[11px] text-muted">Money does not flow one way along this path: the wallets share a counterparty.</p>}
                    </button>
                  </li>
                );
              })}
            </ul>

            {group.shared.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">Shared counterparties</h4>
                <ul className="space-y-1.5">
                  {group.shared.slice(0, 8).map((s) => (
                    <li key={s.address} className="flex items-center justify-between gap-2 rounded-md border border-line bg-bg px-3 py-2 text-xs">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{s.entity ?? shortAddress(s.address, 10, 8)}</span>
                        <span className="block text-muted">{Object.entries(s.hops).map(([root, hops]) => `${nameOf(root)} (${hops})`).join(" · ")}</span>
                      </span>
                      <CopyButton value={s.address} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">
                Showing {graph.nodes.length} of {group.nodes.length} addresses
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-muted hover:text-fg">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-[#f0b90b]" />
                Show every counterparty
              </label>
            </div>
            <div className="h-[520px]">
              <ForceGraph graph={graph} selected={focus?.address ?? null} onSelect={setFocus} roots={roots} emphasis={emphasis} />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="size-3 rounded-full border-2 border-white/80 bg-muted" /> Wallet from this case
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-accent" /> Selected path
              </span>
              <span>Click a pair on the left to highlight how it is connected.</span>
            </div>
            {focus && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-bg px-3 py-2 text-xs">
                <span className="font-medium">{nameOf(focus.address)}</span>
                <span className="font-mono text-muted">{shortAddress(focus.address, 10, 8)}</span>
                <CopyButton value={focus.address} />
                {group.nodes.find((n) => n.address === focus.address)?.wallet_id && (
                  <Link className="ml-auto text-accent hover:underline" to={`/wallets/${group.nodes.find((n) => n.address === focus.address)?.wallet_id}`}>
                    Open wallet
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export function CaseConnections({ item }: { item: Investigation }) {
  const toast = useToast();
  const [depth, setDepth] = useState(2);
  const [coin, setCoin] = useState("");
  const [days, setDays] = useState(0);

  const chains = useMemo(() => [...new Set(item.wallets.map((w) => w.chain))] as Chain[], [item.wallets]);
  const coins = useMemo(() => [...new Set(chains.flatMap((c) => CHAINS[c].assets))], [chains]);
  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of item.wallets) {
      const parts = [w.entity?.name, w.label].filter(Boolean);
      map.set(w.address, parts.length ? [...new Set(parts)].join(" · ") : shortAddress(w.address, 6, 4));
    }
    return map;
  }, [item.wallets]);

  const search = useMutation({
    mutationFn: () => api<CaseLinks>(`/investigations/${item.id}/links`, { query: { depth, asset: coin || undefined, days: days || undefined } }),
    onError: (error: Error) => toast.error(error.message),
  });

  const enough = item.wallets.length >= 2;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Connections" subtitle="Find out whether the wallets in this case are linked, and through whom" />
        {!enough ? (
          <EmptyState icon={<GitCompareArrows className="size-7" />} title="Add at least two wallets" hint="Connections are searched between the wallets of a case." />
        ) : (
          <div className="flex flex-wrap items-end gap-3 p-4">
            <div>
              <span className="mb-1 block text-xs font-medium text-muted">Search depth</span>
              <Segmented
                value={depth}
                onChange={setDepth}
                items={[
                  { value: 1, label: "1 step" },
                  { value: 2, label: "2 steps" },
                  { value: 3, label: "3 steps" },
                ]}
              />
            </div>
            {coins.length > 1 && (
              <div className="w-44">
                <Select label="Coin" value={coin} onChange={(e) => setCoin(e.target.value)}>
                  <option value="">Native coin</option>
                  {coins.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className="w-44">
              <Select label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={0}>Latest activity</option>
                {PERIODS.map((p) => (
                  <option key={p.days} value={p.days}>
                    Last {p.label}
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="primary" size="lg" loading={search.isPending} onClick={() => search.mutate()}>
              <GitCompareArrows className="size-4" /> Find connections
            </Button>
            <p className="basis-full text-xs text-muted">
              Every wallet is explored {depth} step{depth > 1 ? "s" : ""} out, then the paths between wallets are compared. Token history is limited to 24 hours, and wallets on different networks are not compared.
            </p>
          </div>
        )}
      </Card>

      {search.isPending && (
        <Card className="p-4">
          <Skeleton className="h-48" />
          <p className="mt-3 text-center text-sm text-muted">Searching the blockchain. Deeper searches and longer periods can take up to a minute.</p>
        </Card>
      )}

      {search.data && (
        <>
          {search.data.groups.map((group) => (
            <GroupResult key={group.chain} group={group} names={names} />
          ))}
          {search.data.skipped.length > 0 && (
            <Card className="p-4 text-sm text-muted">
              {search.data.skipped.map((s) => (
                <p key={s.wallet_id}>
                  <span className="font-mono text-xs">{shortAddress(s.address, 8, 6)}</span> ({CHAINS[s.chain].name}) was skipped. {s.reason}
                </p>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
