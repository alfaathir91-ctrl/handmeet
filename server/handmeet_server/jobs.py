"""One long task at a time: this computer has room for only one large model in memory."""

import threading
import time
import uuid
from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from .engine import Cancelled, EngineError

router = APIRouter(prefix="/api/jobs")

# A job that waits for a file which never comes must not block the next one.
UPLOAD_START_SECONDS = 30


class Job:
    def __init__(self, kind: str, model: str, meeting_id: str | None) -> None:
        self.id = uuid.uuid4().hex
        self.kind = kind
        self.model = model
        self.meeting_id = meeting_id
        self.state = "running"
        self.stage = "copying"
        self.percentage = 0
        self.message = "Starting..."
        self.result: dict[str, Any] | None = None
        self.error: str | None = None
        self.cancel = threading.Event()
        # Set while the job still waits for its file.
        self.upload_deadline: float | None = None

    def report(self, stage: str, percentage: int, message: str) -> None:
        self.stage, self.percentage, self.message = stage, percentage, message

    def describe(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "state": self.state,
            "meeting_id": self.meeting_id,
            "stage": self.stage,
            "progress_percentage": self.percentage,
            "message": self.message,
            "result": self.result,
            "error": self.error,
        }


class Jobs:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._current: Job | None = None
        self._thread: threading.Thread | None = None

    def create(self, kind: str, model: str, meeting_id: str | None = None) -> Job:
        with self._lock:
            current = self._running()
            if current:
                raise HTTPException(
                    409, "HandMeet is still working on another recording. Wait or cancel it first."
                )
            self._current = Job(kind, model, meeting_id)
            return self._current

    def run(self, job: Job, work: Callable[[], dict[str, Any]], clean_up: Callable[[], None]) -> None:
        """Runs `work` in the background and records how it ended."""

        def target() -> None:
            state, error, result = "failed", None, None
            try:
                result = work()
                state = "complete"
            except Cancelled:
                state = "cancelled"
            except EngineError as problem:
                error = str(problem)
            except Exception as problem:
                # Only the type: the message could hold a file name or meeting text.
                print(f"Transcription failed: {type(problem).__name__}")
                error = "Something went wrong while transcribing. Try again."
            clean_up()
            self.finish(job, state, error, result)

        self._thread = threading.Thread(target=target, daemon=True)
        self._thread.start()

    def finish(
        self, job: Job, state: str, error: str | None = None, result: dict[str, Any] | None = None
    ) -> None:
        with self._lock:
            job.error, job.result = error, result
            # Last, so whoever sees the end also sees the result.
            job.state = state

    def begin_upload(self, job_id: str) -> Job:
        with self._lock:
            job = self._running()
            if job is None or job.id != job_id or job.upload_deadline is None:
                raise HTTPException(409, "This import is no longer waiting for a file. Start again.")
            job.upload_deadline = None
            return job

    def current(self) -> Job | None:
        with self._lock:
            self._running()
            return self._current

    def cancel(self, job_id: str) -> None:
        with self._lock:
            job = self._running()
            if job is None or job.id != job_id:
                return
            job.cancel.set()
            if job.upload_deadline is not None:
                job.state = "cancelled"

    def is_using_model(self, name: str) -> bool:
        with self._lock:
            job = self._running()
            return job is not None and job.model == name

    def is_using_meeting(self, meeting_id: str) -> bool:
        with self._lock:
            job = self._running()
            return job is not None and job.meeting_id == meeting_id

    def stop(self) -> None:
        with self._lock:
            job = self._running()
            if job:
                job.cancel.set()
        if self._thread:
            self._thread.join(10)

    def _running(self) -> Job | None:
        job = self._current
        if job is None or job.state != "running":
            return None
        if job.upload_deadline is not None and time.monotonic() > job.upload_deadline:
            job.state = "cancelled"
            return None
        return job


@router.get("/current")
def get_current(request: Request) -> dict[str, Any] | None:
    """The running job, or how the last one ended."""
    job = request.app.state.jobs.current()
    return job.describe() if job else None


@router.delete("/{job_id}", status_code=204)
def cancel_job(request: Request, job_id: str) -> None:
    request.app.state.jobs.cancel(job_id)
