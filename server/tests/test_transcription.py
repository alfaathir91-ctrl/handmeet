import threading
import time

import pytest
from fastapi.testclient import TestClient

from handmeet_server import transcription
from handmeet_server.app import create_app
from handmeet_server.engine import Cancelled, EngineError, Line

from .conftest import BASE_URL

AUDIO = b"original audio"


@pytest.fixture
def engine(client, monkeypatch):
    """Replaces the programs. `lines` is what the next transcription returns."""
    state = client.app.state

    class FakeEngine:
        lines = [Line("Selamat pagi", 0.0, 1.5), Line("Mari mulai", 2.0, 3.0)]
        calls = []
        started = threading.Event()
        wait_for_cancel = False
        error = None

    fake = FakeEngine()
    fake.calls = []
    fake.started = threading.Event()

    def convert(source, wav, _cancel):
        assert source.read_bytes() == AUDIO
        wav.write_bytes(b"wav")
        return 3.0

    def transcribe(_wav, model, language, on_progress, cancel):
        fake.calls.append((model.name, language))
        on_progress(50)
        fake.started.set()
        if fake.wait_for_cancel:
            assert cancel.wait(10)
            raise Cancelled
        if fake.error:
            raise fake.error
        return fake.lines, "id"

    monkeypatch.setattr(state.engine, "convert", convert)
    monkeypatch.setattr(state.engine, "transcribe", transcribe)
    monkeypatch.setattr(state.models, "available", lambda: ["base", "small"])
    monkeypatch.setattr(
        state.models, "usable_path", lambda model: client.app.state.config.data_dir / model.filename
    )
    return fake


def begin(client, **changes):
    body = {"title": "Rapat", "extension": "mp3", "size_bytes": len(AUDIO), "language": "id"}
    return client.post("/api/import", json={**body, **changes})


def import_audio(client, **changes):
    job_id = begin(client, **changes).json()["job_id"]
    response = client.put(f"/api/import/{job_id}/audio", content=AUDIO)
    assert response.status_code == 202
    return finished(client)


def finished(client):
    deadline = time.monotonic() + 10
    while (job := client.get("/api/jobs/current").json())["state"] == "running":
        assert time.monotonic() < deadline, job
        time.sleep(0.01)
    return job


def texts(client, meeting_id):
    return [line["text"] for line in client.get(f"/api/meetings/{meeting_id}").json()["transcripts"]]


def test_an_imported_file_becomes_a_meeting(client, config, engine):
    assert client.get("/api/jobs/current").json() is None
    job = import_audio(client)
    meeting_id = job["result"]["meeting_id"]
    assert (job["state"], job["kind"]) == ("complete", "import")
    assert job["result"] == {
        "meeting_id": meeting_id,
        "title": "Rapat",
        "segments_count": 2,
        "duration_seconds": 3.0,
    }
    assert engine.calls == [("ggml-small.bin", "id")]

    meeting = client.get(f"/api/meetings/{meeting_id}").json()
    assert [(line["text"], line["audio_start_time"]) for line in meeting["transcripts"]] == [
        ("Selamat pagi", 0.0),
        ("Mari mulai", 2.0),
    ]
    folder = config.recordings_dir / meeting_id
    assert meeting["folder_path"] == str(folder)
    assert (folder / "audio.mp3").read_bytes() == AUDIO
    assert list(config.incoming_dir.iterdir()) == []

    assert client.delete(f"/api/meetings/{meeting_id}").status_code == 204
    assert not folder.exists()


def test_transcribing_again_replaces_the_text_and_keeps_the_audio(client, config, engine):
    meeting_id = import_audio(client)["result"]["meeting_id"]
    path = f"/api/meetings/{meeting_id}/retranscribe"

    engine.lines = [Line("Good morning", 0.0, 1.0)]
    assert client.post(path, json={"language": "en", "model": "base"}).status_code == 202
    job = finished(client)
    assert (job["kind"], job["meeting_id"], job["result"]["language"]) == (
        "retranscription",
        meeting_id,
        "id",
    )
    assert engine.calls[-1] == ("ggml-base.bin", "en")
    assert texts(client, meeting_id) == ["Good morning"]

    # Neither silence nor a failure may destroy the transcript
    engine.lines = []
    client.post(path, json={})
    assert "transcript was kept" in finished(client)["error"]
    engine.error = EngineError("Whisper could not transcribe this file.")
    client.post(path, json={})
    assert finished(client)["error"] == "Whisper could not transcribe this file."
    engine.error = RuntimeError("private words")
    client.post(path, json={})
    assert "private words" not in finished(client)["error"]
    assert texts(client, meeting_id) == ["Good morning"]
    assert (config.recordings_dir / meeting_id / "audio.mp3").read_bytes() == AUDIO


