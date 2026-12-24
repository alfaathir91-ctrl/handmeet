import os
from dataclasses import dataclass, field
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent.parent

# Not configurable on purpose: meetings must never be reachable from another device.
HOST = "127.0.0.1"
DEFAULT_PORT = 5168


@dataclass(frozen=True)
class Config:
    port: int = DEFAULT_PORT
    data_dir: Path = SERVER_DIR / "data"
    # Output of `pnpm build` in frontend/
    static_dir: Path = SERVER_DIR.parent / "frontend" / "out"
    ollama_port: int = 11434
    max_body_bytes: int = 20 * 1024 * 1024
    # Same limit as the desktop app, for imported audio only.
    max_audio_bytes: int = 20 * 1024 * 1024 * 1024
    # Models the desktop app already downloaded. HandMeet Web only reads them.
    desktop_models_dir: Path | None = None
    allowed_hosts: frozenset[str] = field(init=False)

    def __post_init__(self) -> None:
        hosts = frozenset({f"127.0.0.1:{self.port}", f"localhost:{self.port}"})
        object.__setattr__(self, "allowed_hosts", hosts)

    @property
    def database_path(self) -> Path:
        return self.data_dir / "handmeet.sqlite3"

    @property
    def backup_dir(self) -> Path:
        return self.data_dir / "backups"

    @property
    def whisper_models_dir(self) -> Path:
        return self.data_dir / "models" / "whisper"

    @property
    def engine_dir(self) -> Path:
        return self.data_dir / "engine"

    @property
    def recordings_dir(self) -> Path:
        return self.data_dir / "recordings"

    @property
    def incoming_dir(self) -> Path:
        """Files of unfinished work, emptied at every start."""
        return self.data_dir / "incoming"

    @classmethod
    def from_env(cls) -> "Config":
        app_data = os.environ.get("APPDATA")
        return cls(
            port=int(os.environ.get("HANDMEET_PORT", DEFAULT_PORT)),
            data_dir=Path(os.environ.get("HANDMEET_DATA_DIR", SERVER_DIR / "data")).resolve(),
            desktop_models_dir=Path(app_data, "com.meetily.ai", "models") if app_data else None,
        )
