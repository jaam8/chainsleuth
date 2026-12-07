import json
from decimal import Decimal

import httpx
import pytest

from app.core.assets import Coin
from app.core.errors import ProviderError
from app.providers.evm import TRANSFER_TOPIC, EvmRpc

USDT = Coin("USDT", "Tether", 6, "0xdac17f958d2ee523a2206206994597c13d831ec7")
ADDRESS = "0x28c6c06298d514db089934071355e5743bf21d60"
PEER = "0xd47a1bdc6872ad2fd16e50149baa9924c653e624"


def topic(address: str) -> str:
    return "0x" + address[2:].rjust(64, "0")


def rpc_with(handler) -> EvmRpc:
    rpc = EvmRpc("https://node.example", 5, "Test")
    rpc._client = httpx.Client(base_url="https://node.example", transport=httpx.MockTransport(handler))
    return rpc


def respond(payload, result_for):
    calls = payload if isinstance(payload, list) else [payload]
    out = [{"jsonrpc": "2.0", "id": c["id"], **result_for(c)} for c in calls]
    return out if isinstance(payload, list) else out[0]


def test_snapshot_decodes_native_nonce_and_token_balances():
    def handler(request):
        payload = json.loads(request.content)

        def result_for(call):
            if call["method"] == "eth_getBalance":
                return {"result": hex(2 * 10**18)}
            if call["method"] == "eth_getTransactionCount":
                return {"result": hex(7)}
            return {"result": hex(1_500_000)}

        return httpx.Response(200, json=respond(payload, result_for))

    native, nonce, tokens = rpc_with(handler).snapshot(ADDRESS, [USDT], 18)
    assert native == Decimal(2) and nonce == 7
    assert tokens == {"USDT": Decimal("1.5")}


def test_empty_token_result_is_zero():
    def handler(request):
        payload = json.loads(request.content)
        return httpx.Response(200, json=respond(payload, lambda call: {"result": "0x"}))

    assert rpc_with(handler).token_balances(ADDRESS, [USDT]) == {"USDT": Decimal(0)}


def log(tx: str, index: int, block: int, sender: str, receiver: str, amount: int, topics: int = 3):
    entry = {
        "transactionHash": tx,
        "logIndex": hex(index),
        "blockNumber": hex(block),
        "topics": [TRANSFER_TOPIC, topic(sender), topic(receiver)][:topics],
        "data": hex(amount),
    }
    return entry


def test_token_transfers_merge_dedupe_sort_and_timestamp():
    outgoing = log("0xa", 1, 100, ADDRESS, PEER, 5_000_000)
    incoming = log("0xb", 2, 120, PEER, ADDRESS, 2_000_000)
    nft = log("0xc", 3, 130, PEER, ADDRESS, 1, topics=4)
    nft["topics"].append(topic(PEER))

    def handler(request):
        payload = json.loads(request.content)

        def result_for(call):
            if call["method"] == "eth_blockNumber":
                return {"result": hex(200)}
            if call["method"] == "eth_getBlockByNumber":
                return {"result": {"timestamp": hex(1_700_000_000 + int(call["params"][0], 16))}}
            topics = call["params"][0]["topics"]
            return {"result": [outgoing, nft] if topics[1] is not None else [incoming, outgoing]}

        return httpx.Response(200, json=respond(payload, result_for))

    transfers = rpc_with(handler).token_transfers(ADDRESS, USDT, limit=10, window=1000, max_windows=1)
    assert [t.txid for t in transfers] == ["0xb", "0xa"]
    assert transfers[0].asset == "USDT"
    assert transfers[0].targets == {ADDRESS: Decimal("2")}
    assert transfers[1].sources == {ADDRESS: Decimal("5")}
    assert transfers[0].timestamp.timestamp() == 1_700_000_000 + 120


def test_archive_limit_ends_history_instead_of_failing():
    def handler(request):
        payload = json.loads(request.content)

        def result_for(call):
            if call["method"] == "eth_blockNumber":
                return {"result": hex(100_000)}
            if call["method"] == "eth_getBlockByNumber":
                return {"result": {"timestamp": hex(1_700_000_000)}}
            if int(call["params"][0]["fromBlock"], 16) < 90_000:
                return {"error": {"code": -32602, "message": "Archive requests require a personal token"}}
            return {"result": [log("0xa", 1, 99_000, ADDRESS, PEER, 1_000_000)] if call["params"][0]["topics"][1] else []}

        return httpx.Response(200, json=respond(payload, result_for))

    transfers = rpc_with(handler).token_transfers(ADDRESS, USDT, limit=10, window=5000, max_windows=8)
    assert [t.txid for t in transfers] == ["0xa"]


def test_failure_on_first_window_is_reported():
    def handler(request):
        payload = json.loads(request.content)

        def result_for(call):
            if call["method"] == "eth_blockNumber":
                return {"result": hex(100)}
            return {"error": {"code": -32000, "message": "boom"}}

        return httpx.Response(200, json=respond(payload, result_for))

    with pytest.raises(ProviderError):
        rpc_with(handler).token_transfers(ADDRESS, USDT, limit=5, window=1000, max_windows=2)


def test_http_errors_are_provider_errors():
    with pytest.raises(ProviderError):
        rpc_with(lambda request: httpx.Response(429)).call("eth_blockNumber", [])
    with pytest.raises(ProviderError):
        rpc_with(lambda request: httpx.Response(500)).call("eth_blockNumber", [])
