import pytest
from fastapi.testclient import TestClient

from handmeet_server.app import create_app
from handmeet_server.config import Config

BASE_URL = "http://localhost:5168"


@pytest.fixture
def config(tmp_path):
    static_dir = tmp_path / "out"
    static_dir.mkdir()
    (static_dir / "index.html").write_text("home page")
    (static_dir / "settings.html").write_text("settings page")
    (static_dir / "404.html").write_text("missing page")
    (static_dir / "app.js").write_text("1")
    # Port 9 has no listener, so tests never depend on a real Whisper or Ollama.
    return Config(
        data_dir=tmp_path / "data",
        static_dir=static_dir,
        whisper_port=9,
        ollama_port=9,
        max_body_bytes=10_000,
    )


@pytest.fixture
def client(config):
    with TestClient(create_app(config), base_url=BASE_URL) as test_client:
        yield test_client


@pytest.fixture
def add_meeting(client):
    def add(title="Weekly sync", lines=()):
        transcripts = [
            {
                "id": f"local-{index}",
                "text": text,
                "timestamp": f"10:00:{index:02}",
                "audio_start_time": float(index),
                "audio_end_time": index + 0.5,
                "duration": 0.5,
            }
            for index, text in enumerate(lines)
        ]
        response = client.post("/api/meetings", json={"title": title, "transcripts": transcripts})
        assert response.status_code == 201
        return response.json()["meeting_id"]

    return add
