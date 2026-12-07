from decimal import Decimal

from app.core.config import get_settings

from app.modules.investigations.links import adjacency, describe_path, shortest_path
from app.providers.base import AddressInfo
from tests.conftest import BNB_ADDRESS, ETH_ADDRESS, make_transfer

A = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"
B = "12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S"
C = "1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3"
D = "34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo"
E = "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2"
X = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"
Y = "1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF"


def connect(btc, source, target, amount, txid):
    transfer = make_transfer(txid, {source: amount}, {target: amount})
    for address in (source, target):
        btc.transfers.setdefault(address, []).append(transfer)


def make_case(client, auth, chain, addresses, title="Case"):
    case = client.post("/investigations", json={"title": title}, headers=auth).json()
    for address in addresses:
        wallet = client.post("/wallets", json={"chain": chain, "address": address}, headers=auth).json()
        client.put(f"/investigations/{case['id']}/wallets/{wallet['id']}", headers=auth)
    return case["id"]


def links_by_pair(group):
    return {frozenset((link["a"], link["b"])): link for link in group["links"]}


def test_shortest_path_prefers_fewest_hops():
    edges = {(A, X): (Decimal(1), 1), (X, B): (Decimal(1), 1), (A, B): (Decimal(5), 2), (B, Y): (Decimal(1), 1)}
    graph = adjacency(edges)
    assert shortest_path(graph, A, B, 4) == [A, B]
    assert shortest_path(graph, A, Y, 4) == [A, B, Y]
    assert shortest_path(graph, A, Y, 1) is None
    assert shortest_path(graph, A, "missing", 4) is None


def test_describe_path_reports_flow_direction():
    edges = {(A, X): (Decimal(2), 1), (X, B): (Decimal(3), 2)}
    steps, flow = describe_path([A, X, B], edges)
    assert flow == "a_to_b"
    assert [(s["source"], s["target"]) for s in steps] == [(A, X), (X, B)]
    steps, flow = describe_path([B, X, A], edges)
    assert flow == "b_to_a"
    steps, flow = describe_path([A, X, Y], {(A, X): (Decimal(1), 1), (Y, X): (Decimal(1), 1)})
    assert flow == "mixed"


def test_finds_direct_indirect_and_missing_links(client, auth, chain_providers):
    btc = chain_providers["btc"]
    connect(btc, A, X, 1, "t1")
    connect(btc, X, B, 1, "t2")
    connect(btc, C, A, 2, "t3")
    case_id = make_case(client, auth, "btc", [A, B, C, E])
    response = client.get(f"/investigations/{case_id}/links?depth=2", headers=auth)
    assert response.status_code == 200
    group = response.json()["groups"][0]
    assert group["chain"] == "btc" and group["asset"] == "BTC" and group["error"] is None
    links = links_by_pair(group)

    direct = links[frozenset((A, C))]
    assert direct["connected"] and direct["kind"] == "direct" and direct["hops"] == 1
    assert direct["steps"][0]["source"] == C and direct["steps"][0]["target"] == A

    indirect = links[frozenset((A, B))]
    assert indirect["kind"] == "indirect" and indirect["hops"] == 2
    assert indirect["path"] == [A, X, B]
    assert indirect["flow"] == "a_to_b"
    assert Decimal(indirect["steps"][0]["value"]) == Decimal(1)

    assert links[frozenset((B, C))]["hops"] == 3
    isolated = links[frozenset((A, E))]
    assert isolated["connected"] is False and isolated["kind"] == "none" and isolated["path"] == []


def test_shared_counterparties_are_reported(client, auth, chain_providers):
    btc = chain_providers["btc"]
    connect(btc, A, Y, 1, "t1")
    connect(btc, D, Y, 2, "t2")
    case_id = make_case(client, auth, "btc", [A, D])
    group = client.get(f"/investigations/{case_id}/links?depth=1", headers=auth).json()["groups"][0]
    assert [s["address"] for s in group["shared"]] == [Y]
    assert group["shared"][0]["hops"] == {A: 1, D: 1}
    link = group["links"][0]
    assert link["kind"] == "indirect" and link["path"] == [A, Y, D] and link["flow"] == "mixed"


def test_nodes_mark_roots_and_labels(client, auth, admin_auth, chain_providers):
    btc = chain_providers["btc"]
    connect(btc, A, X, 1, "t1")
    connect(btc, X, B, 1, "t2")
    entity = client.post("/entities", json={"name": "Mixer", "category": "other"}, headers=admin_auth).json()
    wallet = client.post("/wallets", json={"chain": "btc", "address": X}, headers=auth).json()
    client.patch(f"/wallets/{wallet['id']}", json={"entity_id": entity["id"]}, headers=admin_auth)
    case_id = make_case(client, auth, "btc", [A, B])
    group = client.get(f"/investigations/{case_id}/links", headers=auth).json()["groups"][0]
    nodes = {n["address"]: n for n in group["nodes"]}
    assert nodes[A]["is_root"] and nodes[B]["is_root"] and not nodes[X]["is_root"]
    assert nodes[X]["entity"] == "Mixer" and nodes[X]["category"] == "other"
    assert nodes[A]["wallet_id"] is not None and nodes[X]["wallet_id"] is None
    assert {(e["source"], e["target"]) for e in group["edges"]} == {(A, X), (X, B)}


def test_needs_two_wallets_and_respects_ownership(client, auth, other_auth, chain_providers):
    single = make_case(client, auth, "btc", [A])
    assert client.get(f"/investigations/{single}/links", headers=auth).status_code == 400
    pair = make_case(client, auth, "btc", [A, B])
    assert client.get(f"/investigations/{pair}/links", headers=other_auth).status_code == 404
    assert client.get("/investigations/999/links", headers=auth).status_code == 404


