import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx

from app.core.assets import Coin, clamp_days, max_history_days, resolve_coin
from app.core.chains import Chain
from app.providers.bitcoin import MempoolProvider
from app.providers.ethereum import BlockscoutProvider
from app.providers.evm import EvmRpc
from tests.conftest import BNB_ADDRESS, BTC_ADDRESS_A, ETH_ADDRESS, make_transfer

OTHER = "0x1111111111111111111111111111111111111111"
NOW = datetime.now(UTC)


def test_history_limits_per_source():
    assert max_history_days(Chain.BTC, resolve_coin(Chain.BTC, None)) == 365
    assert max_history_days(Chain.ETH, resolve_coin(Chain.ETH, None)) == 365
    assert max_history_days(Chain.ETH, resolve_coin(Chain.ETH, "USDT")) == 1
    assert max_history_days(Chain.BNB, resolve_coin(Chain.BNB, "CAKE")) == 1
    assert max_history_days(Chain.BNB, resolve_coin(Chain.BNB, None)) == 0


def test_clamp_days():
    usdt = resolve_coin(Chain.ETH, "USDT")
    assert clamp_days(Chain.ETH, usdt, 30) == 1
    assert clamp_days(Chain.ETH, usdt, None) is None
    assert clamp_days(Chain.BTC, resolve_coin(Chain.BTC, None), 90) == 90
    assert clamp_days(Chain.BNB, resolve_coin(Chain.BNB, None), 7) is None


def test_wallet_transactions_pass_period_to_provider(client, auth, chain_providers):
    wallet = client.post("/wallets", json={"chain": "btc", "address": BTC_ADDRESS_A}, headers=auth).json()
    chain_providers["btc"].calls.clear()
    response = client.get(f"/wallets/{wallet['id']}/transactions?days=30&limit=150", headers=auth)
    assert response.status_code == 200
    assert chain_providers["btc"].calls[-1] == {"address": BTC_ADDRESS_A, "limit": 150, "asset": "BTC", "days": 30}


def test_token_period_is_clamped_to_what_nodes_can_serve(client, auth, chain_providers):
    wallet = client.post("/wallets", json={"chain": "eth", "address": ETH_ADDRESS}, headers=auth).json()
    chain_providers["eth"].calls.clear()
    client.get(f"/wallets/{wallet['id']}/transactions?asset=USDT&days=90", headers=auth)
    assert chain_providers["eth"].calls[-1]["days"] == 1


def test_period_is_validated(client, auth, chain_providers):
    wallet = client.post("/wallets", json={"chain": "btc", "address": BTC_ADDRESS_A}, headers=auth).json()
    assert client.get(f"/wallets/{wallet['id']}/transactions?days=0", headers=auth).status_code == 422
    assert client.get(f"/wallets/{wallet['id']}/transactions?days=366", headers=auth).status_code == 422
    assert client.get(f"/wallets/{wallet['id']}/transactions?limit=201", headers=auth).status_code == 422


def test_trace_with_period_uses_deeper_history(client, auth, chain_providers):
    root = BTC_ADDRESS_A
    chain_providers["btc"].transfers[root] = [make_transfer("t1", {root: 1}, {"1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3": 1})]
    shallow = client.get(f"/trace?chain=btc&address={root}", headers=auth).json()
    assert shallow["days"] is None
    assert chain_providers["btc"].calls[-1]["limit"] == 50
    deep = client.get(f"/trace?chain=btc&address={root}&days=30", headers=auth).json()
    assert deep["days"] == 30
    assert chain_providers["btc"].calls[-1]["limit"] == 100 and chain_providers["btc"].calls[-1]["days"] == 30


def mempool_tx(txid: str, seconds_ago: int, address: str = BTC_ADDRESS_A):
    stamp = int((NOW - timedelta(seconds=seconds_ago)).timestamp())
    return {
        "txid": txid,
        "status": {"block_time": stamp},
        "vin": [{"prevout": {"scriptpubkey_address": OTHER, "value": 100_000_000}}],
        "vout": [{"scriptpubkey_address": address, "value": 100_000_000}],
    }


