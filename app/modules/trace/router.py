from fastapi import APIRouter, Query

from app.core.chains import Chain, normalize_address
from app.core.deps import CurrentUser, DbSession
from app.core.errors import BadRequest
from app.modules.trace import service
from app.modules.trace.schemas import TraceGraph

router = APIRouter(prefix="/trace", tags=["trace"])


@router.get("", response_model=TraceGraph)
def trace_address(
    db: DbSession,
    _: CurrentUser,
    chain: Chain,
    address: str,
    depth: int = Query(1, ge=1, le=3),
    breadth: int = Query(5, ge=1, le=10),
    max_nodes: int = Query(40, ge=2, le=100),
    asset: str | None = None,
    days: int | None = Query(None, ge=1, le=365),
):
    try:
        normalized = normalize_address(chain, address)
    except ValueError as exc:
        raise BadRequest(str(exc)) from exc
    return service.build_graph(db, chain, normalized, depth, breadth, max_nodes, asset, days)