def test_wallets_on_other_networks_are_skipped(client, auth, chain_providers):
    case = client.post("/investigations", json={"title": "Mixed"}, headers=auth).json()
    for chain, address in (("btc", A), ("btc", B), ("eth", ETH_ADDRESS)):
        wallet = client.post("/wallets", json={"chain": chain, "address": address}, headers=auth).json()
        client.put(f"/investigations/{case['id']}/wallets/{wallet['id']}", headers=auth)
    result = client.get(f"/investigations/{case['id']}/links", headers=auth).json()
    assert [g["chain"] for g in result["groups"]] == ["btc"]
    assert result["skipped"][0]["chain"] == "eth"
    assert "different networks" in result["skipped"][0]["reason"]


def test_unsupported_history_is_reported_per_group(client, auth, chain_providers):
    other = "0x2222222222222222222222222222222222222222"
    case_id = make_case(client, auth, "bnb", [BNB_ADDRESS, other])
    group = client.get(f"/investigations/{case_id}/links", headers=auth).json()["groups"][0]
    assert group["error"] and "paid explorer" in group["error"]
    assert group["links"] == []


def test_token_links_on_bnb(client, auth, chain_providers):
    first, second = BNB_ADDRESS.lower(), "0x2222222222222222222222222222222222222222"
    transfer = make_transfer("t1", {first: 50}, {second: 50})
    for address in (first, second):
        chain_providers["bnb"].transfers[(address, "USDT")] = [transfer]
    case_id = make_case(client, auth, "bnb", [first, second])
    group = client.get(f"/investigations/{case_id}/links?asset=USDT", headers=auth).json()["groups"][0]
    assert group["asset"] == "USDT" and group["error"] is None
    assert group["links"][0]["kind"] == "direct" and group["links"][0]["flow"] == "a_to_b"


def test_period_and_asset_fall_back_per_network(client, auth, chain_providers):
    btc = chain_providers["btc"]
    connect(btc, A, B, 1, "t1")
    case_id = make_case(client, auth, "btc", [A, B])
    btc.calls.clear()
    group = client.get(f"/investigations/{case_id}/links?asset=USDT&days=30", headers=auth).json()["groups"][0]
    assert group["asset"] == "BTC" and group["days"] == 30
    assert all(call["days"] == 30 and call["limit"] == 100 for call in btc.calls)


def test_node_limit_keeps_roots_and_paths(client, auth, chain_providers):
    btc = chain_providers["btc"]
    connect(btc, A, X, 1, "t1")
    connect(btc, X, B, 1, "t2")
    for i in range(30):
        other = f"3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy{i}"
        connect(btc, A, other, 0.001, f"n{i}")
    case_id = make_case(client, auth, "btc", [A, B])
    group = client.get(f"/investigations/{case_id}/links?max_nodes=10&breadth=10", headers=auth).json()["groups"][0]
    addresses = {n["address"] for n in group["nodes"]}
    assert len(addresses) == 10
    assert {A, B, X} <= addresses
    assert group["truncated"] is True
    assert group["links"][0]["path"] == [A, X, B]


def test_parameters_are_validated(client, auth, chain_providers):
    case_id = make_case(client, auth, "btc", [A, B])
    assert client.get(f"/investigations/{case_id}/links?depth=4", headers=auth).status_code == 422
    assert client.get(f"/investigations/{case_id}/links?breadth=1", headers=auth).status_code == 422
    assert client.get(f"/investigations/{case_id}/links?max_nodes=5", headers=auth).status_code == 422
    assert client.get(f"/investigations/{case_id}/links").status_code == 401


def test_infos_not_required_for_links(client, auth, chain_providers):
    chain_providers["btc"].infos[A] = AddressInfo(Decimal(1), 1)
    case_id = make_case(client, auth, "btc", [A, B])
    assert client.get(f"/investigations/{case_id}/links", headers=auth).status_code == 200


def test_unreachable_nodes_do_not_break_the_search(client, auth, chain_providers):
    btc = chain_providers["btc"]
    connect(btc, A, X, 1, "t1")
    connect(btc, X, B, 1, "t2")
    connect(btc, A, Y, 1, "t3")
    btc.fail_on.add(Y)
    case_id = make_case(client, auth, "btc", [A, B])
    group = client.get(f"/investigations/{case_id}/links?depth=2", headers=auth).json()["groups"][0]
    assert group["error"] is None
    assert group["unreachable"] == 1
    assert group["links"][0]["path"] == [A, X, B]


def test_search_fails_only_when_no_wallet_can_be_loaded(client, auth, chain_providers):
    btc = chain_providers["btc"]
    btc.fail_on.update({A, B})
    case_id = make_case(client, auth, "btc", [A, B])
    group = client.get(f"/investigations/{case_id}/links", headers=auth).json()["groups"][0]
    assert group["error"] == "data source is busy"
    assert group["links"] == []


def test_time_limit_returns_partial_result(client, auth, chain_providers, monkeypatch):
    btc = chain_providers["btc"]
    connect(btc, A, B, 1, "t1")
    connect(btc, A, X, 1, "t2")
    monkeypatch.setattr(get_settings(), "links_time_limit_seconds", -1)
    case_id = make_case(client, auth, "btc", [A, B])
    group = client.get(f"/investigations/{case_id}/links?depth=3", headers=auth).json()["groups"][0]
    assert group["error"] is None
    assert group["truncated"] is True
    assert group["links"][0]["kind"] == "direct"
    assert {call["address"] for call in btc.calls} <= {A, B}
