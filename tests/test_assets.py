from decimal import Decimal

import pytest

from app.core.assets import coins, resolve_coin
from app.core.chains import Chain
from app.core.errors import BadRequest
from app.providers.base import AddressInfo
from app.tasks.wallets import snapshot_wallets
from tests.conftest import BNB_ADDRESS, BTC_ADDRESS_A, ETH_ADDRESS, make_transfer

OTHER = "0x1111111111111111111111111111111111111111"


def add_wallet(client, auth, chain, address):
    return client.post("/wallets", json={"chain": chain, "address": address}, headers=auth)


def test_each_evm_chain_has_five_coins():
    assert [c.symbol for c in coins(Chain.ETH)] == ["ETH", "USDT", "USDC", "WBTC", "LINK"]
    assert [c.symbol for c in coins(Chain.BNB)] == ["BNB", "USDT", "USDC", "BTCB", "CAKE"]
    assert [c.symbol for c in coins(Chain.BTC)] == ["BTC"]


def test_resolve_coin_defaults_to_native_and_is_case_insensitive():
    assert resolve_coin(Chain.BNB, None).symbol == "BNB"
    assert resolve_coin(Chain.ETH, "usdt").contract.startswith("0xdac17")
    with pytest.raises(BadRequest):
        resolve_coin(Chain.BTC, "USDT")


def test_bnb_wallet_syncs_native_and_token_balances(client, auth, chain_providers):
    chain_providers["bnb"].infos[BNB_ADDRESS.lower()] = AddressInfo(
        Decimal("3.5"), 12, {"USDT": Decimal("2000"), "USDC": Decimal("10"), "BTCB": Decimal("0.5"), "CAKE": Decimal("7")}
    )
    response = add_wallet(client, auth, "bnb", BNB_ADDRESS)
    assert response.status_code == 201
    wallet = response.json()
    assert wallet["chain"] == "bnb" and wallet["native_asset"] == "BNB"
    assert wallet["address"] == BNB_ADDRESS.lower()
    balances = {b["asset"]: Decimal(b["balance"]) for b in wallet["balances"]}
    assert list(balances) == ["BNB", "USDT", "USDC", "BTCB", "CAKE"]
    assert balances["BNB"] == Decimal("3.5") and balances["USDT"] == Decimal("2000")


def test_same_address_is_separate_wallet_per_chain(client, auth, chain_providers):
    eth = add_wallet(client, auth, "eth", ETH_ADDRESS).json()
    bnb = add_wallet(client, auth, "bnb", ETH_ADDRESS).json()
    assert eth["id"] != bnb["id"]
    assert [b["asset"] for b in eth["balances"]] == ["ETH", "USDT", "USDC", "WBTC", "LINK"]


def test_bitcoin_wallet_only_has_native_coin(client, auth, chain_providers):
    wallet = add_wallet(client, auth, "btc", BTC_ADDRESS_A).json()
    assert [b["asset"] for b in wallet["balances"]] == ["BTC"]


def test_unknown_token_balances_keep_previous_values(client, auth, chain_providers):
    chain_providers["eth"].infos[ETH_ADDRESS.lower()] = AddressInfo(Decimal(1), 1, {"USDT": Decimal("50")})
    wallet = add_wallet(client, auth, "eth", ETH_ADDRESS).json()
    chain_providers["eth"].infos[ETH_ADDRESS.lower()] = AddressInfo(Decimal(2), 2, None)
    client.post(f"/wallets/{wallet['id']}/sync", headers=auth)
    refreshed = client.get(f"/wallets/{wallet['id']}", headers=auth).json()
    balances = {b["asset"]: Decimal(b["balance"]) for b in refreshed["balances"]}
    assert balances["ETH"] == Decimal(2)
    assert balances["USDT"] == Decimal("50")


