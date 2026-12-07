from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.assets import NATIVE, TOKENS
from app.core.chains import Chain
from app.core.database import Base, enum_column
from app.core.utils import utcnow

if TYPE_CHECKING:
    from app.modules.entities.models import Entity

CRYPTO_AMOUNT = Numeric(38, 18)


class Wallet(Base):
    __tablename__ = "wallets"
    __table_args__ = (UniqueConstraint("chain", "address"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    chain: Mapped[Chain] = mapped_column(enum_column(Chain))
    address: Mapped[str] = mapped_column(String(100), index=True)
    label: Mapped[str | None] = mapped_column(String(100))
    entity_id: Mapped[int | None] = mapped_column(ForeignKey("entities.id"), index=True)
    balance: Mapped[Decimal] = mapped_column(CRYPTO_AMOUNT, default=Decimal(0))
    tx_count: Mapped[int] = mapped_column(default=0)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    entity: Mapped["Entity | None"] = relationship(back_populates="wallets", lazy="joined")
    snapshots: Mapped[list["BalanceSnapshot"]] = relationship(
        back_populates="wallet", cascade="all, delete-orphan", passive_deletes=True
    )
    token_balances: Mapped[list["WalletBalance"]] = relationship(
        back_populates="wallet", cascade="all, delete-orphan", passive_deletes=True, lazy="selectin"
    )

    @property
    def native_asset(self) -> str:
        return NATIVE[self.chain].symbol

    @property
    def balances(self) -> list[dict]:
        held = {row.asset: row.balance for row in self.token_balances}
        rows = [{"asset": self.native_asset, "balance": self.balance}]
        rows += [{"asset": coin.symbol, "balance": held.get(coin.symbol, Decimal(0))} for coin in TOKENS[self.chain]]
        return rows


class WalletBalance(Base):
    __tablename__ = "wallet_balances"
    __table_args__ = (UniqueConstraint("wallet_id", "asset"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    wallet_id: Mapped[int] = mapped_column(ForeignKey("wallets.id", ondelete="CASCADE"), index=True)
    asset: Mapped[str] = mapped_column(String(20))
    balance: Mapped[Decimal] = mapped_column(CRYPTO_AMOUNT, default=Decimal(0))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    wallet: Mapped[Wallet] = relationship(back_populates="token_balances")


class BalanceSnapshot(Base):
    __tablename__ = "balance_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    wallet_id: Mapped[int] = mapped_column(ForeignKey("wallets.id", ondelete="CASCADE"), index=True)
    asset: Mapped[str] = mapped_column(String(20))
    balance: Mapped[Decimal] = mapped_column(CRYPTO_AMOUNT)
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    wallet: Mapped[Wallet] = relationship(back_populates="snapshots")
