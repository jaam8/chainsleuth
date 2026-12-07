from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.chains import Chain
from app.modules.entities.models import EntityCategory
from app.modules.investigations.models import InvestigationStatus
from app.modules.trace.schemas import TraceEdge
from app.modules.wallets.schemas import WalletOut


class InvestigationCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None


class InvestigationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    status: InvestigationStatus | None = None


class InvestigationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    status: InvestigationStatus
    created_at: datetime
    wallets: list[WalletOut]


class LinkStep(BaseModel):
    source: str
    target: str
    value: Decimal
    tx_count: int


class CaseLink(BaseModel):
    a: str
    b: str
    connected: bool
    hops: int | None
    kind: Literal["direct", "indirect", "none"]
    path: list[str]
    steps: list[LinkStep]
    flow: Literal["a_to_b", "b_to_a", "mixed"] | None


class CaseNode(BaseModel):
    address: str
    depth: int
    is_root: bool
    wallet_id: int | None = None
    entity: str | None = None
    category: EntityCategory | None = None
    label: str | None = None


class SharedCounterparty(BaseModel):
    address: str
    hops: dict[str, int]
    entity: str | None = None
    category: EntityCategory | None = None


class CaseGraph(BaseModel):
    chain: Chain
    asset: str
    days: int | None = None
    roots: list[str]
    nodes: list[CaseNode]
    edges: list[TraceEdge]
    links: list[CaseLink]
    shared: list[SharedCounterparty]
    truncated: bool = False
    unreachable: int = 0
    error: str | None = None


class SkippedWallet(BaseModel):
    wallet_id: int
    chain: Chain
    address: str
    reason: str


class CaseLinks(BaseModel):
    groups: list[CaseGraph]
    skipped: list[SkippedWallet]
