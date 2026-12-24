"""Transcription models the user can choose, download and remove."""

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from .config import Config
from .downloads import DownloadError, Downloads, RemoteFile, Step, sha256_of
from .engine import Engine

router = APIRouter(prefix="/api/models/whisper")

MIB = 1024**2
_BASE_URL = (
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1"
)


@dataclass(frozen=True)
class WhisperModel:
    name: str
    size: int
    sha256: str
    accuracy: str
    speed: str
    description: str
    recommended: bool = False

    @property
    def filename(self) -> str:
        return f"ggml-{self.name}.bin"

    @property
    def file(self) -> RemoteFile:
        return RemoteFile(f"{_BASE_URL}/{self.filename}", self.size, self.sha256)


# Part of WHISPER_MODEL_CATALOG in frontend/src-tauri/src/config.rs, smallest first.
CATALOG = [
    WhisperModel(
        name="base",
        size=147_951_465,
        sha256="60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
        accuracy="Decent",
        speed="Very Fast",
        description="Fastest. Expect more mistakes in Indonesian.",
    ),
    WhisperModel(
        name="small-q5_1",
        size=190_085_487,
        sha256="ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
        accuracy="Good",
        speed="Fast",
        description="The small model, compressed. Uses less disk space and memory.",
    ),
    WhisperModel(
        name="small",
        size=487_601_967,
        sha256="1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b",
        accuracy="Good",
        speed="Medium",
        description="A good start for most meetings.",
        recommended=True,
    ),
    WhisperModel(
        name="large-v3-turbo-q5_0",
        size=574_041_195,
        sha256="394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
        accuracy="High",
        speed="Slow",
        description="Most accurate here. Needs a fast computer.",
    ),
]
DEFAULT_MODEL = next(model.name for model in CATALOG if model.recommended)


class ModelStore:
    def __init__(self, config: Config, engine: Engine, downloads: Downloads) -> None:
        self.directory = config.whisper_models_dir
        self.desktop_directory = config.desktop_models_dir
        self.engine = engine
        self.downloads = downloads
        self._lock = threading.Lock()
        # Desktop files that were checked, by path, size and modification time.
        self._checked: dict[tuple[Path, int, int], bool] = {}

    def get(self, name: str) -> WhisperModel:
        for model in CATALOG:
            if model.name == name:
                return model
        raise HTTPException(404, "This model is not in the list.")

    def own_path(self, model: WhisperModel) -> Path:
        return self.directory / model.filename

    def usable_path(self, model: WhisperModel) -> Path | None:
        """Our own file, or else the one the desktop app downloaded. That one is only read."""
        own = self.own_path(model)
        # Files get this name only after their checksum was right.
        if own.is_file() and own.stat().st_size == model.size:
            return own
        if self.desktop_directory:
            shared = self.desktop_directory / model.filename
            if shared.is_file() and self._is_intact(shared, model):
                return shared
        return None

    def available(self) -> list[str]:
        """Models that can be used right now."""
        if not self.engine.installed():
            return []
        return [model.name for model in CATALOG if self.usable_path(model)]

    def describe(self, model: WhisperModel) -> dict[str, Any]:
        path = self.usable_path(model)
        return {
            "name": model.name,
            "path": str(path or self.own_path(model)),
            "size_mb": round(model.size / MIB),
            "accuracy": model.accuracy,
            "speed": model.speed,
            "description": model.description,
            "recommended": model.recommended,
            "status": self._status(model, path),
        }

    def _status(self, model: WhisperModel, path: Path | None) -> Any:
        progress = self.downloads.progress(model.name)
        if progress is not None:
            return {"Downloading": {"progress": progress}}
        if path and self.engine.installed():
            return "Available"
        error = self.downloads.error(model.name)
        if error:
            return {"Error": error}
        own = self.own_path(model)
        if not path and own.is_file():
            return {
                "Corrupted": {"file_size": own.stat().st_size, "expected_min_size": model.size}
            }
        # Also when only the programs are missing: the download then fetches just those.
        return "Missing"

    def download(self, model: WhisperModel) -> None:
        def missing_steps() -> list[Step]:
            steps = self.engine.missing_steps()
            if not self.usable_path(model):
                own = self.own_path(model)
                partial = own.with_name(f"{own.name}.part")
                steps.append(Step(model.file, partial, lambda file: file.replace(own) and None))
            return steps

        self.downloads.start(model.name, missing_steps)

    def _is_intact(self, path: Path, model: WhisperModel) -> bool:
        details = path.stat()
        if details.st_size != model.size:
            return False
        key = (path, details.st_size, details.st_mtime_ns)
        with self._lock:
            if key not in self._checked:
                self._checked[key] = sha256_of(path) == model.sha256
            return self._checked[key]


def _store(request: Request) -> ModelStore:
    return request.app.state.models


@router.get("")
def list_models(request: Request) -> list[dict[str, Any]]:
    store = _store(request)
    return [store.describe(model) for model in CATALOG]


@router.post("/{name}/download", status_code=202)
def download_model(request: Request, name: str) -> dict[str, Any]:
    store = _store(request)
    model = store.get(name)
    try:
        store.download(model)
    except DownloadError as error:
        raise HTTPException(409, str(error)) from None
    return store.describe(model)


@router.delete("/{name}/download", status_code=204)
def cancel_download(request: Request, name: str) -> None:
    store = _store(request)
    store.downloads.cancel(store.get(name).name)


@router.delete("/{name}", status_code=204)
def delete_model(request: Request, name: str) -> None:
    store = _store(request)
    model = store.get(name)
    if store.downloads.progress(name) is not None:
        raise HTTPException(409, "Cancel the download first.")
    if request.app.state.jobs.is_using_model(name):
        raise HTTPException(409, "This model is being used. Wait until the transcription is done.")
    own = store.own_path(model)
    if own.is_file():
        own.unlink()
    elif store.usable_path(model):
        raise HTTPException(
            409, "The desktop app downloaded this model. Remove it in the desktop app."
        )
