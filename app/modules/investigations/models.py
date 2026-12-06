from datetime import datetime
from enum import StrEnum

from sqlalchemy import Column, DateTime, ForeignKey, String, Table, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, enum_column
from app.core.utils import utcnow
from app.modules.wallets.models import Wallet

investigation_wallets = Table(
    "investigation_wallets",
    Base.metadata,
    Column("investigation_id", ForeignKey("investigations.id", ondelete="CASCADE"), primary_key=True),
    Column("wallet_id", ForeignKey("wallets.id", ondelete="CASCADE"), primary_key=True),
)


class InvestigationStatus(StrEnum):
    OPEN = "open"
    CLOSED = "closed"


class Investigation(Base):
    __tablename__ = "investigations"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[InvestigationStatus] = mapped_column(
        enum_column(InvestigationStatus), default=InvestigationStatus.OPEN
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    wallets: Mapped[list[Wallet]] = relationship(
        secondary=investigation_wallets, lazy="selectin", order_by=Wallet.id
    )
