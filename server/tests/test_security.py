import pytest
from fastapi.testclient import TestClient
from starlette.routing import WebSocketRoute
from starlette.websockets import WebSocket, WebSocketDisconnect

from handmeet_server.app import create_app
from handmeet_server.config import HOST

from .conftest import BASE_URL


def test_server_only_listens_on_this_computer():
    assert HOST == "127.0.0.1"


@pytest.mark.parametrize("host", ["evil.example", "localhost", "localhost:9999", "192.168.1.5:5168"])
def test_other_hosts_are_rejected(client, host):
    assert client.get("/api/meetings", headers={"host": host}).status_code == 403


@pytest.mark.parametrize(
    "origin", ["https://evil.example", "http://localhost:3000", "https://localhost:5168", "null"]
)
def test_other_origins_are_rejected(client, origin):
    response = client.post("/api/meetings", json={"title": "x"}, headers={"origin": origin})
    assert response.status_code == 403
    assert client.get("/api/meetings").json() == []


def test_own_origins_are_accepted(client):
    for host in ("localhost:5168", "127.0.0.1:5168"):
        headers = {"host": host, "origin": f"http://{host}"}
        assert client.get("/api/meetings", headers=headers).status_code == 200


def test_cross_site_subresources_are_rejected_but_links_work(client):
    embedded = {"sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors"}
    link = {"sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate"}
    assert client.get("/api/meetings", headers=embedded).status_code == 403
    assert client.get("/", headers=link).status_code == 200


def test_websocket_from_another_site_is_rejected(config):
    app = create_app(config)

    # No WebSocket route exists yet, so add one to prove the check runs first.
    async def echo(websocket: WebSocket):
        await websocket.accept()
        await websocket.send_text("hello")
        await websocket.close()

    app.router.routes.insert(0, WebSocketRoute("/ws", echo))
    with TestClient(app, base_url=BASE_URL) as client:
        own = {"host": "localhost:5168", "origin": BASE_URL}
        with client.websocket_connect("/ws", headers=own) as socket:
            assert socket.receive_text() == "hello"
        for headers in [{**own, "origin": "https://evil.example"}, {**own, "host": "evil.example"}]:
            with pytest.raises(WebSocketDisconnect):
                with client.websocket_connect("/ws", headers=headers):
                    pass


def test_large_bodies_are_rejected(client):
    assert client.post("/api/meetings", json={"title": "x" * 20_000}).status_code == 413

    def chunks():
        for _ in range(20):
            yield b"x" * 1_000

    # No Content-Length header, so only counting the received bytes can catch it
    assert client.post("/api/meetings", content=chunks()).status_code == 413
    assert client.get("/api/meetings").json() == []


def test_responses_cannot_be_framed_or_sniffed(client):
    headers = client.get("/").headers
    assert headers["x-frame-options"] == "DENY"
    assert headers["x-content-type-options"] == "nosniff"
