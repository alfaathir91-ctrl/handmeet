import dataclasses
import hashlib
import time

import pytest
from fastapi.testclient import TestClient

from handmeet_server import downloads, models
from handmeet_server.app import create_app

from .conftest import BASE_URL

CONTENT = b"model weights"
SMALL = dataclasses.replace(
    next(model for model in models.CATALOG if model.name == "small"),
    size=len(CONTENT),
    sha256=hashlib.sha256(CONTENT).hexdigest(),
)


@pytest.fixture
def small(client, monkeypatch):
    """The client with a tiny `small` model and the programs already installed."""
    monkeypatch.setattr(models, "CATALOG", [SMALL])
    install_programs(client)
    return client


def install_programs(client):
    engine = client.app.state.engine
    for path in (engine.whisper, engine.ffmpeg, engine.vad_model):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()


def status(client):
    return client.get("/api/models/whisper").json()[0]["status"]


def wait_for(client, expected):
    deadline = time.monotonic() + 10
    while status(client) != expected:
        assert time.monotonic() < deadline, status(client)
        time.sleep(0.01)


def test_catalog_shows_size_purpose_and_status(client):
    listed = client.get("/api/models/whisper").json()
    assert [model["name"] for model in listed] == [
        "base",
        "small-q5_1",
        "small",
        "large-v3-turbo-q5_0",
    ]
    assert [model["size_mb"] for model in listed] == [141, 181, 465, 547]
    assert all(model["description"] and model["status"] == "Missing" for model in listed)
    assert [model["name"] for model in listed if model["recommended"]] == ["small"]


def test_download_use_and_delete(small, config, monkeypatch):
    def fetch(file, partial, on_bytes, _cancel):
        assert file.url.endswith("/ggml-small.bin")
        partial.parent.mkdir(parents=True, exist_ok=True)
        partial.write_bytes(CONTENT)
        on_bytes(len(CONTENT))

    monkeypatch.setattr(downloads, "fetch", fetch)
    assert status(small) == "Missing"
    assert small.post("/api/models/whisper/small/download").status_code == 202
    wait_for(small, "Available")
    assert small.get("/api/status").json()["whisper"] == {
        "engine_installed": True,
        "models": ["small"],
    }
    assert small.delete("/api/models/whisper/small").status_code == 204
    assert status(small) == "Missing"
    assert list(config.whisper_models_dir.iterdir()) == []


def test_download_problems_are_shown_and_can_be_retried(small, monkeypatch):
    def fetch(*_args):
        raise downloads.DownloadError("The connection was lost.")

    monkeypatch.setattr(downloads, "fetch", fetch)
    small.post("/api/models/whisper/small/download")
    wait_for(small, {"Error": "The connection was lost."})
    monkeypatch.setattr(small.app.state.models.downloads, "reserve_bytes", 10**18)
    response = small.post("/api/models/whisper/small/download")
    assert response.status_code == 409
    assert "Not enough disk space" in response.json()["detail"]


def test_a_damaged_model_is_not_used(small, config):
    config.whisper_models_dir.mkdir(parents=True)
    (config.whisper_models_dir / "ggml-small.bin").write_bytes(b"half")
    assert status(small) == {"Corrupted": {"file_size": 4, "expected_min_size": len(CONTENT)}}
    assert small.get("/api/status").json()["whisper"]["models"] == []
    assert small.delete("/api/models/whisper/small").status_code == 204
    assert status(small) == "Missing"


def test_desktop_models_are_used_but_never_changed(config, tmp_path, monkeypatch):
    monkeypatch.setattr(models, "CATALOG", [SMALL])
    desktop = tmp_path / "desktop"
    desktop.mkdir()
    model = desktop / "ggml-small.bin"
    model.write_bytes(CONTENT)
    app = create_app(dataclasses.replace(config, desktop_models_dir=desktop))
    with TestClient(app, base_url=BASE_URL) as client:
        # Transcription still needs the programs
        assert status(client) == "Missing"
        install_programs(client)
        assert status(client) == "Available"
        response = client.delete("/api/models/whisper/small")
        assert response.status_code == 409
        assert "desktop app" in response.json()["detail"]
        assert [path.name for path in desktop.iterdir()] == ["ggml-small.bin"]
        model.write_bytes(b"x" * len(CONTENT))
        time.sleep(0.02)
        model.touch()
        assert status(client) == "Missing"


def test_unknown_models_are_rejected(client):
    for method, path in [("POST", "/x/download"), ("DELETE", "/x/download"), ("DELETE", "/..%5Cx")]:
        assert client.request(method, f"/api/models/whisper{path}").status_code == 404
    assert client.put("/api/settings/transcription", json={"model": "x"}).status_code == 404