def mempool_provider(pages: dict) -> tuple[MempoolProvider, list[str]]:
    requested: list[str] = []

    def handler(request: httpx.Request):
        requested.append(request.url.path)
        return httpx.Response(200, json=pages.get(request.url.path, []))

    provider = MempoolProvider("https://mempool.test/api", 5)
    provider._clients = [httpx.Client(base_url="https://mempool.test/api", transport=httpx.MockTransport(handler))]
    provider._quarantined_until = [0.0]
    return provider, requested


DAY = 86400


def test_bitcoin_follows_pages_until_limit():
    first = [mempool_tx(f"a{i}", DAY + i) for i in range(25)]
    second = [mempool_tx(f"b{i}", 3 * DAY + i) for i in range(25)]
    provider, requested = mempool_provider(
        {f"/api/address/{BTC_ADDRESS_A}/txs": first, f"/api/address/{BTC_ADDRESS_A}/txs/chain/a24": second}
    )
    transfers = provider.get_transfers(BTC_ADDRESS_A, 40)
    assert len(transfers) == 40
    assert len(requested) == 2


def test_bitcoin_stops_at_period_boundary():
    first = [mempool_tx(f"a{i}", DAY // 2 + i) for i in range(25)]
    second = [mempool_tx(f"b{i}", 10 * DAY + i) for i in range(25)]
    third = [mempool_tx("c0", 20 * DAY)]
    provider, requested = mempool_provider(
        {
            f"/api/address/{BTC_ADDRESS_A}/txs": first,
            f"/api/address/{BTC_ADDRESS_A}/txs/chain/a24": second,
            f"/api/address/{BTC_ADDRESS_A}/txs/chain/b24": third,
        }
    )
    transfers = provider.get_transfers(BTC_ADDRESS_A, 200, None, days=7)
    assert len(transfers) == 25
    assert all(t.timestamp >= NOW - timedelta(days=7) for t in transfers)
    assert len(requested) == 2


def blockscout_item(index: int, seconds_ago: int):
    return {
        "hash": f"0x{index:064x}",
        "from": {"hash": OTHER},
        "to": {"hash": ETH_ADDRESS},
        "value": str(10**18),
        "timestamp": (NOW - timedelta(seconds=seconds_ago)).isoformat(),
    }


def blockscout_provider(pages: list[dict]) -> tuple[BlockscoutProvider, list[str]]:
    requested: list[str] = []

    def handler(request: httpx.Request):
        requested.append(str(request.url))
        return httpx.Response(200, json=pages[len(requested) - 1])

    provider = BlockscoutProvider("https://scout.test/api/v2", EvmRpc("https://node.test", 5, "Test"), 5, 5000)
    provider._client = httpx.Client(base_url="https://scout.test/api/v2", transport=httpx.MockTransport(handler))
    return provider, requested


def test_ethereum_native_follows_next_page_params():
    pages = [
        {"items": [blockscout_item(i, DAY + i) for i in range(50)], "next_page_params": {"block_number": 5, "index": 2}},
        {"items": [blockscout_item(100 + i, 2 * DAY + i) for i in range(50)], "next_page_params": None},
    ]
    provider, requested = blockscout_provider(pages)
    transfers = provider.get_transfers(ETH_ADDRESS.lower(), 80)
    assert len(transfers) == 80
    assert len(requested) == 2 and "block_number=5" in requested[1] and "index=2" in requested[1]


def test_ethereum_native_stops_at_period_boundary():
    pages = [
        {"items": [blockscout_item(i, 3600 + i) for i in range(30)] + [blockscout_item(99, 30 * DAY)], "next_page_params": {"block_number": 1}},
        {"items": [blockscout_item(200, 40 * DAY)], "next_page_params": None},
    ]
    provider, requested = blockscout_provider(pages)
    transfers = provider.get_transfers(ETH_ADDRESS.lower(), 200, None, days=7)
    assert len(transfers) == 30
    assert len(requested) == 1


def rpc_recording(ranges: list[tuple[int, int]], latest: int) -> EvmRpc:
    def handler(request: httpx.Request):
        payload = json.loads(request.content)
        calls = payload if isinstance(payload, list) else [payload]
        out = []
        for call in calls:
            if call["method"] == "eth_blockNumber":
                result = hex(latest)
            else:
                ranges.append((int(call["params"][0]["fromBlock"], 16), int(call["params"][0]["toBlock"], 16)))
                result = []
            out.append({"jsonrpc": "2.0", "id": call["id"], "result": result})
        return httpx.Response(200, json=out if isinstance(payload, list) else out[0])

    rpc = EvmRpc("https://node.test", 5, "Test")
    rpc._client = httpx.Client(base_url="https://node.test", transport=httpx.MockTransport(handler))
    return rpc


USDT = Coin("USDT", "Tether", 6, "0xdac17f958d2ee523a2206206994597c13d831ec7")


def test_token_scan_covers_requested_period_and_stops():
    ranges: list[tuple[int, int]] = []
    rpc = rpc_recording(ranges, 1_000_000)
    rpc.token_transfers(ETH_ADDRESS.lower(), USDT, 10, 5000, 40, days=1, block_seconds=12)
    blocks = {r for r in ranges}
    covered = sum(end - start + 1 for start, end in blocks)
    assert covered >= 7200
    assert covered < 7200 + 5000
    assert max(end for _, end in ranges) == 1_000_000


def test_token_scan_without_period_stops_after_enough_results():
    ranges: list[tuple[int, int]] = []
    rpc = rpc_recording(ranges, 1_000_000)
    rpc.token_transfers(ETH_ADDRESS.lower(), USDT, 10, 5000, 6)
    assert len({r for r in ranges}) == 6


def test_bitcoin_falls_back_to_secondary_source_and_remembers_failure():
    calls: list[str] = []

    def primary(request: httpx.Request):
        calls.append("primary")
        raise httpx.ConnectError("down")

    def secondary(request: httpx.Request):
        calls.append("secondary")
        return httpx.Response(200, json=[mempool_tx("s1", DAY)] if request.url.path.endswith("/txs") else [])

    provider = MempoolProvider("https://primary.test/api", 5, ("https://secondary.test/api",))
    provider._clients = [
        httpx.Client(base_url="https://primary.test/api", transport=httpx.MockTransport(primary)),
        httpx.Client(base_url="https://secondary.test/api", transport=httpx.MockTransport(secondary)),
    ]
    first = provider.get_transfers(BTC_ADDRESS_A, 5)
    assert [t.txid for t in first] == ["s1"]
    calls.clear()
    provider.get_transfers(BTC_ADDRESS_A, 5)
    assert calls and set(calls) == {"secondary"}


def test_bitcoin_reports_error_when_every_source_fails():
    def down(request: httpx.Request):
        raise httpx.ConnectError("down")

    provider = MempoolProvider("https://a.test/api", 5, ("https://b.test/api",))
    provider._clients = [httpx.Client(base_url=f"https://{n}.test/api", transport=httpx.MockTransport(down)) for n in "ab"]
    try:
        provider.get_transfers(BTC_ADDRESS_A, 5)
    except Exception as exc:
        assert "unreachable" in str(exc)
    else:
        raise AssertionError("expected a provider error")


def test_dead_host_is_not_retried():
    from app.providers.http import get_json
    from app.core.errors import ProviderError

    attempts = []

    def dead(request: httpx.Request):
        attempts.append(1)
        raise httpx.ConnectTimeout("no route")

    client = httpx.Client(base_url="https://dead.test", transport=httpx.MockTransport(dead))
    try:
        get_json(client, "/x", "dead")
    except ProviderError:
        pass
    assert len(attempts) == 1
