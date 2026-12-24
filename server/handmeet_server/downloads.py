"""Downloads large files one at a time, resuming where a broken connection stopped."""

import hashlib
import http.client
import shutil
import threading
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

CHUNK_BYTES = 256 * 1024
TIMEOUT_SECONDS = 20
# Pauses between attempts. The count restarts whenever an attempt makes progress.
RETRY_SECONDS = (1, 3, 10, 20, 30)
MIB = 1024**2


class DownloadCancelled(Exception):
    pass


class DownloadError(Exception):
    """The message is shown to the user."""


@dataclass(frozen=True)
class RemoteFile:
    url: str
    size: int
    sha256: str


@dataclass(frozen=True)
class Step:
    """One file to fetch. `install` turns the checked download into its final form."""

    file: RemoteFile
    partial: Path
    install: Callable[[Path], None]


def sha256_of(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def fetch(
    file: RemoteFile, partial: Path, on_bytes: Callable[[int], None], cancel: threading.Event
) -> None:
    """Leaves the complete, checked file at `partial`. An interrupted one stays for next time."""
    partial.parent.mkdir(parents=True, exist_ok=True)
    failures = 0
    while True:
        before = _size(partial)
        if before > file.size:
            partial.unlink()
            before = 0
        on_bytes(before)
        if before == file.size:
            break
        try:
            _receive(file, partial, before, on_bytes, cancel)
        except urllib.error.HTTPError as error:
            error.close()
            if error.code < 500 and error.code not in (408, 429):
                raise DownloadError(f"The download site refused the file ({error.code}).") from None
        # HTTPException covers a connection that closes in the middle of the file.
        except (OSError, http.client.HTTPException) as error:
            if isinstance(error, OSError) and _is_disk_full(error):
                raise DownloadError("The disk is full. Free up space, then try again.") from None
        if cancel.is_set():
            raise DownloadCancelled
        if _size(partial) > before:
            failures = 0
            continue
        if failures == len(RETRY_SECONDS):
            raise DownloadError(
                "The connection was lost. Check the internet, then try again to continue the download."
            )
        if cancel.wait(RETRY_SECONDS[failures]):
            raise DownloadCancelled
        failures += 1

    if sha256_of(partial) != file.sha256:
        partial.unlink()
        raise DownloadError("The downloaded file was damaged and has been removed. Try again.")


def _receive(
    file: RemoteFile,
    partial: Path,
    start: int,
    on_bytes: Callable[[int], None],
    cancel: threading.Event,
) -> None:
    request = urllib.request.Request(file.url, headers={"User-Agent": "HandMeet"})
    if start:
        request.add_header("Range", f"bytes={start}-")
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        # A server that ignores Range sends the whole file again.
        resumed = response.status == 206
        received = start if resumed else 0
        with partial.open("ab" if resumed else "wb") as output:
            while not cancel.is_set() and received <= file.size:
                chunk = response.read(CHUNK_BYTES)
                if not chunk:
                    return
                output.write(chunk)
                received += len(chunk)
                on_bytes(received)


def _size(path: Path) -> int:
    try:
        return path.stat().st_size
    except FileNotFoundError:
        return 0


def _is_disk_full(error: OSError) -> bool:
    # 28 is ENOSPC, 112 is ERROR_DISK_FULL.
    return error.errno == 28 or getattr(error, "winerror", None) == 112


class Downloads:
    """Named downloads that run in the background, one after another."""

    def __init__(self, directory: Path, reserve_bytes: int) -> None:
        self.directory = directory
        # Free space that must remain afterwards.
        self.reserve_bytes = reserve_bytes
        self._lock = threading.Lock()
        self._turn = threading.Lock()
        self._active: dict[str, _Download] = {}
        self._errors: dict[str, str] = {}

    def start(self, name: str, missing_steps: Callable[[], list[Step]]) -> None:
        """Raises DownloadError when the files would not fit.

        `missing_steps` is asked again when the download gets its turn, because the one
        before it may have installed a file that both need.
        """
        with self._lock:
            if name in self._active:
                return
            self._check_space(missing_steps())
            self._errors.pop(name, None)
            download = _Download()
            self._active[name] = download
        threading.Thread(target=self._run, args=(name, missing_steps, download), daemon=True).start()

    def progress(self, name: str) -> int | None:
        """Percentage, or None when this is not being downloaded."""
        with self._lock:
            download = self._active.get(name)
            return download.percentage() if download else None

    def error(self, name: str) -> str | None:
        with self._lock:
            return self._errors.get(name)

    def cancel(self, name: str) -> None:
        """Stops a download and removes what was received so far."""
        with self._lock:
            download = self._active.get(name)
            if download:
                download.discard = True
                download.cancel.set()

    def stop(self) -> None:
        """Ends every download, keeping what was received so it can continue later."""
        with self._lock:
            active = list(self._active.values())
        for download in active:
            download.cancel.set()
        for download in active:
            download.finished.wait(TIMEOUT_SECONDS)

    def _check_space(self, steps: list[Step]) -> None:
        needed = sum(max(step.file.size - _size(step.partial), 0) for step in steps)
        self.directory.mkdir(parents=True, exist_ok=True)
        free = shutil.disk_usage(self.directory).free
        if needed and free - needed < self.reserve_bytes:
            raise DownloadError(
                f"Not enough disk space. This download needs {_megabytes(needed)} and HandMeet keeps"
                f" {_megabytes(self.reserve_bytes)} free, but only {_megabytes(free)} is available."
            )

    def _run(self, name: str, missing_steps: Callable[[], list[Step]], download: "_Download") -> None:
        error = None
        try:
            with self._turn:
                steps = missing_steps()
                self._check_space(steps)
                download.total = sum(step.file.size for step in steps)
                for step in steps:
                    try:
                        fetch(step.file, step.partial, download.on_bytes, download.cancel)
                        step.install(step.partial)
                    finally:
                        if download.discard:
                            step.partial.unlink(missing_ok=True)
                    download.finish_step(step)
        except DownloadCancelled:
            pass
        except DownloadError as problem:
            error = str(problem)
        except Exception as problem:
            print(f"Download failed: {type(problem).__name__}: {problem}")
            error = "The file could not be saved. See the server window."
        with self._lock:
            del self._active[name]
            if error:
                self._errors[name] = error
        download.finished.set()


class _Download:
    def __init__(self) -> None:
        self.total = 0
        self.done = 0
        self.current = 0
        self.discard = False
        self.cancel = threading.Event()
        self.finished = threading.Event()

    def on_bytes(self, received: int) -> None:
        self.current = received

    def finish_step(self, step: Step) -> None:
        self.done += step.file.size
        self.current = 0

    def percentage(self) -> int:
        return min(100, (self.done + self.current) * 100 // self.total) if self.total else 0


def _megabytes(size: int) -> str:
    return f"{size / MIB:,.0f} MB"
