from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Protocol

from app.core.chains import Chain


@dataclass
class AddressInfo:
    balance: Decimal
    tx_count: int
    tokens: dict[str, Decimal] | None = None

    def to_dict(self) -> dict:
        return {
            "balance": str(self.balance),
            "tx_count": self.tx_count,
            "tokens": None if self.tokens is None else {k: str(v) for k, v in self.tokens.items()},
        }

    @classmethod
    def from_dict(cls, data: dict) -> "AddressInfo":
        tokens = data.get("tokens")
        return cls(
            balance=Decimal(data["balance"]),
            tx_count=data["tx_count"],
            tokens=None if tokens is None else {k: Decimal(v) for k, v in tokens.items()},
        )


@dataclass
class Transfer:
    txid: str
    timestamp: datetime | None
    sources: dict[str, Decimal] = field(default_factory=dict)
    targets: dict[str, Decimal] = field(default_factory=dict)
    asset: str | None = None

    def to_dict(self) -> dict:
        return {
            "asset": self.asset,
            "txid": self.txid,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
            "sources": {k: str(v) for k, v in self.sources.items()},
            "targets": {k: str(v) for k, v in self.targets.items()},
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Transfer":
        return cls(
            asset=data.get("asset"),
            txid=data["txid"],
            timestamp=datetime.fromisoformat(data["timestamp"]) if data["timestamp"] else None,
            sources={k: Decimal(v) for k, v in data["sources"].items()},
            targets={k: Decimal(v) for k, v in data["targets"].items()},
        )


@dataclass
class Candle:
    time: int
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal

    def to_dict(self) -> dict:
        return {
            "time": self.time,
            "open": str(self.open),
            "high": str(self.high),
            "low": str(self.low),
            "close": str(self.close),
            "volume": str(self.volume),
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Candle":
        return cls(
            time=data["time"],
            open=Decimal(data["open"]),
            high=Decimal(data["high"]),
            low=Decimal(data["low"]),
            close=Decimal(data["close"]),
            volume=Decimal(data["volume"]),
        )


@dataclass
class MarketStats:
    last: Decimal
    open_24h: Decimal
    high_24h: Decimal
    low_24h: Decimal
    volume_24h: Decimal

    def to_dict(self) -> dict:
        return {
            "last": str(self.last),
            "open_24h": str(self.open_24h),
            "high_24h": str(self.high_24h),
            "low_24h": str(self.low_24h),
            "volume_24h": str(self.volume_24h),
        }

    @classmethod
    def from_dict(cls, data: dict) -> "MarketStats":
        return cls(**{key: Decimal(value) for key, value in data.items()})


@dataclass
class OrderBook:
    bids: list[tuple[Decimal, Decimal]]
    asks: list[tuple[Decimal, Decimal]]

    def to_dict(self) -> dict:
        return {
            "bids": [[str(p), str(q)] for p, q in self.bids],
            "asks": [[str(p), str(q)] for p, q in self.asks],
        }

    @classmethod
    def from_dict(cls, data: dict) -> "OrderBook":
        return cls(
            bids=[(Decimal(p), Decimal(q)) for p, q in data["bids"]],
            asks=[(Decimal(p), Decimal(q)) for p, q in data["asks"]],
        )


class ChainProvider(Protocol):
    chain: Chain

    def get_address_info(self, address: str) -> AddressInfo: ...

    def get_transfers(
        self, address: str, limit: int, asset: str | None = None, days: int | None = None
    ) -> list[Transfer]: ...


class PriceProvider(Protocol):
    def get_price(self, asset: str) -> Decimal: ...

    def get_candles(self, asset: str, granularity: int, limit: int) -> list[Candle]: ...

    def get_stats(self, asset: str) -> MarketStats: ...

    def get_book(self, asset: str, depth: int) -> OrderBook: ...
