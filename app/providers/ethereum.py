from datetime import datetime
from decimal import Decimal

import httpx

from app.core.chains import Chain
from app.providers.base import AddressInfo, Transfer
from app.providers.http import get_json

WEI = Decimal(10) ** 18
NAME = "blockscout"


class BlockscoutProvider:
    chain = Chain.ETH

    def __init__(self, base_url: str, timeout: float):
        self._client = httpx.Client(base_url=base_url, timeout=timeout)

    def get_address_info(self, address: str) -> AddressInfo:
        data = get_json(self._client, f"/addresses/{address}", NAME, allow_not_found=True)
        if data is None:
            return AddressInfo(balance=Decimal(0), tx_count=0)
        counters = get_json(self._client, f"/addresses/{address}/counters", NAME, allow_not_found=True)
        wei = Decimal(data.get("coin_balance") or 0)
        tx_count = int((counters or {}).get("transactions_count") or 0)
        return AddressInfo(balance=wei / WEI, tx_count=tx_count)

    def get_transfers(self, address: str, limit: int) -> list[Transfer]:
        data = get_json(
            self._client, f"/addresses/{address}/transactions", NAME, allow_not_found=True
        )
        items = (data or {}).get("items", [])
        return [self._parse(item) for item in items[:limit]]

    @staticmethod
    def _parse(item: dict) -> Transfer:
        sender = (item.get("from") or {}).get("hash")
        recipient = (item.get("to") or {}).get("hash")
        value = Decimal(item.get("value") or 0) / WEI
        timestamp = item.get("timestamp")
        return Transfer(
            txid=item["hash"],
            timestamp=datetime.fromisoformat(timestamp) if timestamp else None,
            sources={sender.lower(): value} if sender else {},
            targets={recipient.lower(): value} if recipient else {},
        )
