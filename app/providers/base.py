from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Protocol

from app.core.chains import Chain


@dataclass
class AddressInfo:
    balance: Decimal
    tx_count: int

    def to_dict(self) -> dict:
        return {"balance": str(self.balance), "tx_count": self.tx_count}

    @classmethod
    def from_dict(cls, data: dict) -> "AddressInfo":
        return cls(balance=Decimal(data["balance"]), tx_count=data["tx_count"])


@dataclass
class Transfer:
    txid: str
    timestamp: datetime | None
    sources: dict[str, Decimal] = field(default_factory=dict)
    targets: dict[str, Decimal] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "txid": self.txid,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
            "sources": {k: str(v) for k, v in self.sources.items()},
            "targets": {k: str(v) for k, v in self.targets.items()},
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Transfer":
        return cls(
            txid=data["txid"],
            timestamp=datetime.fromisoformat(data["timestamp"]) if data["timestamp"] else None,
            sources={k: Decimal(v) for k, v in data["sources"].items()},
            targets={k: Decimal(v) for k, v in data["targets"].items()},
        )


class ChainProvider(Protocol):
    chain: Chain

    def get_address_info(self, address: str) -> AddressInfo: ...

    def get_transfers(self, address: str, limit: int) -> list[Transfer]: ...


class PriceProvider(Protocol):
    def get_price(self, asset: str) -> Decimal: ...
