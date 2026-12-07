from app.core.security import verify_password
from app.modules.users.models import User


def register(client, name="alice", password="password123", domain="example.com"):
    return client.post(
        "/auth/register", json={"email": f"{name}@{domain}", "password": password}
    )


def login(client, name="alice", password="password123", domain="example.com"):
    return client.post(
        "/auth/login", data={"username": f"{name}@{domain}", "password": password}
    )


def test_register_hashes_password(client, db):
    response = register(client)
    assert response.status_code == 201
    body = response.json()
    assert body["role"] == "user"
    assert "password" not in body and "password_hash" not in body
    stored = db.get(User, body["id"])
    assert stored.password_hash != "password123"
    assert verify_password("password123", stored.password_hash)


def test_register_duplicate_conflict(client):
    register(client)
    assert register(client).status_code == 409


def test_register_rejects_short_password(client):
    assert register(client, password="short").status_code == 422


def test_login_returns_jwt_and_me_works(client):
    register(client)
    response = login(client)
    assert response.status_code == 200
    token = response.json()["access_token"]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"


def test_username_generated_from_email(client):
    first = register(client, "alice")
    second = register(client, "alice", domain="other.org")
    assert first.json()["username"] == "alice"
    assert second.json()["username"] == "alice2"


def test_register_does_not_accept_or_require_username(client):
    response = client.post(
        "/auth/register", json={"email": "no.name@example.com", "password": "password123"}
    )
    assert response.status_code == 201
    assert response.json()["username"] == "no.name"


def test_login_is_case_insensitive_for_email(client):
    register(client)
    response = client.post(
        "/auth/login", data={"username": "ALICE@Example.com", "password": "password123"}
    )
    assert response.status_code == 200


def test_update_profile_name(client, auth, other_auth):
    changed = client.patch("/users/me", json={"username": "Satoshi_Fan"}, headers=auth)
    assert changed.status_code == 200
    assert changed.json()["username"] == "satoshi_fan"
    taken = client.patch("/users/me", json={"username": "bob"}, headers=other_auth)
    assert taken.status_code == 200
    clash = client.patch("/users/me", json={"username": "satoshi_fan"}, headers=other_auth)
    assert clash.status_code == 409
    assert client.patch("/users/me", json={"username": "x"}, headers=auth).status_code == 422


def test_login_wrong_password(client):
    register(client)
    assert login(client, password="wrongpassword").status_code == 401


def test_protected_endpoint_requires_token(client):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_login_rate_limited(client):
    register(client)
    statuses = [login(client, password="wrongpassword").status_code for _ in range(6)]
    assert statuses[:5] == [401] * 5
    assert statuses[5] == 429


def test_rbac_admin_only_user_list(client, auth, admin_auth):
    assert client.get("/users").status_code == 401
    assert client.get("/users", headers=auth).status_code == 403
    response = client.get("/users", headers=admin_auth)
    assert response.status_code == 200
    assert {u["username"] for u in response.json()} == {"alice", "root"}


def test_admin_can_deactivate_user(client, user, admin_auth, auth):
    response = client.patch(f"/users/{user.id}", json={"is_active": False}, headers=admin_auth)
    assert response.status_code == 200
    assert client.get("/auth/me", headers=auth).status_code == 401


def test_cors_allows_configured_origin_only(client):
    allowed = client.options(
        "/auth/login",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    denied = client.options(
        "/auth/login",
        headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in denied.headers
