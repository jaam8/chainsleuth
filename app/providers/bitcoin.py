from datetime import UTC, datetime
from decimal import Decimal

import httpx

from app.core.chains import Chain
from app.providers.base import AddressInfo, Transfer
from app.providers.http import get_json

SATOSHI = Decimal(10) ** 8
NAME = "mempool.space"


class MempoolProvider:
    chain = Chain.BTC

    def __init__(self, base_url: str, timeout: float):
        self._client = httpx.Client(base_url=base_url, timeout=timeout)

    def get_address_info(self, address: str) -> AddressInfo:
        data = get_json(self._client, f"/address/{address}", NAME)
        chain_stats = data["chain_stats"]
        mempool_stats = data["mempool_stats"]
        sats = (
            chain_stats["funded_txo_sum"]
            - chain_stats["spent_txo_sum"]
            + mempool_stats["funded_txo_sum"]
            - mempool_stats["spent_txo_sum"]
        )
        return AddressInfo(
            balance=Decimal(sats) / SATOSHI,
            tx_count=chain_stats["tx_count"] + mempool_stats["tx_count"],
        )

    def get_transfers(self, address: str, limit: int) -> list[Transfer]:
        data = get_json(self._client, f"/address/{address}/txs", NAME)
        return [self._parse(tx) for tx in data[:limit]]

    @staticmethod
    def _parse(tx: dict) -> Transfer:
        targets: dict[str, Decimal] = {}
        for vout in tx.get("vout", []):
            addr = vout.get("scriptpubkey_address")
            if addr:
                targets[addr] = targets.get(addr, Decimal(0)) + Decimal(vout["value"]) / SATOSHI
        sources: dict[str, Decimal] = {}
        for vin in tx.get("vin", []):
            if vin.get("is_coinbase"):
                sources["coinbase"] = sum(targets.values(), Decimal(0))
                continue
            prevout = vin.get("prevout") or {}
            addr = prevout.get("scriptpubkey_address")
            if addr:
                sources[addr] = sources.get(addr, Decimal(0)) + Decimal(prevout["value"]) / SATOSHI
        block_time = tx.get("status", {}).get("block_time")
        timestamp = datetime.fromtimestamp(block_time, UTC) if block_time else None
        return Transfer(txid=tx["txid"], timestamp=timestamp, sources=sources, targets=targets)
