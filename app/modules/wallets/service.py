from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.chains import Chain
from app.core.errors import NotFound
from app.core.utils import utcnow
from app.modules.entities.models import Entity
from app.modules.wallets.models import BalanceSnapshot, Wallet
from app.modules.wallets.schemas import WalletCreate, WalletUpdate
from app.providers import registry
from app.providers.base import Transfer


def get_wallet(db: Session, wallet_id: int) -> Wallet:
    wallet = db.get(Wallet, wallet_id)
    if wallet is None:
        raise NotFound("Wallet not found")
    return wallet


def find_wallet(db: Session, chain: Chain, address: str) -> Wallet | None:
    stmt = select(Wallet).where(Wallet.chain == chain, Wallet.address == address)
    return db.scalars(stmt).first()


def create_or_get(db: Session, data: WalletCreate) -> tuple[Wallet, bool]:
    existing = find_wallet(db, data.chain, data.address)
    if existing is not None:
        return existing, False
    wallet = Wallet(chain=data.chain, address=data.address, label=data.label)
    db.add(wallet)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = find_wallet(db, data.chain, data.address)
        if existing is None:
            raise
        return existing, False
    return wallet, True


def list_wallets(
    db: Session, chain: Chain | None, entity_id: int | None, limit: int, offset: int
) -> list[Wallet]:
    stmt = select(Wallet).order_by(Wallet.id)
    if chain is not None:
        stmt = stmt.where(Wallet.chain == chain)
    if entity_id is not None:
        stmt = stmt.where(Wallet.entity_id == entity_id)
    return list(db.scalars(stmt.limit(limit).offset(offset)).unique())


def top_holders(db: Session, chain: Chain | None, limit: int) -> list[Wallet]:
    stmt = select(Wallet).where(Wallet.last_synced_at.is_not(None))
    if chain is not None:
        stmt = stmt.where(Wallet.chain == chain)
    stmt = stmt.order_by(Wallet.balance.desc()).limit(limit)
    return list(db.scalars(stmt).unique())


def update_wallet(db: Session, wallet_id: int, data: WalletUpdate) -> Wallet:
    wallet = get_wallet(db, wallet_id)
    values = data.model_dump(exclude_unset=True)
    if values.get("entity_id") is not None and db.get(Entity, values["entity_id"]) is None:
        raise NotFound("Entity not found")
    for key, value in values.items():
        setattr(wallet, key, value)
    db.commit()
    db.refresh(wallet)
    return wallet


def sync(db: Session, wallet: Wallet) -> tuple[Decimal, bool]:
    previous_balance = wallet.balance
    was_synced = wallet.last_synced_at is not None
    info = registry.get_chain_provider(wallet.chain).get_address_info(wallet.address)
    wallet.balance = info.balance
    wallet.tx_count = info.tx_count
    wallet.last_synced_at = utcnow()
    db.add(BalanceSnapshot(wallet_id=wallet.id, balance=info.balance))
    db.commit()
    return previous_balance, was_synced


def fetch_transfers(wallet: Wallet, limit: int) -> list[Transfer]:
    return registry.get_chain_provider(wallet.chain).get_transfers(wallet.address, limit)


def list_snapshots(db: Session, wallet_id: int, limit: int) -> list[BalanceSnapshot]:
    get_wallet(db, wallet_id)
    stmt = (
        select(BalanceSnapshot)
        .where(BalanceSnapshot.wallet_id == wallet_id)
        .order_by(BalanceSnapshot.taken_at.desc(), BalanceSnapshot.id.desc())
        .limit(limit)
    )
    return list(db.scalars(stmt))
