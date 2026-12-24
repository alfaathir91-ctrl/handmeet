import json
import sys
import threading
import time
import zipfile

import pytest

from handmeet_server import engine as engine_module
from handmeet_server.engine import (
    DLL_NOT_FOUND,
    WHISPER_ZIP,
    Cancelled,
    Engine,
    EngineError,
    _is_whisper_file,
    _run,
    _unpack,
)


def script(code):
    return [sys.executable, "-c", code]


def test_run_reports_the_exit_code_and_error_lines(tmp_path):
    lines = []
    code = _run(
        script("import sys; print('private'); print('progress =  40%', file=sys.stderr); sys.exit(3)"),
        tmp_path,
        threading.Event(),
        lines.append,
    )
    assert (code, lines) == (3, ["progress =  40%\n"])


def test_cancel_stops_a_running_program(tmp_path):
    cancel = threading.Event()
    threading.Timer(0.5, cancel.set).start()
    started = time.monotonic()
    with pytest.raises(Cancelled):
        _run(script("import time; time.sleep(60)"), tmp_path, cancel)
    assert time.monotonic() - started < 10


def test_unpack_keeps_only_the_wanted_files_in_one_folder(tmp_path):
    archive = tmp_path / "a.zip"
    with zipfile.ZipFile(archive, "w") as contents:
        contents.writestr("Release/whisper-cli.exe", "cli")
        contents.writestr("../../ggml.dll", "dll")
        contents.writestr("Release/whisper-server.exe", "server")
    _unpack(archive, tmp_path / "whisper", _is_whisper_file)
    assert sorted(path.name for path in (tmp_path / "whisper").iterdir()) == [
        "ggml.dll",
        "whisper-cli.exe",
    ]
    assert [path.name for path in tmp_path.iterdir()] == ["whisper"]


@pytest.fixture
def transcribe(config, tmp_path, monkeypatch):
    engine = Engine(config)
    commands = []

    def run(language, code=0, output=None):
        def fake_run(command, directory, _cancel, on_error_line):
            commands.append(command)
            on_error_line("whisper_print_progress_callback: progress =  55%\n")
            on_error_line("load: something else 99%\n")
            if output is not None:
                (directory / "transcript.json").write_bytes(output)
            return code

        monkeypatch.setattr(engine_module, "_run", fake_run)
        progress = []
        result = engine.transcribe(
            tmp_path / "speech.wav", tmp_path / "m.bin", language, progress.append, threading.Event()
        )
        return result, progress, commands[-1]

    return run


def test_transcript_lines_keep_their_times(transcribe):
    output = json.dumps(
        {
            "result": {"language": "id"},
            "transcription": [
                {"offsets": {"from": 1500, "to": 4250}, "text": " Selamat pagi."},
                {"offsets": {"from": 5000, "to": 5100}, "text": "  "},
            ],
        }
    ).encode()
    # Half of a two-byte character
    (lines, language), progress, command = transcribe("id", output=output.replace(b"pagi.", b"pagi\xc3"))
    assert [(line.text, line.start, line.end) for line in lines] == [("Selamat pagi\ufffd", 1.5, 4.25)]
    assert (language, progress) == ("id", [55])
    assert command[command.index("-l") + 1] == "id"
    assert "-tr" not in command and "--vad" in command


def test_translation_is_a_separate_option(transcribe):
    output = b'{"result": {"language": "id"}, "transcription": []}'
    (lines, _), _, command = transcribe("auto-translate", output=output)
    assert lines == []
    assert command[command.index("-l") + 1] == "auto" and "-tr" in command


@pytest.mark.parametrize(
    ("code", "message"), [(DLL_NOT_FOUND, "Visual C\\+\\+"), (10, "smaller model"), (0, "smaller model")]
)
def test_a_failed_whisper_run_is_explained(transcribe, code, message):
    with pytest.raises(EngineError, match=message):
        transcribe("id", code=code)


def test_only_missing_programs_are_downloaded(config, monkeypatch):
    monkeypatch.setattr(engine_module.sys, "platform", "win32")
    monkeypatch.setattr(engine_module.platform, "machine", lambda: "AMD64")
    engine = Engine(config)
    assert len(engine.missing_steps()) == 3
    for path in (engine.ffmpeg, engine.vad_model):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
    assert [step.file for step in engine.missing_steps()] == [WHISPER_ZIP]
    monkeypatch.setattr(engine_module.platform, "machine", lambda: "ARM64")
    with pytest.raises(engine_module.DownloadError, match="64-bit Windows"):
        engine.missing_steps()
