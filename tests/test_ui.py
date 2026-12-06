def test_root_redirects_to_ui(client):
    response = client.get("/", follow_redirects=False)
    assert response.status_code in (302, 307)
    assert response.headers["location"] == "/ui/"


def test_ui_index_served(client):
    response = client.get("/ui/")
    assert response.status_code == 200
    assert "ChainSleuth" in response.text
    assert response.headers["content-type"].startswith("text/html")


def test_ui_assets_served(client):
    assert client.get("/ui/js/main.js").status_code == 200
    assert client.get("/ui/style.css").status_code == 200
