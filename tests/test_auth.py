from app.core.security import verify_password
from app.modules.users.models import User


def register(client, username="alice", password="password123"):
    return client.post(
        "/auth/register",
        json={"email": f"{username}@example.com", "username": username, "password": password},
    )


def login(client, username="alice", password="password123"):
    return client.post("/auth/login", data={"username": username, "password": password})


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
    assert me.json()["username"] == "alice"


def test_login_by_email(client):
    register(client)
    assert login(client, "alice@example.com").status_code == 200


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
