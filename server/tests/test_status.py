import dataclasses
import json
import threading
from collections import namedtuple
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from handmeet_server import status

Usage = namedtuple("Usage", "total used free")


@pytest.fixture
def fake_service():
    """A local service that answers every request with the given status and body."""
    servers = []

    def start(code, body):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(code)
                self.end_headers()
                self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())

            def log_message(self, *_args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        return server.server_port

    yield start
    for server in servers:
        server.shutdown()
        server.server_close()


def test_endpoint_reports_every_part(client, config, monkeypatch):
    monkeypatch.setattr(status, "ollama_installed", lambda: False)
    body = client.get("/api/status").json()
    assert body["whisper"] == {"engine_installed": False, "models": []}
    assert body["ollama"] == {"state": "not_installed", "models": []}
    assert body["disk"]["data_dir"] == str(config.data_dir)
    assert body["disk"]["free_bytes"] > 0


def test_ollama_states(config, fake_service, monkeypatch):
    def check(body):
        return status.ollama_status(dataclasses.replace(config, ollama_port=fake_service(200, body)))

    local = {"name": "qwen3.5:2b"}
    cloud = {"name": "big:cloud", "remote_host": "https://ollama.com"}
    assert check({"models": [cloud, local]}) == {"state": "ready", "models": ["qwen3.5:2b"]}
    assert check({"models": [cloud]}) == {"state": "no_model", "models": []}
    assert check({"models": []}) == {"state": "no_model", "models": []}
    monkeypatch.setattr(status, "ollama_installed", lambda: True)
    assert status.ollama_status(config)["state"] == "not_running"


@pytest.mark.parametrize(
    ("free", "state"),
    [
        (status.DISK_MINIMUM_BYTES - 1, "full"),
        (status.DISK_MINIMUM_BYTES, "low"),
        (status.DISK_RECOMMENDED_BYTES, "ready"),
    ],
)
def test_disk_states(config, monkeypatch, free, state):
    monkeypatch.setattr(status.shutil, "disk_usage", lambda _path: Usage(0, 0, free))
    assert status.disk_status(config)["state"] == state
