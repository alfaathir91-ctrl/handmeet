"""The programs that read audio files and turn speech into text.

They are downloaded once, together with the first transcription model.
"""

import json
import os
import platform
import re
import shutil
import subprocess
import sys
import threading
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from .config import Config
from .downloads import DownloadError, RemoteFile, Step

SAMPLE_RATE = 16_000
WAV_HEADER_BYTES = 44
# Windows ends a program with this code when a DLL it needs is missing.
DLL_NOT_FOUND = 0xC0000135

WHISPER_ZIP = RemoteFile(
    url="https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip",
    size=8_194_445,
    sha256="49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a",
)
# The same build the desktop app uses, see frontend/src-tauri/build/ffmpeg.rs.
FFMPEG_ZIP = RemoteFile(
    url="https://github.com/Zackriya-Solutions/ffmpeg-binaries/releases/download/0.0.1/ffmpeg-8.0.1-essentials_build.zip",
    size=106_259_850,
    sha256="e2aaeaa0fdbc397d4794828086424d4aaa2102cef1fb6874f6ffd29c0b88b673",
)
# Finds the speech, so Whisper does not invent words during silence.
VAD_MODEL = RemoteFile(
    url="https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v5.1.2.bin",
    size=885_098,
    sha256="29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf",
)


class EngineError(Exception):
    """The message is shown to the user."""


class Cancelled(Exception):
    pass


@dataclass(frozen=True)
class Line:
    text: str
    start: float
    end: float


class Engine:
    def __init__(self, config: Config) -> None:
        # The version is part of the path, so an update never mixes with older files.
        self.whisper_dir = config.engine_dir / "whisper-1.9.2"
        self.ffmpeg_dir = config.engine_dir / "ffmpeg-8.0.1"
        self.vad_model = config.engine_dir / "ggml-silero-v5.1.2.bin"
        self.downloads_dir = config.engine_dir / "downloads"

    @property
    def whisper(self) -> Path:
        return self.whisper_dir / "whisper-cli.exe"

    @property
    def ffmpeg(self) -> Path:
        return self.ffmpeg_dir / "ffmpeg.exe"

    def installed(self) -> bool:
        return self.whisper.is_file() and self.ffmpeg.is_file() and self.vad_model.is_file()

    def missing_steps(self) -> list[Step]:
        if self.installed():
            return []
        if sys.platform != "win32" or platform.machine().upper() != "AMD64":
            raise DownloadError("Transcription is only available on 64-bit Windows for now.")
        steps = []
        if not self.whisper.is_file():
            steps.append(
                Step(
                    WHISPER_ZIP,
                    self.downloads_dir / "whisper.zip.part",
                    lambda archive: _unpack(archive, self.whisper_dir, _is_whisper_file),
                )
            )
        if not self.vad_model.is_file():
            steps.append(
                Step(
                    VAD_MODEL,
                    self.downloads_dir / "vad.bin.part",
                    lambda file: file.replace(self.vad_model) and None,
                )
            )
        if not self.ffmpeg.is_file():
            steps.append(
                Step(
                    FFMPEG_ZIP,
                    self.downloads_dir / "ffmpeg.zip.part",
                    lambda archive: _unpack(archive, self.ffmpeg_dir, _is_ffmpeg),
                )
            )
        return steps

    def convert(self, source: Path, wav: Path, cancel: threading.Event) -> float:
        """Writes the audio as 16 kHz mono WAV and returns its length in seconds."""
        code = _run(
            [
                str(self.ffmpeg),
                *("-hide_banner", "-loglevel", "error", "-nostdin", "-y"),
                # A crafted file must not make FFmpeg open web addresses.
                *("-protocol_whitelist", "file"),
                *("-i", str(source)),
                *("-map", "0:a:0", "-ac", "1", "-ar", str(SAMPLE_RATE), "-c:a", "pcm_s16le"),
                # Without these the header is longer than WAV_HEADER_BYTES.
                *("-map_metadata", "-1", "-fflags", "+bitexact"),
                *("-f", "wav", str(wav)),
            ],
            wav.parent,
            cancel,
        )
        if code != 0 or not wav.is_file():
            raise EngineError("This file has no audio that HandMeet can read.")
        return max(wav.stat().st_size - WAV_HEADER_BYTES, 0) / 2 / SAMPLE_RATE

    def transcribe(
        self,
        wav: Path,
        model: Path,
        language: str,
        on_progress: Callable[[int], None],
        cancel: threading.Event,
    ) -> tuple[list[Line], str | None]:
        """Returns the lines and the language Whisper used."""
        output = wav.with_name("transcript")
        translate = language == "auto-translate"
        code = _run(
            [
                str(self.whisper),
                *("-m", str(model), "-f", wav.name, "-l", "auto" if translate else language),
                *(["-tr"] if translate else []),
                *("--vad", "-vm", str(self.vad_model)),
                # No text from earlier lines: a repeated phrase would otherwise keep repeating.
                *("-mc", "0"),
                *("-t", str(_threads()), "-pp", "-oj", "-of", output.name),
            ],
            wav.parent,
            cancel,
            on_error_line=lambda line: _report_progress(line, on_progress),
        )
        result = output.with_suffix(".json")
        if code == DLL_NOT_FOUND:
            raise EngineError(
                "Whisper cannot start. Install the Microsoft Visual C++ Redistributable (x64), then try again."
            )
        if code != 0 or not result.is_file():
            print(f"Whisper stopped with code {code}")
            raise EngineError("Whisper could not transcribe this file. A smaller model may work.")
        return _read_result(result)