def test_cancel_leaves_nothing_behind(client, config, engine):
    engine.wait_for_cancel = True
    job_id = begin(client).json()["job_id"]
    client.put(f"/api/import/{job_id}/audio", content=AUDIO)
    assert engine.started.wait(10)
    job = client.get("/api/jobs/current").json()
    assert (job["stage"], job["progress_percentage"]) == ("transcribing", 55)

    # One model in memory at a time
    assert begin(client).status_code == 409
    assert client.delete("/api/models/whisper/small").status_code == 409
    assert client.delete("/api/jobs/another").status_code == 204
    assert client.get("/api/jobs/current").json()["state"] == "running"

    assert client.delete(f"/api/jobs/{job_id}").status_code == 204
    assert finished(client)["state"] == "cancelled"
    assert client.get("/api/meetings").json() == []
    assert list(config.incoming_dir.iterdir()) == []


def test_a_meeting_cannot_be_deleted_while_it_is_transcribed(client, engine):
    meeting_id = import_audio(client)["result"]["meeting_id"]
    engine.wait_for_cancel = True
    engine.started.clear()
    job_id = client.post(f"/api/meetings/{meeting_id}/retranscribe", json={}).json()["job_id"]
    assert engine.started.wait(10)
    assert client.delete(f"/api/meetings/{meeting_id}").status_code == 409
    client.delete(f"/api/jobs/{job_id}")
    finished(client)
    assert texts(client, meeting_id) == ["Selamat pagi", "Mari mulai"]


def test_an_upload_that_does_not_match_is_refused(client, config, engine):
    for content in (AUDIO[:-1], AUDIO + b"x"):
        job_id = begin(client).json()["job_id"]
        response = client.put(f"/api/import/{job_id}/audio", content=content)
        assert response.status_code == 409
        assert "file changed" in client.get("/api/jobs/current").json()["error"]
        # The same import cannot be used twice
        assert client.put(f"/api/import/{job_id}/audio", content=AUDIO).status_code == 409
    assert list(config.incoming_dir.iterdir()) == []
    assert engine.calls == []


def test_an_import_without_a_file_does_not_block_the_next(client, engine, monkeypatch):
    first = begin(client).json()["job_id"]
    client.delete(f"/api/jobs/{first}")
    monkeypatch.setattr(transcription, "UPLOAD_START_SECONDS", -1)
    assert begin(client).status_code == 202
    assert begin(client).status_code == 202


def test_audio_may_be_larger_than_other_requests(client, config, engine, monkeypatch):
    large = b"x" * (config.max_body_bytes + 1)
    monkeypatch.setattr(client.app.state.engine, "convert", lambda *_args: 1.0)
    job_id = begin(client, size_bytes=len(large)).json()["job_id"]
    assert client.put(f"/api/import/{job_id}/audio", content=large).status_code == 202
    assert finished(client)["state"] == "complete"


def test_import_problems_are_explained_before_the_upload(client, engine, monkeypatch):
    assert begin(client, extension="exe").status_code == 422
    assert begin(client, extension="../mp3").status_code == 422
    assert begin(client, language="id; rm").status_code == 422
    assert "not downloaded" in begin(client, model="large").json()["detail"]
    assert "Not enough disk space" in begin(client, size_bytes=10**18).json()["detail"]
    monkeypatch.setattr(client.app.state.models, "available", lambda: [])
    assert "Settings > Transcription" in begin(client).json()["detail"]
    assert client.get("/api/jobs/current").json() is None


def test_meetings_without_audio_cannot_be_transcribed_again(client, engine, add_meeting):
    meeting_id = add_meeting()
    assert "folder_path" not in client.get(f"/api/meetings/{meeting_id}/metadata").json()
    assert client.post(f"/api/meetings/{meeting_id}/retranscribe", json={}).status_code == 409
    assert client.post("/api/meetings/nope/retranscribe", json={}).status_code == 404


def test_the_chosen_model_is_remembered(client, config, engine):
    assert client.get("/api/settings/transcription").json() == {"model": "small"}
    assert client.put("/api/settings/transcription", json={"model": "base"}).status_code == 204
    import_audio(client)
    assert engine.calls[-1][0] == "ggml-base.bin"
    with TestClient(create_app(config), base_url=BASE_URL) as restarted:
        assert restarted.get("/api/settings/transcription").json() == {"model": "base"}
    # A saved model that is no longer there falls back to one that is
    client.put("/api/settings/transcription", json={"model": "large-v3-turbo-q5_0"})
    import_audio(client)
    assert engine.calls[-1][0] == "ggml-base.bin"
