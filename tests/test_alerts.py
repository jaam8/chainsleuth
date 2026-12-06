from decimal import Decimal

from app.providers.base import AddressInfo
from app.tasks.wallets import snapshot_wallets
from tests.conftest import BTC_ADDRESS_A


def setup_wallet(client, auth, chain_providers, balance="10"):
    chain_providers["btc"].infos[BTC_ADDRESS_A] = AddressInfo(Decimal(balance), 1)
    return client.post(
        "/wallets", json={"chain": "btc", "address": BTC_ADDRESS_A}, headers=auth
    ).json()


def test_watch_creates_notification_on_large_movement(client, auth, chain_providers):
    wallet = setup_wallet(client, auth, chain_providers)
    watch = client.post(
        "/watches", json={"wallet_id": wallet["id"], "threshold": "1"}, headers=auth
    )
    assert watch.status_code == 201

    chain_providers["btc"].infos[BTC_ADDRESS_A] = AddressInfo(Decimal("7"), 2)
    snapshot_wallets()

    notifications = client.get("/notifications", headers=auth).json()
    assert len(notifications) == 1
    assert notifications[0]["kind"] == "wallet_movement"
    assert "decreased" in notifications[0]["message"]
    assert notifications[0]["is_read"] is False


def test_small_movement_ignored(client, auth, chain_providers):
    wallet = setup_wallet(client, auth, chain_providers)
    client.post("/watches", json={"wallet_id": wallet["id"], "threshold": "5"}, headers=auth)
    chain_providers["btc"].infos[BTC_ADDRESS_A] = AddressInfo(Decimal("11"), 2)
    snapshot_wallets()
    assert client.get("/notifications", headers=auth).json() == []


def test_watch_duplicate_and_isolation(client, auth, other_auth, chain_providers):
    wallet = setup_wallet(client, auth, chain_providers)
    payload = {"wallet_id": wallet["id"], "threshold": "1"}
    assert client.post("/watches", json=payload, headers=auth).status_code == 201
    assert client.post("/watches", json=payload, headers=auth).status_code == 409
    assert client.get("/watches", headers=other_auth).json() == []
    watch_id = client.get("/watches", headers=auth).json()[0]["id"]
    assert client.delete(f"/watches/{watch_id}", headers=other_auth).status_code == 404
    assert client.delete(f"/watches/{watch_id}", headers=auth).status_code == 204


def test_mark_notifications_read(client, auth, chain_providers):
    wallet = setup_wallet(client, auth, chain_providers)
    client.post("/watches", json={"wallet_id": wallet["id"], "threshold": "1"}, headers=auth)
    chain_providers["btc"].infos[BTC_ADDRESS_A] = AddressInfo(Decimal("20"), 2)
    snapshot_wallets()
    notification = client.get("/notifications", headers=auth).json()[0]
    read = client.post(f"/notifications/{notification['id']}/read", headers=auth)
    assert read.json()["is_read"] is True
    assert client.get("/notifications?unread_only=true", headers=auth).json() == []
    assert client.post("/notifications/read-all", headers=auth).json() == {"updated": 0}


def test_watch_unknown_wallet(client, auth):
    response = client.post("/watches", json={"wallet_id": 42, "threshold": "1"}, headers=auth)
    assert response.status_code == 404
