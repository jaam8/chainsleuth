from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, enum_column

if TYPE_CHECKING:
    from app.modules.wallets.models import Wallet


class EntityCategory(StrEnum):
    FOUNDER = "founder"
    EXCHANGE = "exchange"
    WHALE = "whale"
    CONTRACT = "contract"
    OTHER = "other"


class Entity(Base):
    __tablename__ = "entities"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    category: Mapped[EntityCategory] = mapped_column(
        enum_column(EntityCategory), default=EntityCategory.OTHER
    )
    description: Mapped[str | None] = mapped_column(Text)

    wallets: Mapped[list["Wallet"]] = relationship(back_populates="entity")
