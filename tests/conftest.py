import os

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-pytest-only-0123456789")
os.environ.setdefault("RATE_LIMIT_STORAGE_URI", "memory://")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")
os.environ.setdefault("LOGIN_RATE_LIMIT", "5/minute")
os.environ.setdefault("STARTING_BALANCE_USD", "10000")

from datetime import datetime, UTC
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from app import models
from app.core import database
from app.core.celery_app import celery_app
from app.core.chains import Chain
from app.core.database import Base, SessionLocal
from app.core.limiter import limiter
from app.core.security import create_access_token
from app.main import app
from app.modules.users import service as users_service
from app.modules.users.models import Role
from app.modules.users.schemas import UserCreate
from app.providers import registry
from app.providers.base import AddressInfo, Transfer

REGISTERED_MODELS = models.__all__


def build_engine():
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        return create_engine(url)
    return create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )


class FakeChainProvider:
    def __init__(self, chain: Chain):
        self.chain = chain
        self.infos: dict[str, AddressInfo] = {}
        self.transfers: dict[str, list[Transfer]] = {}

    def get_address_info(self, address: str) -> AddressInfo:
        return self.infos.get(address, AddressInfo(balance=Decimal(0), tx_count=0))

    def get_transfers(self, address: str, limit: int) -> list[Transfer]:
        return self.transfers.get(address, [])[:limit]


class FakePriceProvider:
    def __init__(self):
        self.prices = {"BTC": Decimal("50000"), "ETH": Decimal("2500")}

    def get_price(self, asset: str) -> Decimal:
        return self.prices[asset]


@pytest.fixture(scope="session")
def engine():
    engine = build_engine()
    database.SessionLocal.configure(bind=engine)
    yield engine
    engine.dispose()


@pytest.fixture(autouse=True)
def clean_database(engine):
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    limiter.reset()
    celery_app.conf.task_always_eager = True
    yield


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def chain_providers(monkeypatch):
    fakes = {Chain.BTC: FakeChainProvider(Chain.BTC), Chain.ETH: FakeChainProvider(Chain.ETH)}
    monkeypatch.setattr(registry, "get_chain_provider", lambda chain: fakes[chain])
    return fakes


@pytest.fixture
def prices(monkeypatch):
    fake = FakePriceProvider()
    monkeypatch.setattr(registry, "get_price_provider", lambda: fake)
    return fake


@pytest.fixture
def client():
    return TestClient(app)


def make_user(db, username: str, role: Role = Role.USER):
    user = users_service.create_user(
        db,
        UserCreate(email=f"{username}@example.com", username=username, password="password123"),
        role=role,
    )
    return user


def headers_for(user) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role.value)}"}


@pytest.fixture
def user(db):
    return make_user(db, "alice")


@pytest.fixture
def other_user(db):
    return make_user(db, "bob")


@pytest.fixture
def admin(db):
    return make_user(db, "root", Role.ADMIN)


@pytest.fixture
def auth(user):
    return headers_for(user)


@pytest.fixture
def other_auth(other_user):
    return headers_for(other_user)


@pytest.fixture
def admin_auth(admin):
    return headers_for(admin)


def make_transfer(txid: str, sources: dict, targets: dict) -> Transfer:
    return Transfer(
        txid=txid,
        timestamp=datetime(2026, 1, 1, tzinfo=UTC),
        sources={k: Decimal(str(v)) for k, v in sources.items()},
        targets={k: Decimal(str(v)) for k, v in targets.items()},
    )


BTC_ADDRESS_A = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"
BTC_ADDRESS_B = "12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S"
BTC_ADDRESS_C = "1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3"
BTC_ADDRESS_D = "34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo"
ETH_ADDRESS = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"
