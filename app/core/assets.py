from dataclasses import dataclass

from app.core.chains import Chain
from app.core.errors import BadRequest


@dataclass(frozen=True)
class Coin:
    symbol: str
    name: str
    decimals: int
    contract: str | None = None


NATIVE: dict[Chain, Coin] = {
    Chain.BTC: Coin("BTC", "Bitcoin", 8),
    Chain.ETH: Coin("ETH", "Ether", 18),
    Chain.BNB: Coin("BNB", "BNB", 18),
}

TOKENS: dict[Chain, tuple[Coin, ...]] = {
    Chain.BTC: (),
    Chain.ETH: (
        Coin("USDT", "Tether USD", 6, "0xdac17f958d2ee523a2206206994597c13d831ec7"),
        Coin("USDC", "USD Coin", 6, "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"),
        Coin("WBTC", "Wrapped Bitcoin", 8, "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599"),
        Coin("LINK", "Chainlink", 18, "0x514910771af9ca656af840dff83e8264ecf986ca"),
    ),
    Chain.BNB: (
        Coin("USDT", "Tether USD (BEP-20)", 18, "0x55d398326f99059ff775485246999027b3197955"),
        Coin("USDC", "USD Coin (BEP-20)", 18, "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"),
        Coin("BTCB", "Binance-Peg BTC", 18, "0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c"),
        Coin("CAKE", "PancakeSwap", 18, "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82"),
    ),
}


def native_coin(chain: Chain) -> Coin:
    return NATIVE[chain]


def coins(chain: Chain) -> tuple[Coin, ...]:
    return (NATIVE[chain], *TOKENS[chain])


def resolve_coin(chain: Chain, symbol: str | None) -> Coin:
    if symbol is None or symbol == "":
        return NATIVE[chain]
    wanted = symbol.upper()
    for coin in coins(chain):
        if coin.symbol == wanted:
            return coin
    supported = ", ".join(c.symbol for c in coins(chain))
    raise BadRequest(f"{symbol} is not supported on {chain.value.upper()}. Supported: {supported}")


TOKEN_HISTORY_DAYS = 1
NATIVE_HISTORY_DAYS = 365


def max_history_days(chain: Chain, coin: Coin) -> int:
    if coin.contract is not None:
        return TOKEN_HISTORY_DAYS
    if chain is Chain.BNB:
        return 0
    return NATIVE_HISTORY_DAYS


def clamp_days(chain: Chain, coin: Coin, days: int | None) -> int | None:
    if days is None:
        return None
    limit = max_history_days(chain, coin)
    return min(days, limit) if limit > 0 else None