def _threads() -> int:
    # More threads than this rarely help, and the computer should stay usable.
    return max(1, min(os.cpu_count() or 4, 8))


def _report_progress(line: str, on_progress: Callable[[int], None]) -> None:
    match = re.search(r"progress\s*=\s*(\d+)%", line)
    if match:
        on_progress(min(int(match[1]), 100))


def _read_result(path: Path) -> tuple[list[Line], str | None]:
    # Whisper can cut a character in half at the end of a line.
    data = json.loads(path.read_text(encoding="utf-8", errors="replace"))
    lines = [
        Line(text, item["offsets"]["from"] / 1000, item["offsets"]["to"] / 1000)
        for item in data["transcription"]
        if (text := item["text"].strip())
    ]
    return lines, data.get("result", {}).get("language")


def _run(
    command: list[str],
    directory: Path,
    cancel: threading.Event,
    on_error_line: Callable[[str], None] = lambda _line: None,
) -> int:
    """Runs a program without a window. Its output can hold meeting text and is never logged."""
    flags = 0
    if sys.platform == "win32":
        flags = subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
    if cancel.is_set():
        raise Cancelled
    with subprocess.Popen(
        command,
        cwd=directory,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        encoding="utf-8",
        errors="replace",
        creationflags=flags,
    ) as process:

        def stop_when_cancelled() -> None:
            while process.poll() is None:
                if cancel.wait(0.2):
                    process.kill()
                    return

        watcher = threading.Thread(target=stop_when_cancelled, daemon=True)
        watcher.start()
        for line in process.stderr:
            on_error_line(line)
        code = process.wait()
        watcher.join()
    if cancel.is_set():
        raise Cancelled
    return code


def _is_whisper_file(path: PurePosixPath) -> bool:
    return path.name == "whisper-cli.exe" or path.suffix == ".dll"


def _is_ffmpeg(path: PurePosixPath) -> bool:
    return path.name == "ffmpeg.exe"


def _unpack(archive: Path, target: Path, wanted: Callable[[PurePosixPath], bool]) -> None:
    """Extracts the wanted files into `target`, without the folders inside the archive."""
    unfinished = target.with_name(f"{target.name}.unfinished")
    shutil.rmtree(unfinished, ignore_errors=True)
    unfinished.mkdir(parents=True)
    with zipfile.ZipFile(archive) as contents:
        for entry in contents.infolist():
            path = PurePosixPath(entry.filename)
            if not entry.is_dir() and wanted(path):
                with contents.open(entry) as source, (unfinished / path.name).open("wb") as output:
                    shutil.copyfileobj(source, output)
    shutil.rmtree(target, ignore_errors=True)
    unfinished.rename(target)
    archive.unlink()
