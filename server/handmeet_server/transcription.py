"""Turns an audio file into a meeting, and transcribes saved meetings again."""

import shutil
import time
import uuid
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints
from starlette.requests import ClientDisconnect

from .config import Config
from .database import Database
from .engine import Cancelled, Engine, EngineError, Line
from .jobs import UPLOAD_START_SECONDS, Job, Jobs
from .meetings import Title, now, save_meeting, save_transcripts
from .models import DEFAULT_MODEL, ModelStore
from .status import DISK_MINIMUM_BYTES

router = APIRouter()

# Same list as AUDIO_EXTENSIONS in frontend/src/constants/audioFormats.ts.
AUDIO_EXTENSIONS = {"mp4", "m4a", "wav", "mp3", "flac", "ogg", "aac", "mkv", "webm", "wma"}
MODEL_SETTING = "transcription_model"


Language = Annotated[str, StringConstraints(pattern=r"^(auto|auto-translate|[a-z]{2,3})$")]


class Transcription(BaseModel):
    language: Language | None = None
    model: str | None = Field(default=None, max_length=100)


class StartImport(Transcription):
    title: Title
    extension: str = Field(max_length=10)
    size_bytes: int = Field(gt=0)


class TranscriptionSettings(BaseModel):
    model: str = Field(max_length=100)


