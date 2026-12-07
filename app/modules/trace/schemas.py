from decimal import Decimal

from pydantic import BaseModel

from app.core.chains import Chain
from app.modules.entities.models import EntityCategory


class TraceNode(BaseModel):
    address: str
    depth: int
    entity: str | None = None
    category: EntityCategory | None = None
    label: str | None = None


class TraceEdge(BaseModel):
    source: str
    target: str
    value: Decimal
    tx_count: int


class TraceGraph(BaseModel):
    chain: Chain
    asset: str
    days: int | None = None
    root: str
    depth: int
    nodes: list[TraceNode]
    edges: list[TraceEdge]
    truncated: bool
