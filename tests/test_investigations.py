from tests.conftest import BTC_ADDRESS_A, BTC_ADDRESS_B


def add_wallet(client, auth, address):
    return client.post("/wallets", json={"chain": "btc", "address": address}, headers=auth).json()


def test_investigation_many_to_many_wallets(client, auth, chain_providers):
    case = client.post(
        "/investigations", json={"title": "Case 1", "description": "d"}, headers=auth
    ).json()
    first = add_wallet(client, auth, BTC_ADDRESS_A)
    second = add_wallet(client, auth, BTC_ADDRESS_B)
    for wallet in (first, second):
        response = client.put(f"/investigations/{case['id']}/wallets/{wallet['id']}", headers=auth)
        assert response.status_code == 200
    again = client.put(f"/investigations/{case['id']}/wallets/{first['id']}", headers=auth).json()
    assert [w["id"] for w in again["wallets"]] == [first["id"], second["id"]]

    other_case = client.post("/investigations", json={"title": "Case 2"}, headers=auth).json()
    shared = client.put(f"/investigations/{other_case['id']}/wallets/{first['id']}", headers=auth)
    assert shared.json()["wallets"][0]["id"] == first["id"]

    removed = client.delete(f"/investigations/{case['id']}/wallets/{first['id']}", headers=auth)
    assert [w["id"] for w in removed.json()["wallets"]] == [second["id"]]


def test_investigation_isolated_between_users(client, auth, other_auth, admin_auth):
    case = client.post("/investigations", json={"title": "Private"}, headers=auth).json()
    assert client.get(f"/investigations/{case['id']}", headers=other_auth).status_code == 404
    assert client.get("/investigations", headers=other_auth).json() == []
    assert client.get(f"/investigations/{case['id']}", headers=admin_auth).status_code == 200


def test_update_and_delete_investigation(client, auth):
    case = client.post("/investigations", json={"title": "Case"}, headers=auth).json()
    updated = client.patch(
        f"/investigations/{case['id']}", json={"status": "closed"}, headers=auth
    )
    assert updated.json()["status"] == "closed"
    assert client.delete(f"/investigations/{case['id']}", headers=auth).status_code == 204
    assert client.get(f"/investigations/{case['id']}", headers=auth).status_code == 404


def test_add_unknown_wallet(client, auth):
    case = client.post("/investigations", json={"title": "Case"}, headers=auth).json()
    assert client.put(f"/investigations/{case['id']}/wallets/999", headers=auth).status_code == 404
