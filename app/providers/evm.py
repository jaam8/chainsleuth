from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx

from app.core.assets import Coin
from app.core.errors import ProviderError
from app.providers.base import Transfer
from app.providers.http import timeout as http_timeout

TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
BALANCE_OF = "0x70a08231"
WINDOWS_PER_REQUEST = 2
FIRST_WINDOW_DIVISOR = 20


def _address_topic(address: str) -> str:
    return "0x" + address[2:].lower().rjust(64, "0")


def _topic_address(topic: str) -> str:
    return "0x" + topic[-40:].lower()


class EvmRpc:
    def __init__(self, url: str, timeout: float, name: str):
        self._client = httpx.Client(base_url=url, timeout=http_timeout(timeout))
        self._name = name

    def _post(self, payload):
        try:
            response = self._client.post("", json=payload)
        except httpx.HTTPError as exc:
            raise ProviderError(f"{self._name} node is unreachable") from exc
        if response.status_code == 429:
            raise ProviderError(f"{self._name} node rate limit exceeded")
        if response.status_code >= 400:
            raise ProviderError(f"{self._name} node responded with status {response.status_code}")
        try:
            return response.json()
        except ValueError as exc:
            raise ProviderError(f"{self._name} node returned invalid data") from exc

    def call(self, method: str, params: list):
        body = self._post({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
        if "error" in body:
            raise ProviderError(f"{self._name} node error: {body['error'].get('message', 'unknown')}")
        return body["result"]

    def batch_lenient(self, calls: Sequence[tuple[str, list]]) -> list[tuple[bool, object]]:
        payload = [{"jsonrpc": "2.0", "id": i, "method": m, "params": p} for i, (m, p) in enumerate(calls)]
        body = self._post(payload)
        if not isinstance(body, list):
            raise ProviderError(f"{self._name} node returned invalid data")
        by_id = {item.get("id"): item for item in body}
        outcome: list[tuple[bool, object]] = []
        for i in range(len(calls)):
            item = by_id.get(i)
            if item is None or "error" in item:
                message = (item or {}).get("error", {}).get("message", "missing response")
                outcome.append((False, message))
            else:
                outcome.append((True, item["result"]))
        return outcome

    def batch(self, calls: Sequence[tuple[str, list]]) -> list:
        payload = [{"jsonrpc": "2.0", "id": i, "method": m, "params": p} for i, (m, p) in enumerate(calls)]
        body = self._post(payload)
        if not isinstance(body, list):
            raise ProviderError(f"{self._name} node returned invalid data")
        by_id = {item.get("id"): item for item in body}
        results = []
        for i in range(len(calls)):
            item = by_id.get(i)
            if item is None or "error" in item:
                message = (item or {}).get("error", {}).get("message", "missing response")
                raise ProviderError(f"{self._name} node error: {message}")
            results.append(item["result"])
        return results

    def snapshot(self, address: str, tokens: Sequence[Coin], native_decimals: int) -> tuple[Decimal, int, dict[str, Decimal]]:
        calls: list[tuple[str, list]] = [
            ("eth_getBalance", [address, "latest"]),
            ("eth_getTransactionCount", [address, "latest"]),
        ]
        data = BALANCE_OF + address[2:].lower().rjust(64, "0")
        calls += [("eth_call", [{"to": coin.contract, "data": data}, "latest"]) for coin in tokens]
        results = self.batch(calls)
        native = Decimal(int(results[0], 16)) / Decimal(10) ** native_decimals
        nonce = int(results[1], 16)
        balances = {
            coin.symbol: Decimal(int(raw, 16) if raw and raw != "0x" else 0) / Decimal(10) ** coin.decimals
            for coin, raw in zip(tokens, results[2:])
        }
        return native, nonce, balances

    def token_balances(self, address: str, tokens: Sequence[Coin]) -> dict[str, Decimal]:
        data = BALANCE_OF + address[2:].lower().rjust(64, "0")
        results = self.batch([("eth_call", [{"to": coin.contract, "data": data}, "latest"]) for coin in tokens])
        return {
            coin.symbol: Decimal(int(raw, 16) if raw and raw != "0x" else 0) / Decimal(10) ** coin.decimals
            for coin, raw in zip(tokens, results)
        }

    def _log_calls(self, coin: Coin, address: str, start: int, end: int) -> list[tuple[str, list]]:
        topic = _address_topic(address)
        calls = []
        for topics in ([TRANSFER_TOPIC, topic], [TRANSFER_TOPIC, None, topic]):
            params = {"fromBlock": hex(start), "toBlock": hex(end), "address": coin.contract, "topics": topics}
            calls.append(("eth_getLogs", [params]))
        return calls

    def token_transfers(
        self,
        address: str,
        coin: Coin,
        limit: int,
        window: int,
        max_windows: int,
        days: int | None = None,
        block_seconds: float = 12,
    ) -> list[Transfer]:
        latest = int(self.call("eth_blockNumber", []), 16)
        target = int(days * 86400 / block_seconds) if days else None
        windows: list[tuple[int, int]] = []
        end = latest
        covered = 0
        size = max(1, window // FIRST_WINDOW_DIVISOR)
        while len(windows) < max_windows and end >= 0 and (target is None or covered < target):
            start = max(0, end - size + 1)
            windows.append((start, end))
            covered += end - start + 1
            end = start - 1
            size = min(window, size * 2)
        collected: dict[tuple[str, str], dict] = {}
        failure: ProviderError | None = None
        any_ok = False
        for offset in range(0, len(windows), WINDOWS_PER_REQUEST):
            calls: list[tuple[str, list]] = []
            for start, end in windows[offset : offset + WINDOWS_PER_REQUEST]:
                calls.extend(self._log_calls(coin, address, start, end))
            for ok, result in self.batch_lenient(calls):
                if not ok:
                    failure = ProviderError(f"{self._name} node error: {result}")
                    continue
                any_ok = True
                for log in result:
                    if len(log.get("topics", [])) == 3:
                        collected[(log["transactionHash"], log["logIndex"])] = log
            if failure is not None or (len(collected) >= limit and days is None):
                break
        if failure is not None and not any_ok:
            raise failure
        logs = sorted(collected.values(), key=lambda log: (int(log["blockNumber"], 16), int(log["logIndex"], 16)), reverse=True)[:limit]
        if not logs:
            return []
        blocks = sorted({log["blockNumber"] for log in logs})
        headers = self.batch([("eth_getBlockByNumber", [number, False]) for number in blocks])
        stamps = {number: int(header["timestamp"], 16) for number, header in zip(blocks, headers) if header}
        cutoff = datetime.now(UTC) - timedelta(days=days) if days else None
        transfers = []
        for log in logs:
            value = Decimal(int(log["data"], 16) if log["data"] != "0x" else 0) / Decimal(10) ** coin.decimals
            stamp = stamps.get(log["blockNumber"])
            moment = datetime.fromtimestamp(stamp, UTC) if stamp else None
            if cutoff is not None and moment is not None and moment < cutoff:
                continue
            transfers.append(
                Transfer(
                    asset=coin.symbol,
                    txid=log["transactionHash"],
                    timestamp=moment,
                    sources={_topic_address(log["topics"][1]): value},
                    targets={_topic_address(log["topics"][2]): value},
                )
            )
        return transfers
