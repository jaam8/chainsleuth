from datetime import UTC, datetime, timedelta
from decimal import Decimal

from urllib.parse import urlencode

import httpx

from app.core.assets import TOKENS, clamp_days, resolve_coin
from app.core.chains import Chain
from app.core.errors import ProviderError
from app.providers.base import AddressInfo, Transfer
from app.providers.evm import EvmRpc
from app.providers.http import get_json, timeout as http_timeout

WEI = Decimal(10) ** 18
NAME = "blockscout"
MAX_PAGES = 6


class BlockscoutProvider:
    chain = Chain.ETH

    def __init__(self, base_url: str, rpc: EvmRpc, timeout: float, log_window: int):
        self._client = httpx.Client(base_url=base_url, timeout=http_timeout(timeout))
        self._rpc = rpc
        self._window = log_window

    def get_address_info(self, address: str) -> AddressInfo:
        data = get_json(self._client, f"/addresses/{address}", NAME, allow_not_found=True)
        if data is None:
            native, tx_count = Decimal(0), 0
        else:
            counters = get_json(self._client, f"/addresses/{address}/counters", NAME, allow_not_found=True)
            native = Decimal(data.get("coin_balance") or 0) / WEI
            tx_count = int((counters or {}).get("transactions_count") or 0)
        try:
            tokens: dict[str, Decimal] | None = self._rpc.token_balances(address, TOKENS[Chain.ETH])
        except ProviderError:
            tokens = None
        return AddressInfo(balance=native, tx_count=tx_count, tokens=tokens)

    def get_transfers(
        self, address: str, limit: int, asset: str | None = None, days: int | None = None
    ) -> list[Transfer]:
        coin = resolve_coin(Chain.ETH, asset)
        days = clamp_days(Chain.ETH, coin, days)
        if coin.contract is not None:
            return self._rpc.token_transfers(
                address, coin, limit, self._window, 6 if days is None else 40, days=days, block_seconds=12
            )
        cutoff = datetime.now(UTC) - timedelta(days=days) if days else None
        items: list[dict] = []
        params: dict | None = None
        for _ in range(MAX_PAGES):
            path = f"/addresses/{address}/transactions"
            if params:
                path += "?" + urlencode(params)
            data = get_json(self._client, path, NAME, allow_not_found=True) or {}
            page = data.get("items", [])
            items.extend(page)
            params = data.get("next_page_params")
            oldest = page[-1].get("timestamp") if page else None
            if (
                len(items) >= limit
                or not params
                or not page
                or (cutoff is not None and oldest and datetime.fromisoformat(oldest) < cutoff)
            ):
                break
        transfers = [self._parse(item) for item in items[:limit]]
        if cutoff is not None:
            transfers = [t for t in transfers if t.timestamp is None or t.timestamp >= cutoff]
        return transfers

    @staticmethod
    def _parse(item: dict) -> Transfer:
        sender = (item.get("from") or {}).get("hash")
        recipient = (item.get("to") or {}).get("hash")
        value = Decimal(item.get("value") or 0) / WEI
        timestamp = item.get("timestamp")
        return Transfer(
            asset="ETH",
            txid=item["hash"],
            timestamp=datetime.fromisoformat(timestamp) if timestamp else None,
            sources={sender.lower(): value} if sender else {},
            targets={recipient.lower(): value} if recipient else {},
        )
