import dataclasses

from fastapi.testclient import TestClient

from handmeet_server.app import create_app

from .conftest import BASE_URL


def test_pages_of_the_next_export(client):
    assert client.get("/").text == "home page"
    settings = client.get("/settings")
    assert settings.text == "settings page"
    assert settings.headers["cache-control"] == "no-cache"
    assert client.get("/app.js").headers["content-type"].startswith("text/javascript")
    missing = client.get("/missing")
    assert (missing.status_code, missing.text) == (404, "missing page")


def test_files_outside_the_export_stay_private(client, config):
    assert config.database_path.is_file()
    for path in ("/../data/handmeet.sqlite3", "/%2e%2e/data/handmeet.sqlite3", "/..%5cdata%5chandmeet.sqlite3"):
        assert client.get(path).status_code == 404


def test_unknown_api_answers_json(client):
    response = client.get("/api/nope")
    assert (response.status_code, response.json()) == (404, {"detail": "Not found"})


def test_missing_web_build_is_explained(config, tmp_path):
    config = dataclasses.replace(config, static_dir=tmp_path / "missing")
    with TestClient(create_app(config), base_url=BASE_URL) as client:
        response = client.get("/")
        assert response.status_code == 503
        assert "pnpm build" in response.json()["detail"]
        assert client.get("/api/meetings").status_code == 200


def test_unexpected_errors_do_not_leak_details(config):
    app = create_app(config)
    with TestClient(app, base_url=BASE_URL, raise_server_exceptions=False) as client:
        app.state.database = None
        response = client.get("/api/meetings")
    assert response.status_code == 500
    assert response.json() == {"detail": "HandMeet server error. See the server window."}
