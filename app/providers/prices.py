from decimal import Decimal, InvalidOperation

import httpx

from app.core.errors import ProviderError
from app.providers.base import Candle, MarketStats, OrderBook
from app.providers.http import get_json, timeout as http_timeout

NAME = "coinbase"
HEADERS = {"User-Agent": "chainsleuth"}


class CoinbasePriceProvider:
    def __init__(self, base_url: str, exchange_url: str, timeout: float):
        self._client = httpx.Client(base_url=base_url, timeout=http_timeout(timeout), headers=HEADERS)
        self._exchange = httpx.Client(base_url=exchange_url, timeout=http_timeout(timeout), headers=HEADERS)

    def get_price(self, asset: str) -> Decimal:
        data = get_json(self._client, f"/prices/{asset}-USD/spot", NAME)
        try:
            return Decimal(data["data"]["amount"])
        except (KeyError, TypeError, InvalidOperation) as exc:
            raise ProviderError(f"{NAME} returned invalid price") from exc

    def get_candles(self, asset: str, granularity: int, limit: int) -> list[Candle]:
        data = get_json(self._exchange, f"/products/{asset}-USD/candles?granularity={granularity}", NAME)
        try:
            rows = [
                Candle(
                    time=int(row[0]),
                    low=Decimal(str(row[1])),
                    high=Decimal(str(row[2])),
                    open=Decimal(str(row[3])),
                    close=Decimal(str(row[4])),
                    volume=Decimal(str(row[5])),
                )
                for row in data
            ]
        except (IndexError, TypeError, ValueError, InvalidOperation) as exc:
            raise ProviderError(f"{NAME} returned invalid candles") from exc
        rows.sort(key=lambda candle: candle.time)
        return rows[-limit:]

    def get_stats(self, asset: str) -> MarketStats:
        data = get_json(self._exchange, f"/products/{asset}-USD/stats", NAME)
        try:
            return MarketStats(
                last=Decimal(data["last"]),
                open_24h=Decimal(data["open"]),
                high_24h=Decimal(data["high"]),
                low_24h=Decimal(data["low"]),
                volume_24h=Decimal(data["volume"]),
            )
        except (KeyError, TypeError, InvalidOperation) as exc:
            raise ProviderError(f"{NAME} returned invalid stats") from exc

    def get_book(self, asset: str, depth: int) -> OrderBook:
        data = get_json(self._exchange, f"/products/{asset}-USD/book?level=2", NAME)
        try:
            bids = [(Decimal(row[0]), Decimal(row[1])) for row in data["bids"][:depth]]
            asks = [(Decimal(row[0]), Decimal(row[1])) for row in data["asks"][:depth]]
        except (KeyError, IndexError, TypeError, InvalidOperation) as exc:
            raise ProviderError(f"{NAME} returned invalid order book") from exc
        return OrderBook(bids=bids, asks=asks)