class Transcriber:
    def __init__(
        self, config: Config, database: Database, engine: Engine, models: ModelStore, jobs: Jobs
    ) -> None:
        self.config = config
        self.database = database
        self.engine = engine
        self.models = models
        self.jobs = jobs
        # Imports whose file is still on its way, by job id.
        self.pending: dict[str, StartImport] = {}

    def saved_model(self) -> str:
        with self.database.connect() as db:
            row = db.execute("SELECT value FROM settings WHERE key = ?", (MODEL_SETTING,)).fetchone()
        return row["value"] if row else DEFAULT_MODEL

    def save_model(self, name: str) -> None:
        with self.database.transaction() as db:
            db.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?)"
                " ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                (MODEL_SETTING, name),
            )

    def choose_model(self, requested: str | None) -> str:
        """The requested model, else the saved one, else any model that is ready."""
        available = self.models.available()
        if requested and requested not in available:
            raise HTTPException(409, "This model is not downloaded yet.")
        if not available:
            raise HTTPException(
                409, "No transcription model yet. Download one in Settings > Transcription."
            )
        saved = self.saved_model()
        return requested or (saved if saved in available else available[0])

    def check_disk(self, incoming_bytes: int) -> None:
        self.config.data_dir.mkdir(parents=True, exist_ok=True)
        free = shutil.disk_usage(self.config.data_dir).free
        if free - incoming_bytes < DISK_MINIMUM_BYTES:
            raise HTTPException(
                409, "Not enough disk space. HandMeet keeps 2 GB free. Free up space, then try again."
            )

    def work_dir(self, job: Job) -> Path:
        return self.config.incoming_dir / job.id

    def remove_work_dir(self, job: Job) -> None:
        shutil.rmtree(self.work_dir(job), ignore_errors=True)

    def import_file(self, job: Job, request: StartImport, audio: Path) -> dict[str, Any]:
        lines, duration, _language = self._transcribe(job, audio, request.language)
        meeting_id = f"meeting-{uuid.uuid4()}"
        folder = self.config.recordings_dir / meeting_id
        folder.mkdir(parents=True)
        try:
            audio.replace(folder / audio.name)
            with self.database.transaction() as db:
                save_meeting(db, meeting_id, request.title, audio.name)
                save_transcripts(db, meeting_id, _rows(lines))
        except BaseException:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        return {
            "meeting_id": meeting_id,
            "title": request.title,
            "segments_count": len(lines),
            "duration_seconds": duration,
        }

    def transcribe_again(self, job: Job, audio: Path, language: str | None) -> dict[str, Any]:
        lines, duration, used_language = self._transcribe(job, audio, language)
        if not lines:
            raise EngineError("No speech was found, so the current transcript was kept.")
        with self.database.transaction() as db:
            db.execute("DELETE FROM transcripts WHERE meeting_id = ?", (job.meeting_id,))
            save_transcripts(db, job.meeting_id, _rows(lines))
            db.execute("UPDATE meetings SET updated_at = ? WHERE id = ?", (now(), job.meeting_id))
        return {
            "meeting_id": job.meeting_id,
            "segments_count": len(lines),
            "duration_seconds": duration,
            "language": used_language,
        }

    def _transcribe(
        self, job: Job, audio: Path, language: str | None
    ) -> tuple[list[Line], float, str | None]:
        folder = self.work_dir(job)
        folder.mkdir(parents=True, exist_ok=True)
        model = self.models.usable_path(self.models.get(job.model))
        if model is None:
            raise EngineError("The model file is missing. Download it again.")
        job.report("decoding", 10, "Reading the audio...")
        wav = folder / "speech.wav"
        duration = self.engine.convert(audio, wav, job.cancel)

        def on_progress(percentage: int) -> None:
            job.report("transcribing", 15 + percentage * 80 // 100, "Turning speech into text...")

        on_progress(0)
        lines, used_language = self.engine.transcribe(
            wav, model, language or "auto", on_progress, job.cancel
        )
        if job.cancel.is_set():
            raise Cancelled
        job.report("saving", 98, "Saving the transcript...")
        return lines, duration, used_language


def _rows(lines: list[Line]) -> list[dict[str, Any]]:
    timestamp = now()
    return [
        {
            "text": line.text,
            "timestamp": timestamp,
            "audio_start_time": line.start,
            "audio_end_time": line.end,
            "duration": line.end - line.start,
        }
        for line in lines
    ]


def _transcriber(request: Request) -> Transcriber:
    return request.app.state.transcriber


@router.get("/api/settings/transcription")
def get_settings(request: Request) -> dict[str, str]:
    return {"model": _transcriber(request).saved_model()}


@router.put("/api/settings/transcription", status_code=204)
def put_settings(request: Request, body: TranscriptionSettings) -> None:
    transcriber = _transcriber(request)
    transcriber.save_model(transcriber.models.get(body.model).name)


# Two steps, so a mistake is reported before the browser sends a large file.
@router.post("/api/import", status_code=202)
def start_import(request: Request, body: StartImport) -> dict[str, str]:
    transcriber = _transcriber(request)
    if body.extension.lower() not in AUDIO_EXTENSIONS:
        raise HTTPException(422, "This file type is not supported.")
    model = transcriber.choose_model(body.model)
    transcriber.check_disk(body.size_bytes)
    job = transcriber.jobs.create("import", model)
    job.report("copying", 0, "Copying the file...")
    transcriber.pending = {job.id: body}
    job.upload_deadline = time.monotonic() + UPLOAD_START_SECONDS
    return {"job_id": job.id}


@router.put("/api/import/{job_id}/audio", status_code=202)
async def upload_audio(request: Request, job_id: str) -> dict[str, str]:
    transcriber = _transcriber(request)
    jobs = transcriber.jobs
    job = jobs.begin_upload(job_id)
    details = transcriber.pending.pop(job.id)
    folder = transcriber.work_dir(job)
    audio = folder / f"audio.{details.extension.lower()}"
    problem = "The file could not be copied. Try again."
    try:
        folder.mkdir(parents=True)
        received = 0
        with audio.open("wb") as output:
            async for chunk in request.stream():
                if job.cancel.is_set():
                    raise Cancelled
                received += len(chunk)
                if received > details.size_bytes:
                    break
                output.write(chunk)
                job.report("copying", received * 10 // details.size_bytes, "Copying the file...")
        if received != details.size_bytes:
            problem = "The file changed while it was being copied. Choose it again."
            raise ValueError
    except (Cancelled, ClientDisconnect):
        transcriber.remove_work_dir(job)
        jobs.finish(job, "cancelled")
        raise HTTPException(409, "The import was cancelled.") from None
    except (OSError, ValueError):
        transcriber.remove_work_dir(job)
        jobs.finish(job, "failed", problem)
        raise HTTPException(409, problem) from None
    except BaseException:
        transcriber.remove_work_dir(job)
        jobs.finish(job, "failed", problem)
        raise
    jobs.run(
        job,
        lambda: transcriber.import_file(job, details, audio),
        lambda: transcriber.remove_work_dir(job),
    )
    return {"job_id": job.id}


@router.post("/api/meetings/{meeting_id}/retranscribe", status_code=202)
def start_retranscription(request: Request, meeting_id: str, body: Transcription) -> dict[str, str]:
    transcriber = _transcriber(request)
    with transcriber.database.connect() as db:
        meeting = db.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
    if meeting is None:
        raise HTTPException(404, f"Meeting not found: {meeting_id}")
    audio = transcriber.config.recordings_dir / meeting["id"] / (meeting["audio_file"] or "")
    if not audio.is_file():
        raise HTTPException(409, "This meeting has no audio file to transcribe.")
    model = transcriber.choose_model(body.model)
    # The converted copy needs room too. One hour of speech is about 115 MB.
    transcriber.check_disk(0)
    job = transcriber.jobs.create("retranscription", model, meeting["id"])
    job.report("decoding", 0, "Starting...")
    transcriber.jobs.run(
        job,
        lambda: transcriber.transcribe_again(job, audio, body.language),
        lambda: transcriber.remove_work_dir(job),
    )
    return {"job_id": job.id, "meeting_id": meeting["id"], "message": "Retranscription started"}