def test_snapshots_are_stored_per_asset(client, auth, chain_providers):
    chain_providers["bnb"].infos[BNB_ADDRESS.lower()] = AddressInfo(Decimal(1), 1, {"USDT": Decimal("100")})
    wallet = add_wallet(client, auth, "bnb", BNB_ADDRESS).json()
    native = client.get(f"/wallets/{wallet['id']}/snapshots", headers=auth).json()
    usdt = client.get(f"/wallets/{wallet['id']}/snapshots?asset=usdt", headers=auth).json()
    assert [s["asset"] for s in native] == ["BNB"]
    assert [(s["asset"], Decimal(s["balance"])) for s in usdt] == [("USDT", Decimal(100))]
    assert client.get(f"/wallets/{wallet['id']}/snapshots?asset=DOGE", headers=auth).status_code == 400


def test_token_transactions_are_returned(client, auth, chain_providers):
    chain_providers["bnb"].transfers[(BNB_ADDRESS.lower(), "USDT")] = [
        make_transfer("t1", {OTHER: 5}, {BNB_ADDRESS.lower(): 5})
    ]
    wallet = add_wallet(client, auth, "bnb", BNB_ADDRESS).json()
    response = client.get(f"/wallets/{wallet['id']}/transactions?asset=USDT", headers=auth)
    assert response.status_code == 200
    assert response.json()[0]["txid"] == "t1"
    assert client.get(f"/wallets/{wallet['id']}/transactions?asset=XRP", headers=auth).status_code == 400


def test_native_bnb_history_reports_not_supported(client, auth, chain_providers):
    wallet = add_wallet(client, auth, "bnb", BNB_ADDRESS).json()
    response = client.get(f"/wallets/{wallet['id']}/transactions", headers=auth)
    assert response.status_code == 501
    assert "paid explorer" in response.json()["detail"]


def test_watch_on_token_notifies_only_for_that_token(client, auth, chain_providers):
    address = BNB_ADDRESS.lower()
    chain_providers["bnb"].infos[address] = AddressInfo(Decimal(1), 1, {"USDT": Decimal("100")})
    wallet = add_wallet(client, auth, "bnb", BNB_ADDRESS).json()
    created = client.post("/watches", json={"wallet_id": wallet["id"], "asset": "USDT", "threshold": "50"}, headers=auth)
    assert created.status_code == 201 and created.json()["asset"] == "USDT"

    chain_providers["bnb"].infos[address] = AddressInfo(Decimal(5), 1, {"USDT": Decimal("100")})
    snapshot_wallets()
    assert client.get("/notifications", headers=auth).json() == []

    chain_providers["bnb"].infos[address] = AddressInfo(Decimal(5), 1, {"USDT": Decimal("400")})
    snapshot_wallets()
    notifications = client.get("/notifications", headers=auth).json()
    assert len(notifications) == 1
    assert "USDT" in notifications[0]["message"] and "increased" in notifications[0]["message"]


def test_watch_defaults_to_native_and_allows_one_per_asset(client, auth, chain_providers):
    wallet = add_wallet(client, auth, "eth", ETH_ADDRESS).json()
    first = client.post("/watches", json={"wallet_id": wallet["id"], "threshold": "1"}, headers=auth)
    assert first.json()["asset"] == "ETH"
    assert client.post("/watches", json={"wallet_id": wallet["id"], "threshold": "2"}, headers=auth).status_code == 409
    other = client.post("/watches", json={"wallet_id": wallet["id"], "asset": "LINK", "threshold": "2"}, headers=auth)
    assert other.status_code == 201
    bad = client.post("/watches", json={"wallet_id": wallet["id"], "asset": "CAKE", "threshold": "2"}, headers=auth)
    assert bad.status_code == 400


def test_trace_follows_token_flows(client, auth, chain_providers):
    root = BNB_ADDRESS.lower()
    chain_providers["bnb"].transfers[(root, "USDT")] = [make_transfer("t1", {root: 100}, {OTHER: 100})]
    response = client.get(f"/trace?chain=bnb&address={BNB_ADDRESS}&asset=USDT", headers=auth)
    assert response.status_code == 200
    graph = response.json()
    assert graph["asset"] == "USDT"
    assert {n["address"] for n in graph["nodes"]} == {root, OTHER}
    assert client.get(f"/trace?chain=bnb&address={BNB_ADDRESS}", headers=auth).status_code == 501
    assert client.get(f"/trace?chain=bnb&address={BNB_ADDRESS}&asset=XRP", headers=auth).status_code == 400
