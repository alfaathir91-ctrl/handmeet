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
    whisper_port: int = 8178
    ollama_port: int = 11434
    max_body_bytes: int = 20 * 1024 * 1024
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

    @classmethod
    def from_env(cls) -> "Config":
        return cls(
            port=int(os.environ.get("HANDMEET_PORT", DEFAULT_PORT)),
            data_dir=Path(os.environ.get("HANDMEET_DATA_DIR", SERVER_DIR / "data")).resolve(),
        )
