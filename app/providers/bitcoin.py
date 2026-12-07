import time
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx

from app.core.assets import resolve_coin
from app.core.chains import Chain
from app.core.errors import ProviderError
from app.providers.base import AddressInfo, Transfer
from app.providers.http import get_json, timeout as http_timeout

SATOSHI = Decimal(10) ** 8
NAME = "mempool.space"


QUARANTINE_SECONDS = 300


class MempoolProvider:
    chain = Chain.BTC

    def __init__(self, base_url: str, timeout: float, fallback_urls: tuple[str, ...] = ()):
        self._clients = [httpx.Client(base_url=url, timeout=http_timeout(timeout)) for url in (base_url, *fallback_urls)]
        self._quarantined_until = [0.0] * len(self._clients)

    def _get(self, path: str):
        now = time.monotonic()
        order = sorted(range(len(self._clients)), key=lambda i: (self._quarantined_until[i] > now, i))
        last: ProviderError | None = None
        for index in order:
            try:
                return get_json(self._clients[index], path, NAME)
            except ProviderError as exc:
                self._quarantined_until[index] = time.monotonic() + QUARANTINE_SECONDS
                last = exc
        assert last is not None
        raise last

    def get_address_info(self, address: str) -> AddressInfo:
        data = self._get(f"/address/{address}")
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

    def get_transfers(
        self, address: str, limit: int, asset: str | None = None, days: int | None = None
    ) -> list[Transfer]:
        resolve_coin(Chain.BTC, asset)
        cutoff = datetime.now(UTC) - timedelta(days=days) if days else None
        collected: list[dict] = []
        page = self._get(f"/address/{address}/txs")
        while page:
            collected.extend(page)
            confirmed = [tx for tx in page if tx.get("status", {}).get("block_time")]
            if len(collected) >= limit or not confirmed:
                break
            oldest = datetime.fromtimestamp(confirmed[-1]["status"]["block_time"], UTC)
            if cutoff is not None and oldest < cutoff:
                break
            page = self._get(f"/address/{address}/txs/chain/{confirmed[-1]['txid']}")
        transfers = [self._parse(tx) for tx in collected[:limit]]
        if cutoff is not None:
            transfers = [t for t in transfers if t.timestamp is None or t.timestamp >= cutoff]
        return transfers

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
