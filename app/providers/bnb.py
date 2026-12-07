from app.core.assets import NATIVE, TOKENS, clamp_days, resolve_coin
from app.core.chains import Chain
from app.core.errors import NotSupported
from app.providers.base import AddressInfo, Transfer
from app.providers.evm import EvmRpc


class BnbProvider:
    chain = Chain.BNB

    def __init__(self, rpc: EvmRpc, log_window: int):
        self._rpc = rpc
        self._window = log_window

    def get_address_info(self, address: str) -> AddressInfo:
        native, nonce, tokens = self._rpc.snapshot(address, TOKENS[Chain.BNB], NATIVE[Chain.BNB].decimals)
        return AddressInfo(balance=native, tx_count=nonce, tokens=tokens)

    def get_transfers(
        self, address: str, limit: int, asset: str | None = None, days: int | None = None
    ) -> list[Transfer]:
        coin = resolve_coin(Chain.BNB, asset)
        if coin.contract is None:
            raise NotSupported(
                "History of native BNB transfers needs a paid explorer API. Balances and BEP-20 token transfers are available."
            )
        days = clamp_days(Chain.BNB, coin, days)
        return self._rpc.token_transfers(
            address, coin, limit, self._window, 14 if days is None else 40, days=days, block_seconds=0.45
        )
