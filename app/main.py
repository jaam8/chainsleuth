import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text

from app import models
from app.core import cache
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.errors import AppError
from app.core.limiter import limiter
from app.modules.alerts.router import router as alerts_router
from app.modules.auth.router import router as auth_router
from app.modules.entities.router import router as entities_router
from app.modules.investigations.router import router as investigations_router
from app.modules.trace.router import router as trace_router
from app.modules.trading.router import router as trading_router
from app.modules.users import service as users_service
from app.modules.users.router import router as users_router
from app.modules.wallets.router import router as wallets_router

logger = logging.getLogger(__name__)
REGISTERED_MODELS = models.__all__


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        with SessionLocal() as db:
            users_service.ensure_admin(db)
    except Exception:
        logger.exception("admin bootstrap failed")
    yield


settings = get_settings()

app = FastAPI(
    title="ChainSleuth",
    description="Blockchain investigation platform with virtual trading",
    version="1.0.0",
    lifespan=lifespan,
)
app.state.limiter = limiter

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return _rate_limit_exceeded_handler(request, exc)


@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError):
    headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=headers)


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}


@app.get("/health/ready", tags=["health"])
def ready():
    checks = {"database": False, "redis": False}
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        checks["database"] = True
    except Exception:
        logger.exception("database check failed")
    try:
        checks["redis"] = bool(cache.ping())
    except Exception:
        logger.exception("redis check failed")
    status_code = 200 if all(checks.values()) else 503
    return JSONResponse(status_code=status_code, content=checks)


app.include_router(auth_router)
app.include_router(users_router)
app.include_router(entities_router)
app.include_router(wallets_router)
app.include_router(investigations_router)
app.include_router(trace_router)
app.include_router(alerts_router)
app.include_router(trading_router)


@app.get("/", include_in_schema=False)
def index():
    return RedirectResponse("/ui/")


class UIFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-cache"
        return response


app.mount("/ui", UIFiles(directory=Path(__file__).parent / "static", html=True), name="ui")
