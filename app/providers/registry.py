from decimal import Decimal
from functools import lru_cache

from app.core import cache
from app.core.chains import Chain
from app.core.config import get_settings
from app.providers.base import (
    AddressInfo,
    Candle,
    ChainProvider,
    MarketStats,
    OrderBook,
    PriceProvider,
    Transfer,
)
from app.providers.bitcoin import MempoolProvider
from app.providers.bnb import BnbProvider
from app.providers.ethereum import BlockscoutProvider
from app.providers.evm import EvmRpc
from app.providers.prices import CoinbasePriceProvider


class CachedChainProvider:
    def __init__(self, inner: ChainProvider, ttl: int):
        self._inner = inner
        self._ttl = ttl
        self.chain = inner.chain

    def get_address_info(self, address: str) -> AddressInfo:
        key = f"chain:{self.chain}:info:{address}"
        cached = cache.get_json(key)
        if cached is not None:
            return AddressInfo.from_dict(cached)
        info = self._inner.get_address_info(address)
        cache.set_json(key, info.to_dict(), self._ttl)
        return info

    def get_transfers(
        self, address: str, limit: int, asset: str | None = None, days: int | None = None
    ) -> list[Transfer]:
        key = f"chain:{self.chain}:transfers:{address}:{limit}:{asset or 'native'}:{days or 0}"
        cached = cache.get_json(key)
        if cached is not None:
            return [Transfer.from_dict(item) for item in cached]
        transfers = self._inner.get_transfers(address, limit, asset, days)
        cache.set_json(key, [t.to_dict() for t in transfers], self._ttl)
        return transfers


class CachedPriceProvider:
    def __init__(self, inner: PriceProvider, ttl: int):
        self._inner = inner
        self._ttl = ttl

    def get_price(self, asset: str) -> Decimal:
        key = f"price:{asset}"
        cached = cache.get_json(key)
        if cached is not None:
            return Decimal(cached)
        price = self._inner.get_price(asset)
        cache.set_json(key, str(price), self._ttl)
        return price

    def get_candles(self, asset: str, granularity: int, limit: int) -> list[Candle]:
        key = f"candles:{asset}:{granularity}"
        cached = cache.get_json(key)
        if cached is not None:
            return [Candle.from_dict(item) for item in cached][-limit:]
        candles = self._inner.get_candles(asset, granularity, 300)
        cache.set_json(key, [c.to_dict() for c in candles], 5)
        return candles[-limit:]

    def get_stats(self, asset: str) -> MarketStats:
        key = f"stats:{asset}"
        cached = cache.get_json(key)
        if cached is not None:
            return MarketStats.from_dict(cached)
        stats = self._inner.get_stats(asset)
        cache.set_json(key, stats.to_dict(), 2)
        return stats

    def get_book(self, asset: str, depth: int) -> OrderBook:
        key = f"book:{asset}"
        cached = cache.get_json(key)
        if cached is not None:
            book = OrderBook.from_dict(cached)
        else:
            book = self._inner.get_book(asset, 50)
            cache.set_json(key, book.to_dict(), 2)
        return OrderBook(bids=book.bids[:depth], asks=book.asks[:depth])


@lru_cache
def get_chain_provider(chain: Chain) -> ChainProvider:
    settings = get_settings()
    timeout = settings.provider_timeout_seconds
    if chain is Chain.BTC:
        inner = MempoolProvider(settings.mempool_base_url, timeout, (settings.bitcoin_fallback_url,))
    elif chain is Chain.ETH:
        rpc = EvmRpc(settings.ethereum_rpc_url, timeout, "Ethereum")
        inner = BlockscoutProvider(settings.blockscout_base_url, rpc, timeout, settings.ethereum_log_window)
    else:
        inner = BnbProvider(EvmRpc(settings.bnb_rpc_url, timeout, "BNB Chain"), settings.bnb_log_window)
    return CachedChainProvider(inner, settings.cache_ttl_seconds)


@lru_cache
def get_price_provider() -> PriceProvider:
    settings = get_settings()
    inner = CoinbasePriceProvider(
        settings.coinbase_base_url, settings.coinbase_exchange_url, settings.provider_timeout_seconds
    )
    return CachedPriceProvider(inner, settings.price_cache_ttl_seconds)
