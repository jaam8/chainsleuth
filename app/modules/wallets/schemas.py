from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.chains import Chain, normalize_address
from app.modules.entities.models import EntityCategory


class WalletCreate(BaseModel):
    chain: Chain
    address: str = Field(min_length=10, max_length=100)
    label: str | None = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def validate_address(self):
        self.address = normalize_address(self.chain, self.address)
        return self


class WalletUpdate(BaseModel):
    label: str | None = Field(default=None, max_length=100)
    entity_id: int | None = None


class EntityBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: EntityCategory


class AssetBalance(BaseModel):
    asset: str
    balance: Decimal


class WalletOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    chain: Chain
    address: str
    label: str | None
    entity: EntityBrief | None
    native_asset: str
    balance: Decimal
    balances: list[AssetBalance]
    tx_count: int
    last_synced_at: datetime | None
    created_at: datetime


class SnapshotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    asset: str
    balance: Decimal
    taken_at: datetime


class TransferOut(BaseModel):
    asset: str | None = None
    txid: str
    timestamp: datetime | None
    sources: dict[str, Decimal]
    targets: dict[str, Decimal]
