import hashlib
import threading
import time
from collections import namedtuple
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from handmeet_server import downloads
from handmeet_server.downloads import DownloadError, Downloads, RemoteFile, Step, fetch

CONTENT = bytes(range(256)) * 4096  # 1 MB
Usage = namedtuple("Usage", "total used free")


class FileSite:
    """A download site that can break the connection, ignore Range, or stall."""

    def __init__(self):
        self.content = CONTENT
        self.ranges = []
        self.cut_after = []
        self.ignore_range = False
        self.status = None
        self.release = threading.Event()
        self.release.set()
        site = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                requested = self.headers.get("Range")
                site.ranges.append(requested)
                if site.status:
                    self.send_response(site.status)
                    self.end_headers()
                    return
                start = 0
                if requested and not site.ignore_range:
                    start = int(requested.removeprefix("bytes=").rstrip("-"))
                body = site.content[start:]
                self.send_response(206 if start else 200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if site.cut_after:
                    body = body[: site.cut_after.pop(0)]
                half = len(body) // 2
                try:
                    self.wfile.write(body[:half])
                    site.release.wait(10)
                    self.wfile.write(body[half:])
                except OSError:
                    pass

            def log_message(self, *_args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, args=(0.05,), daemon=True).start()

    def file(self, sha256=None):
        url = f"http://127.0.0.1:{self.server.server_port}/file"
        return RemoteFile(url, len(CONTENT), sha256 or hashlib.sha256(CONTENT).hexdigest())


@pytest.fixture
def site(monkeypatch):
    monkeypatch.setattr(downloads, "RETRY_SECONDS", (0, 0))
    server = FileSite()
    yield server
    server.release.set()
    server.server.shutdown()
    server.server.server_close()


def get(site, partial, **options):
    fetch(site.file(**options), partial, lambda _received: None, threading.Event())


def wait_until(condition):
    deadline = time.monotonic() + 10
    while not condition():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.01)


def test_a_broken_connection_continues_where_it_stopped(site, tmp_path):
    site.cut_after = [300_000, 200_000]
    get(site, tmp_path / "f")
    assert (tmp_path / "f").read_bytes() == CONTENT
    assert site.ranges == [None, "bytes=300000-", "bytes=500000-"]


def test_a_partial_file_from_an_earlier_run_is_continued(site, tmp_path):
    (tmp_path / "f").write_bytes(CONTENT[:1000])
    get(site, tmp_path / "f")
    assert (tmp_path / "f").read_bytes() == CONTENT
    assert site.ranges == ["bytes=1000-"]


def test_a_site_that_ignores_range_does_not_corrupt_the_file(site, tmp_path):
    site.ignore_range = True
    (tmp_path / "f").write_bytes(CONTENT[:1000])
    get(site, tmp_path / "f")
    assert (tmp_path / "f").read_bytes() == CONTENT


def test_a_damaged_file_is_removed(site, tmp_path):
    with pytest.raises(DownloadError, match="damaged"):
        get(site, tmp_path / "f", sha256="0" * 64)
    assert not (tmp_path / "f").exists()


@pytest.mark.parametrize(("status", "attempts", "message"), [(404, 1, "404"), (503, 3, "connection")])
def test_only_temporary_problems_are_retried(site, tmp_path, status, attempts, message):
    site.status = status
    with pytest.raises(DownloadError, match=message):
        get(site, tmp_path / "f")
    assert len(site.ranges) == attempts


def start(manager, site, name, target):
    def missing():
        if target.exists():
            return []
        partial = target.with_name(f"{target.name}.part")
        return [Step(site.file(), partial, lambda file: file.replace(target) and None)]

    manager.start(name, missing)


def test_progress_and_two_downloads_of_the_same_file(site, tmp_path):
    manager = Downloads(tmp_path, 0)
    site.release.clear()
    start(manager, site, "a", tmp_path / "f")
    start(manager, site, "a", tmp_path / "f")
    start(manager, site, "b", tmp_path / "f")
    wait_until(lambda: manager.progress("a") == 50)
    assert manager.progress("b") == 0
    site.release.set()
    wait_until(lambda: manager.progress("a") is None and manager.progress("b") is None)
    assert (tmp_path / "f").read_bytes() == CONTENT
    assert len(site.ranges) == 1
    assert manager.error("a") is manager.error("b") is None


@pytest.mark.parametrize("cancelled", [True, False])
def test_cancel_removes_the_partial_file_but_stopping_the_server_keeps_it(site, tmp_path, cancelled):
    manager = Downloads(tmp_path, 0)
    site.release.clear()
    start(manager, site, "a", tmp_path / "f")
    wait_until(lambda: manager.progress("a") == 50)
    if cancelled:
        manager.cancel("a")
        site.release.set()
        wait_until(lambda: manager.progress("a") is None)
    else:
        threading.Timer(0.1, site.release.set).start()
        manager.stop()
        assert manager.progress("a") is None
    assert (tmp_path / "f.part").exists() is not cancelled
    assert not (tmp_path / "f").exists()
    assert manager.error("a") is None


def test_a_download_must_leave_free_space(site, tmp_path, monkeypatch):
    monkeypatch.setattr(downloads.shutil, "disk_usage", lambda _path: Usage(0, 0, 3_000_000))
    with pytest.raises(DownloadError, match="Not enough disk space"):
        start(Downloads(tmp_path, 2_500_000), site, "a", tmp_path / "f")
    assert site.ranges == []
    # What was already received does not count again
    (tmp_path / "f.part").write_bytes(CONTENT[:900_000])
    manager = Downloads(tmp_path, 2_500_000)
    start(manager, site, "a", tmp_path / "f")
    wait_until(lambda: (tmp_path / "f").exists())
