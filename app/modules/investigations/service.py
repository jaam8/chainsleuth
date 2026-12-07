from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.assets import clamp_days, resolve_coin
from app.core.chains import Chain
from app.core.config import get_settings
from app.core.errors import AppError, BadRequest, NotFound
from app.modules.investigations.models import Investigation
from app.modules.investigations import links as linking
from app.modules.investigations.schemas import (
    CaseGraph,
    CaseLinks,
    CaseNode,
    InvestigationCreate,
    InvestigationUpdate,
    SharedCounterparty,
    SkippedWallet,
)
from app.modules.trace.schemas import TraceEdge
from app.modules.trace.service import DEEP_TRANSFERS_PER_NODE, TRANSFERS_PER_NODE, load_labels
from app.modules.users.models import Role, User
from app.modules.wallets.models import Wallet
from app.providers import registry


def _get_accessible(db: Session, user: User, investigation_id: int) -> Investigation:
    investigation = db.get(Investigation, investigation_id)
    if investigation is None or (
        investigation.owner_id != user.id and user.role is not Role.ADMIN
    ):
        raise NotFound("Investigation not found")
    return investigation


def create(db: Session, user: User, data: InvestigationCreate) -> Investigation:
    investigation = Investigation(owner_id=user.id, **data.model_dump())
    db.add(investigation)
    db.commit()
    return investigation


def list_for_user(db: Session, user: User, limit: int, offset: int) -> list[Investigation]:
    stmt = select(Investigation).order_by(Investigation.id.desc())
    if user.role is not Role.ADMIN:
        stmt = stmt.where(Investigation.owner_id == user.id)
    return list(db.scalars(stmt.limit(limit).offset(offset)))


def get(db: Session, user: User, investigation_id: int) -> Investigation:
    return _get_accessible(db, user, investigation_id)


def update(
    db: Session, user: User, investigation_id: int, data: InvestigationUpdate
) -> Investigation:
    investigation = _get_accessible(db, user, investigation_id)
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(investigation, key, value)
    db.commit()
    return investigation


def delete(db: Session, user: User, investigation_id: int) -> None:
    investigation = _get_accessible(db, user, investigation_id)
    db.delete(investigation)
    db.commit()


def add_wallet(db: Session, user: User, investigation_id: int, wallet_id: int) -> Investigation:
    investigation = _get_accessible(db, user, investigation_id)
    wallet = db.get(Wallet, wallet_id)
    if wallet is None:
        raise NotFound("Wallet not found")
    if wallet not in investigation.wallets:
        investigation.wallets.append(wallet)
        db.commit()
    return investigation


def remove_wallet(db: Session, user: User, investigation_id: int, wallet_id: int) -> Investigation:
    investigation = _get_accessible(db, user, investigation_id)
    wallet = db.get(Wallet, wallet_id)
    if wallet is not None and wallet in investigation.wallets:
        investigation.wallets.remove(wallet)
        db.commit()
    return investigation


MAX_FETCH = 60


def find_links(
    db: Session,
    user: User,
    investigation_id: int,
    depth: int,
    breadth: int,
    asset: str | None,
    days: int | None,
    max_nodes: int,
) -> CaseLinks:
    investigation = _get_accessible(db, user, investigation_id)
    if len(investigation.wallets) < 2:
        raise BadRequest("Add at least two wallets to the case to look for connections")
    by_chain: dict[Chain, list[Wallet]] = defaultdict(list)
    for wallet in investigation.wallets:
        by_chain[wallet.chain].append(wallet)
    groups: list[CaseGraph] = []
    skipped: list[SkippedWallet] = []
    for chain, wallets in by_chain.items():
        if len(wallets) < 2:
            skipped.extend(
                SkippedWallet(
                    wallet_id=w.id,
                    chain=chain,
                    address=w.address,
                    reason="It is the only wallet on its network, and wallets on different networks cannot be linked.",
                )
                for w in wallets
            )
            continue
        groups.append(_analyse_chain(db, chain, wallets, depth, breadth, asset, days, max_nodes))
    return CaseLinks(groups=groups, skipped=skipped)


def _analyse_chain(
    db: Session,
    chain: Chain,
    wallets: list[Wallet],
    depth: int,
    breadth: int,
    asset: str | None,
    days: int | None,
    max_nodes: int,
) -> CaseGraph:
    try:
        coin = resolve_coin(chain, asset)
    except BadRequest:
        coin = resolve_coin(chain, None)
    effective_days = clamp_days(chain, coin, days)
    roots = [w.address for w in wallets]
    base = {"chain": chain, "asset": coin.symbol, "days": effective_days, "roots": roots}
    per_node = DEEP_TRANSFERS_PER_NODE if effective_days else TRANSFERS_PER_NODE
    try:
        exploration = linking.explore(
            registry.get_chain_provider(chain), roots, coin.symbol, effective_days, depth, breadth, per_node, MAX_FETCH,
            get_settings().links_time_limit_seconds,
        )
    except AppError as exc:
        return CaseGraph(**base, nodes=[], edges=[], links=[], shared=[], error=exc.detail)

    link_rows = linking.find_links(exploration, max_hops=2 * depth)
    shared_rows = linking.shared_nodes(exploration)

    keep: list[str] = list(roots)
    seen = set(keep)

    def add(address: str) -> None:
        if address not in seen:
            seen.add(address)
            keep.append(address)

    for row in link_rows:
        for address in row["path"]:
            add(address)
    for row in shared_rows:
        add(row["address"])
    distance = {}
    for distances in exploration.reach.values():
        for address, hops in distances.items():
            distance[address] = min(hops, distance.get(address, hops))
    for address in sorted(distance, key=lambda a: (distance[a], a)):
        if len(keep) >= max_nodes:
            break
        add(address)
    truncated = exploration.truncated or len(distance) > len(keep)

    labels = load_labels(db, chain, keep)
    wallet_ids = {w.address: w.id for w in wallets}
    nodes = []
    for address in keep:
        entity, category, label = labels.get(address, (None, None, None))
        nodes.append(
            CaseNode(
                address=address,
                depth=1 + distance.get(address, depth),
                is_root=address in roots,
                wallet_id=wallet_ids.get(address),
                entity=entity,
                category=category,
                label=label,
            )
        )
    kept = set(keep)
    edges = [
        TraceEdge(source=source, target=target, value=value, tx_count=count)
        for (source, target), (value, count) in exploration.edges.items()
        if source in kept and target in kept
    ]
    shared = [
        SharedCounterparty(
            address=row["address"],
            hops=row["hops"],
            entity=labels.get(row["address"], (None, None, None))[0],
            category=labels.get(row["address"], (None, None, None))[1],
        )
        for row in shared_rows[:30]
    ]
    return CaseGraph(**base, nodes=nodes, edges=edges, links=link_rows, shared=shared, truncated=truncated, unreachable=exploration.unreachable)
