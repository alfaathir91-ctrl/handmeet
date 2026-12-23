"""What this computer still needs before HandMeet Web can transcribe and summarize."""

import json
import os
import shutil
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Request

from .config import Config

router = APIRouter()

GIB = 1024**3
# Recording is refused below this (PRD, reliability requirements).
DISK_MINIMUM_BYTES = 2 * GIB
# Room for the transcription and summary models on top of the minimum.
DISK_RECOMMENDED_BYTES = 4 * GIB
PROBE_TIMEOUT_SECONDS = 2
MAX_PROBE_BYTES = 1024 * 1024

# Never send local probes through a system proxy.
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _get_json(port: int, path: str) -> tuple[int, Any] | None:
    """Status code and JSON body, or None when nothing usable answers on that port."""
    try:
        try:
            response = _opener.open(f"http://127.0.0.1:{port}{path}", timeout=PROBE_TIMEOUT_SECONDS)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return response.status, json.loads(response.read(MAX_PROBE_BYTES))
    # OSError covers refused connections and timeouts, ValueError covers non-JSON replies.
    except (OSError, ValueError):
        return None


def whisper_status(config: Config) -> dict[str, Any]:
    models = sorted(path.name for path in config.whisper_models_dir.glob("ggml-*.bin"))
    reply = _get_json(config.whisper_port, "/health")
    health = reply[1].get("status") if reply and isinstance(reply[1], dict) else None
    if health == "ok":
        state = "ready"
    elif health == "loading model":
        state = "loading"
    else:
        state = "not_running"
    return {
        "state": state,
        "port": config.whisper_port,
        "models": models,
        "models_dir": str(config.whisper_models_dir),
    }


def ollama_installed() -> bool:
    if shutil.which("ollama"):
        return True
    local_app_data = os.environ.get("LOCALAPPDATA")
    return bool(local_app_data) and (
        Path(local_app_data) / "Programs" / "Ollama" / "ollama.exe"
    ).is_file()


def ollama_status(config: Config) -> dict[str, Any]:
    reply = _get_json(config.ollama_port, "/api/tags")
    listed = reply[1].get("models") if reply and isinstance(reply[1], dict) else None
    if not isinstance(listed, list):
        state = "not_running" if ollama_installed() else "not_installed"
        return {"state": state, "models": []}
    # Models with a remote host run in Ollama's cloud, which HandMeet does not use.
    models = [
        model["name"]
        for model in listed
        if isinstance(model, dict) and model.get("name") and not model.get("remote_host")
    ]
    return {"state": "ready" if models else "no_model", "models": sorted(models)}


def disk_status(config: Config) -> dict[str, Any]:
    free = shutil.disk_usage(config.data_dir).free
    if free < DISK_MINIMUM_BYTES:
        state = "full"
    elif free < DISK_RECOMMENDED_BYTES:
        state = "low"
    else:
        state = "ready"
    return {
        "state": state,
        "free_bytes": free,
        "minimum_bytes": DISK_MINIMUM_BYTES,
        "recommended_bytes": DISK_RECOMMENDED_BYTES,
        "data_dir": str(config.data_dir),
    }


@router.get("/api/status")
def get_status(request: Request) -> dict[str, Any]:
    config: Config = request.app.state.config
    with ThreadPoolExecutor(max_workers=2) as pool:
        whisper = pool.submit(whisper_status, config)
        ollama = pool.submit(ollama_status, config)
        return {
            "whisper": whisper.result(),
            "ollama": ollama.result(),
            "disk": disk_status(config),
        }
