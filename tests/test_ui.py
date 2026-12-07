from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.spa import SPAStaticFiles


def build_client(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>ChainSleuth</html>")
    (tmp_path / "assets" / "main-abc123.js").write_text("console.log(1)")
    app = FastAPI()
    app.mount("/app", SPAStaticFiles(directory=tmp_path, html=True), name="webui")
    return TestClient(app)


def test_root_redirects_to_app(client):
    response = client.get("/", follow_redirects=False)
    assert response.status_code in (302, 307)
    assert response.headers["location"] == "/app/"


def test_index_is_served_without_caching(tmp_path):
    response = build_client(tmp_path).get("/app/")
    assert response.status_code == 200
    assert "ChainSleuth" in response.text
    assert response.headers["cache-control"] == "no-cache"


def test_unknown_route_falls_back_to_index(tmp_path):
    response = build_client(tmp_path).get("/app/trade/BTC")
    assert response.status_code == 200
    assert "ChainSleuth" in response.text


def test_hashed_assets_are_cached_forever(tmp_path):
    response = build_client(tmp_path).get("/app/assets/main-abc123.js")
    assert response.status_code == 200
    assert "immutable" in response.headers["cache-control"]
