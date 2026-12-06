from decimal import Decimal

from app.providers.base import AddressInfo
from tests.conftest import BTC_ADDRESS_A, BTC_ADDRESS_B, ETH_ADDRESS, make_transfer


def create_entity(client, admin_auth, name="Satoshi", category="founder"):
    return client.post(
        "/entities", json={"name": name, "category": category}, headers=admin_auth
    )


def test_entity_write_requires_admin(client, auth, admin_auth):
    payload = {"name": "Binance", "category": "exchange"}
    assert client.post("/entities", json=payload, headers=auth).status_code == 403
    created = client.post("/entities", json=payload, headers=admin_auth)
    assert created.status_code == 201
    assert client.post("/entities", json=payload, headers=admin_auth).status_code == 409
    listed = client.get("/entities", headers=auth)
    assert [e["name"] for e in listed.json()] == ["Binance"]


def test_add_wallet_syncs_via_celery(client, auth, chain_providers):
    chain_providers["btc"].infos[BTC_ADDRESS_A] = AddressInfo(Decimal("57.75"), 3)
    response = client.post(
        "/wallets", json={"chain": "btc", "address": BTC_ADDRESS_A}, headers=auth
    )
    assert response.status_code == 201
    wallet = response.json()
    assert Decimal(wallet["balance"]) == Decimal("57.75")
    assert wallet["tx_count"] == 3
    assert wallet["last_synced_at"] is not None
    snapshots = client.get(f"/wallets/{wallet['id']}/snapshots", headers=auth).json()
    assert len(snapshots) == 1


def test_add_wallet_idempotent(client, auth, chain_providers):
    payload = {"chain": "btc", "address": BTC_ADDRESS_A}
    first = client.post("/wallets", json=payload, headers=auth)
    second = client.post("/wallets", json=payload, headers=auth)
    assert first.status_code == 201
    assert second.status_code == 200
    assert first.json()["id"] == second.json()["id"]


def test_ethereum_address_is_normalized(client, auth, chain_providers):
    response = client.post("/wallets", json={"chain": "eth", "address": ETH_ADDRESS}, headers=auth)
    assert response.status_code == 201
    assert response.json()["address"] == ETH_ADDRESS.lower()


def test_invalid_address_rejected(client, auth, chain_providers):
    assert (
        client.post("/wallets", json={"chain": "btc", "address": "not-an-address-at-all"}, headers=auth).status_code
        == 422
    )
    assert (
        client.post("/wallets", json={"chain": "eth", "address": BTC_ADDRESS_A}, headers=auth).status_code
        == 422
    )


def test_wallet_requires_auth(client):
    assert client.get("/wallets").status_code == 401


def test_admin_assigns_entity_to_wallet(client, auth, admin_auth, chain_providers):
    entity = create_entity(client, admin_auth).json()
    wallet = client.post(
        "/wallets", json={"chain": "btc", "address": BTC_ADDRESS_A}, headers=auth
    ).json()
    assert (
        client.patch(f"/wallets/{wallet['id']}", json={"entity_id": entity["id"]}, headers=auth).status_code
        == 403
    )
    updated = client.patch(
        f"/wallets/{wallet['id']}", json={"entity_id": entity["id"], "label": "genesis"}, headers=admin_auth
    )
    assert updated.status_code == 200
    assert updated.json()["entity"]["name"] == "Satoshi"
    assert client.get(f"/entities/{entity['id']}", headers=auth).json()["wallets_count"] == 1
    filtered = client.get(f"/wallets?entity_id={entity['id']}", headers=auth).json()
    assert len(filtered) == 1


def test_top_holders_sorted_by_balance(client, auth, chain_providers):
    chain_providers["btc"].infos[BTC_ADDRESS_A] = AddressInfo(Decimal("10"), 1)
    chain_providers["btc"].infos[BTC_ADDRESS_B] = AddressInfo(Decimal("500"), 1)
    for address in (BTC_ADDRESS_A, BTC_ADDRESS_B):
        client.post("/wallets", json={"chain": "btc", "address": address}, headers=auth)
    top = client.get("/wallets/top?chain=btc", headers=auth).json()
    assert [w["address"] for w in top] == [BTC_ADDRESS_B, BTC_ADDRESS_A]


def test_wallet_transactions_from_provider(client, auth, chain_providers):
    chain_providers["btc"].transfers[BTC_ADDRESS_A] = [
        make_transfer("tx1", {BTC_ADDRESS_B: 1}, {BTC_ADDRESS_A: 1})
    ]
    wallet = client.post(
        "/wallets", json={"chain": "btc", "address": BTC_ADDRESS_A}, headers=auth
    ).json()
    response = client.get(f"/wallets/{wallet['id']}/transactions", headers=auth)
    assert response.status_code == 200
    assert response.json()[0]["txid"] == "tx1"


def test_wallet_not_found(client, auth):
    assert client.get("/wallets/999", headers=auth).status_code == 404
