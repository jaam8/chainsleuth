import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from decimal import Decimal

from app.core.errors import ProviderError
from app.modules.trace.service import COINBASE, EdgeMap, edges_from_transfers, rank_counterparties

MAX_WORKERS = 3


@dataclass
class Exploration:
    roots: list[str]
    reach: dict[str, dict[str, int]]
    edges: dict[tuple[str, str], tuple[Decimal, int]]
    truncated: bool = False
    unreachable: int = 0


@dataclass
class Path:
    a: str
    b: str
    nodes: list[str] = field(default_factory=list)


def explore(
    provider,
    roots: list[str],
    symbol: str,
    days: int | None,
    depth: int,
    breadth: int,
    per_node: int,
    max_fetch: int,
    time_limit: float = 75.0,
) -> Exploration:
    edges_by_node: dict[str, EdgeMap] = {}
    reach: dict[str, dict[str, int]] = {root: {root: 0} for root in roots}
    frontier: dict[str, list[str]] = {root: [root] for root in roots}
    fetched = 0
    truncated = False
    failures: dict[str, ProviderError] = {}
    started = time.monotonic()
    out_of_time = ProviderError("The search time limit was reached")

    def load(address: str):
        if address not in roots and time.monotonic() - started > time_limit:
            return out_of_time
        try:
            return provider.get_transfers(address, per_node, symbol, days)
        except ProviderError as exc:
            return exc

    for level in range(1, depth + 1):
        if level > 1 and time.monotonic() - started > time_limit:
            truncated = True
            break
        needed: list[str] = []
        for root in roots:
            for node in frontier[root]:
                if node != COINBASE and node not in edges_by_node and node not in needed:
                    needed.append(node)
        room = max_fetch - fetched
        if len(needed) > room:
            needed = needed[: max(room, 0)]
            truncated = True
        if needed:
            with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
                results = list(pool.map(load, needed))
            for node, outcome in zip(needed, results):
                if isinstance(outcome, ProviderError):
                    failures[node] = outcome
                    edges_by_node[node] = {}
                else:
                    edges_by_node[node] = edges_from_transfers(node, outcome)
            fetched += len(needed)
        for root in roots:
            following: list[str] = []
            for node in frontier[root]:
                node_edges = edges_by_node.get(node)
                if node_edges is None:
                    continue
                for other in rank_counterparties(node, node_edges)[:breadth]:
                    if other in reach[root] or other == COINBASE:
                        continue
                    reach[root][other] = level
                    following.append(other)
            frontier[root] = following

    if roots and all(root in failures for root in roots):
        raise failures[roots[0]]

    known = set().union(*(set(r) for r in reach.values()))
    edges: dict[tuple[str, str], tuple[Decimal, int]] = {}
    for node_edges in edges_by_node.values():
        for (source, target), (value, count) in node_edges.items():
            if (source in known or source == COINBASE) and target in known:
                edges.setdefault((source, target), (value, count))
    return Exploration(roots=roots, reach=reach, edges=edges, truncated=truncated, unreachable=len(failures))


def adjacency(edges: dict[tuple[str, str], tuple[Decimal, int]]) -> dict[str, set[str]]:
    graph: dict[str, set[str]] = {}
    for source, target in edges:
        if source == COINBASE:
            continue
        graph.setdefault(source, set()).add(target)
        graph.setdefault(target, set()).add(source)
    return graph


def shortest_path(graph: dict[str, set[str]], start: str, goal: str, max_hops: int) -> list[str] | None:
    if start == goal:
        return [start]
    previous: dict[str, str | None] = {start: None}
    queue: deque[tuple[str, int]] = deque([(start, 0)])
    while queue:
        node, hops = queue.popleft()
        if hops >= max_hops:
            continue
        for neighbour in sorted(graph.get(node, ())):
            if neighbour in previous:
                continue
            previous[neighbour] = node
            if neighbour == goal:
                path = [goal]
                while previous[path[-1]] is not None:
                    path.append(previous[path[-1]])
                return path[::-1]
            queue.append((neighbour, hops + 1))
    return None


def describe_path(path: list[str], edges: dict[tuple[str, str], tuple[Decimal, int]]) -> tuple[list[dict], str]:
    steps: list[dict] = []
    forward = backward = 0
    for left, right in zip(path, path[1:]):
        if (left, right) in edges:
            source, target = left, right
            forward += 1
        else:
            source, target = right, left
            backward += 1
        value, count = edges[(source, target)]
        steps.append({"source": source, "target": target, "value": value, "tx_count": count})
    if forward == len(steps):
        flow = "a_to_b"
    elif backward == len(steps):
        flow = "b_to_a"
    else:
        flow = "mixed"
    return steps, flow


def find_links(exploration: Exploration, max_hops: int) -> list[dict]:
    graph = adjacency(exploration.edges)
    links: list[dict] = []
    roots = exploration.roots
    for i, a in enumerate(roots):
        for b in roots[i + 1 :]:
            path = shortest_path(graph, a, b, max_hops)
            if path is None:
                links.append({"a": a, "b": b, "connected": False, "hops": None, "kind": "none", "path": [], "steps": [], "flow": None})
                continue
            steps, flow = describe_path(path, exploration.edges)
            links.append(
                {
                    "a": a,
                    "b": b,
                    "connected": True,
                    "hops": len(path) - 1,
                    "kind": "direct" if len(path) == 2 else "indirect",
                    "path": path,
                    "steps": steps,
                    "flow": flow,
                }
            )
    return links


def shared_nodes(exploration: Exploration) -> list[dict]:
    roots = set(exploration.roots)
    seen: dict[str, dict[str, int]] = {}
    for root, distances in exploration.reach.items():
        for node, hops in distances.items():
            if node in roots:
                continue
            seen.setdefault(node, {})[root] = hops
    shared = [{"address": node, "hops": hops} for node, hops in seen.items() if len(hops) >= 2]
    shared.sort(key=lambda item: (-len(item["hops"]), sum(item["hops"].values()), item["address"]))
    return shared
