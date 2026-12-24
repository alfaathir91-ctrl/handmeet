"""Downloads the real programs and a model, then transcribes real speech in every format.

About 260 MB, so it only runs when asked: set HANDMEET_REAL_ENGINE=1.
"""

import os
import subprocess
import time

import pytest

pytestmark = pytest.mark.skipif(
    not os.environ.get("HANDMEET_REAL_ENGINE"), reason="HANDMEET_REAL_ENGINE is not set"
)

SENTENCE = "Good morning everyone. The budget meeting starts at nine."
SPEAK = """
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SelectVoiceByHints('NotSet', 'NotSet', 0, 'en-US')
$voice.SetOutputToWaveFile($env:SPEECH_FILE)
$voice.Speak($env:SPEECH_TEXT)
$voice.Dispose()
"""


def wait_for(read, done, seconds):
    deadline = time.monotonic() + seconds
    while not done(value := read()):
        assert time.monotonic() < deadline, value
        time.sleep(0.2)
    return value


def test_every_format_is_transcribed(client, config, tmp_path):
    def base_status():
        return client.get("/api/models/whisper").json()[0]["status"]

    assert client.post("/api/models/whisper/base/download").status_code == 202
    ended = wait_for(base_status, lambda status: "Downloading" not in status, 600)
    assert ended == "Available"
    assert list((config.engine_dir / "downloads").iterdir()) == []

    speech = tmp_path / "speech.wav"
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", SPEAK],
        env={**os.environ, "SPEECH_FILE": str(speech), "SPEECH_TEXT": SENTENCE},
        check=True,
    )
    ffmpeg = client.app.state.engine.ffmpeg
    # Silence first, so the times prove that they refer to the original file
    delayed = tmp_path / "audio.wav"
    subprocess.run(
        [ffmpeg, "-loglevel", "error", "-i", speech, "-af", "adelay=5000:all=1", delayed], check=True
    )

    for extension in ("wav", "mp3", "m4a", "mp4", "webm"):
        file = tmp_path / f"audio.{extension}"
        if extension != "wav":
            subprocess.run([ffmpeg, "-loglevel", "error", "-i", delayed, file], check=True)
        content = file.read_bytes()
        body = {"title": extension, "extension": extension, "size_bytes": len(content)}
        job_id = client.post("/api/import", json={**body, "language": "en"}).json()["job_id"]
        assert client.put(f"/api/import/{job_id}/audio", content=content).status_code == 202
        job = wait_for(
            lambda: client.get("/api/jobs/current").json(), lambda job: job["state"] != "running", 180
        )
        assert job["state"] == "complete", (extension, job)
        meeting = client.get(f"/api/meetings/{job['result']['meeting_id']}").json()
        text = " ".join(line["text"] for line in meeting["transcripts"]).lower()
        assert "budget meeting" in text, (extension, text)
        assert 4 <= meeting["transcripts"][0]["audio_start_time"] <= 7, extension

    # A file without speech becomes a meeting without lines, not invented text
    silence = tmp_path / "silence.wav"
    subprocess.run(
        [ffmpeg, "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "20", silence],
        check=True,
    )
    content = silence.read_bytes()
    body = {"title": "Silence", "extension": "wav", "size_bytes": len(content)}
    job_id = client.post("/api/import", json=body).json()["job_id"]
    client.put(f"/api/import/{job_id}/audio", content=content)
    job = wait_for(
        lambda: client.get("/api/jobs/current").json(), lambda job: job["state"] != "running", 180
    )
    assert (job["state"], job["result"]["segments_count"]) == ("complete", 0), job
