from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.assets import clamp_days, resolve_coin
from app.core.chains import Chain
from app.modules.trace.schemas import TraceEdge, TraceGraph, TraceNode
from app.modules.wallets.models import Wallet
from app.providers import registry
from app.providers.base import Transfer

COINBASE = "coinbase"
TRANSFERS_PER_NODE = 50
DEEP_TRANSFERS_PER_NODE = 100
MAX_WORKERS = 5

EdgeMap = dict[tuple[str, str], list]


def edges_from_transfers(address: str, transfers: list[Transfer]) -> EdgeMap:
    edges: EdgeMap = {}

    def add(source: str, target: str, value: Decimal) -> None:
        if value <= 0 or source == target:
            return
        entry = edges.setdefault((source, target), [Decimal(0), 0])
        entry[0] += value
        entry[1] += 1

    for transfer in transfers:
        if address in transfer.sources:
            for target, value in transfer.targets.items():
                add(address, target, value)
        if address in transfer.targets:
            received = transfer.targets[address]
            total = sum(transfer.sources.values(), Decimal(0))
            for source, value in transfer.sources.items():
                share = value / total if total > 0 else Decimal(1) / len(transfer.sources)
                add(source, address, received * share)
    return edges


def rank_counterparties(address: str, edges: EdgeMap) -> list[str]:
    totals: dict[str, Decimal] = {}
    for (source, target), (value, _) in edges.items():
        other = target if source == address else source
        totals[other] = totals.get(other, Decimal(0)) + value
    return [addr for addr, _ in sorted(totals.items(), key=lambda kv: kv[1], reverse=True)]


def build_graph(
    db: Session, chain: Chain, address: str, depth: int, breadth: int, max_nodes: int, asset: str | None = None, days: int | None = None
) -> TraceGraph:
    coin = resolve_coin(chain, asset)
    days = clamp_days(chain, coin, days)
    per_node = DEEP_TRANSFERS_PER_NODE if days else TRANSFERS_PER_NODE
    provider = registry.get_chain_provider(chain)
    depths: dict[str, int] = {address: 0}
    collected: EdgeMap = {}
    frontier = [address]
    truncated = False

    for level in range(1, depth + 1):
        if not frontier:
            break
        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
            fetched = list(
                pool.map(lambda a: provider.get_transfers(a, per_node, coin.symbol, days), frontier)
            )
        next_frontier: list[str] = []
        for node, transfers in zip(frontier, fetched):
            edges = edges_from_transfers(node, transfers)
            for key, value in edges.items():
                collected.setdefault(key, value)
            for other in rank_counterparties(node, edges)[:breadth]:
                if other in depths or other == COINBASE:
                    continue
                if len(depths) >= max_nodes:
                    truncated = True
                    continue
                depths[other] = level
                next_frontier.append(other)
        frontier = next_frontier

    labels = load_labels(db, chain, list(depths))
    nodes = []
    for addr, node_depth in depths.items():
        entity_name, category, label = labels.get(addr, (None, None, None))
        nodes.append(
            TraceNode(
                address=addr, depth=node_depth, entity=entity_name, category=category, label=label
            )
        )
    edge_models = [
        TraceEdge(source=s, target=t, value=v, tx_count=c)
        for (s, t), (v, c) in collected.items()
        if (s in depths or s == COINBASE) and t in depths
    ]
    return TraceGraph(
        chain=chain,
        asset=coin.symbol,
        days=days,
        root=address,
        depth=depth,
        nodes=nodes,
        edges=edge_models,
        truncated=truncated,
    )


def load_labels(db: Session, chain: Chain, addresses: list[str]) -> dict[str, tuple]:
    stmt = select(Wallet).where(Wallet.chain == chain, Wallet.address.in_(addresses))
    result = {}
    for wallet in db.scalars(stmt).unique():
        entity = wallet.entity
        result[wallet.address] = (
            entity.name if entity else None,
            entity.category if entity else None,
            wallet.label,
        )
    return result
