import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from .config import Config

# Append only. Each entry moves the database up one `user_version`.
# Column names follow the desktop schema in frontend/src-tauri/migrations.
MIGRATIONS: list[list[str]] = [
    [
        """
        CREATE TABLE meetings (
            id TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE transcripts (
            id TEXT PRIMARY KEY NOT NULL,
            meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
            transcript TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            audio_start_time REAL,
            audio_end_time REAL,
            duration REAL
        )
        """,
        "CREATE INDEX idx_transcripts_meeting ON transcripts(meeting_id, audio_start_time)",
    ],
    [
        # The name of the file inside data/recordings/<meeting id>/
        "ALTER TABLE meetings ADD COLUMN audio_file TEXT",
        "CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)",
    ],
]


class DatabaseTooNewError(RuntimeError):
    pass


class Database:
    def __init__(self, config: Config) -> None:
        self.path = config.database_path
        self.backup_dir = config.backup_dir

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        # isolation_level=None: transactions are always explicit, see transaction().
        connection = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        try:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys = ON")
            # A saved meeting must survive a sudden power loss.
            connection.execute("PRAGMA synchronous = FULL")
            connection.create_function("LOWER_UNICODE", 1, str.lower, deterministic=True)
            yield connection
        finally:
            connection.close()

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            try:
                yield connection
                connection.execute("COMMIT")
            except BaseException:
                if connection.in_transaction:
                    connection.execute("ROLLBACK")
                raise

    def migrate(self, migrations: list[list[str]] = MIGRATIONS) -> Path | None:
        """Brings the schema up to date. Returns the backup made first, if any."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            version = _version(connection)
            if version > len(migrations):
                raise DatabaseTooNewError(
                    "This database was made by a newer HandMeet version. Update HandMeet to open it."
                )
            if version == len(migrations):
                return None
            backup = self.backup(connection, version) if version > 0 else None

        with self.transaction() as connection:
            # Read again: another process may have migrated while we were backing up.
            for number in range(_version(connection), len(migrations)):
                for statement in migrations[number]:
                    connection.execute(statement)
                connection.execute(f"PRAGMA user_version = {number + 1}")
        return backup

    def backup(self, source: sqlite3.Connection, version: int) -> Path:
        self.backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        target_path = self.backup_dir / f"handmeet-v{version}-{stamp}.sqlite3"
        # The backup API also includes changes that are still in the WAL file.
        target = sqlite3.connect(target_path)
        try:
            source.backup(target)
            if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise sqlite3.DatabaseError("The database backup is damaged; migration stopped.")
        finally:
            target.close()
        return target_path


def _version(connection: sqlite3.Connection) -> int:
    return connection.execute("PRAGMA user_version").fetchone()[0]
