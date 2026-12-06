from decimal import Decimal

from app.modules.trace.service import edges_from_transfers
from tests.conftest import (
    BTC_ADDRESS_A,
    BTC_ADDRESS_B,
    BTC_ADDRESS_C,
    BTC_ADDRESS_D,
    make_transfer,
)


def seed_graph(chain_providers):
    btc = chain_providers["btc"]
    outgoing = make_transfer("tx1", {BTC_ADDRESS_A: 2}, {BTC_ADDRESS_B: "1.5", BTC_ADDRESS_A: "0.4"})
    incoming = make_transfer("tx2", {BTC_ADDRESS_C: 1}, {BTC_ADDRESS_A: 1})
    onward = make_transfer("tx3", {BTC_ADDRESS_B: 1}, {BTC_ADDRESS_D: 1})
    btc.transfers[BTC_ADDRESS_A] = [outgoing, incoming]
    btc.transfers[BTC_ADDRESS_B] = [outgoing, onward]


def test_edges_split_inputs_proportionally():
    transfer = make_transfer("tx", {"a": 3, "b": 1}, {"t": 4})
    edges = edges_from_transfers("t", [transfer])
    assert edges[("a", "t")][0] == Decimal(3)
    assert edges[("b", "t")][0] == Decimal(1)


def test_trace_depth_one(client, auth, chain_providers):
    seed_graph(chain_providers)
    response = client.get(f"/trace?chain=btc&address={BTC_ADDRESS_A}&depth=1", headers=auth)
    assert response.status_code == 200
    graph = response.json()
    addresses = {n["address"] for n in graph["nodes"]}
    assert addresses == {BTC_ADDRESS_A, BTC_ADDRESS_B, BTC_ADDRESS_C}
    pairs = {(e["source"], e["target"]) for e in graph["edges"]}
    assert pairs == {(BTC_ADDRESS_A, BTC_ADDRESS_B), (BTC_ADDRESS_C, BTC_ADDRESS_A)}


def test_trace_depth_two_reaches_further_nodes(client, auth, chain_providers):
    seed_graph(chain_providers)
    graph = client.get(
        f"/trace?chain=btc&address={BTC_ADDRESS_A}&depth=2", headers=auth
    ).json()
    depths = {n["address"]: n["depth"] for n in graph["nodes"]}
    assert depths[BTC_ADDRESS_D] == 2


def test_trace_labels_known_entities(client, auth, admin_auth, chain_providers):
    seed_graph(chain_providers)
    entity = client.post(
        "/entities", json={"name": "Exchange", "category": "exchange"}, headers=admin_auth
    ).json()
    wallet = client.post(
        "/wallets", json={"chain": "btc", "address": BTC_ADDRESS_B}, headers=auth
    ).json()
    client.patch(f"/wallets/{wallet['id']}", json={"entity_id": entity["id"]}, headers=admin_auth)
    graph = client.get(f"/trace?chain=btc&address={BTC_ADDRESS_A}", headers=auth).json()
    labelled = {n["address"]: n for n in graph["nodes"]}
    assert labelled[BTC_ADDRESS_B]["entity"] == "Exchange"
    assert labelled[BTC_ADDRESS_B]["category"] == "exchange"


def test_trace_respects_max_nodes(client, auth, chain_providers):
    seed_graph(chain_providers)
    graph = client.get(
        f"/trace?chain=btc&address={BTC_ADDRESS_A}&depth=3&max_nodes=2", headers=auth
    ).json()
    assert len(graph["nodes"]) == 2
    assert graph["truncated"] is True


def test_trace_invalid_address(client, auth, chain_providers):
    response = client.get("/trace?chain=btc&address=bad", headers=auth)
    assert response.status_code == 400


def test_trace_requires_auth(client):
    assert client.get(f"/trace?chain=btc&address={BTC_ADDRESS_A}").status_code == 401
