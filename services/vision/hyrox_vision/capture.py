"""Pictures from a camera or a file. Each is handed on, used and let go: nothing here writes one down."""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator
from typing import Any


class Feed:
    """The newest picture from one camera.

    A reader thread keeps taking pictures and throws away all but the latest, so a slow moment in
    the pose model makes the box skip pictures rather than fall behind the room. If the camera
    drops, it keeps trying to reconnect.
    """

    def __init__(self, name: str, url: str, retry_s: float = 5.0):
        self.name, self.url, self.retry_s = name, url, retry_s
        self._latest: tuple[float, Any] | None = None
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name=f"camera-{name}", daemon=True)
        self.connected = False

    def start(self) -> Feed:
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()
        self._thread.join(timeout=5)
        with self._lock:
            self._latest = None

    def _run(self) -> None:
        import cv2

        while not self._stop.is_set():
            capture = cv2.VideoCapture(self.url)
            capture.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            self.connected = capture.isOpened()
            while self.connected and not self._stop.is_set():
                ok, picture = capture.read()
                if not ok:
                    break
                with self._lock:
                    self._latest = (time.monotonic(), picture)
            capture.release()
            self.connected = False
            self._stop.wait(self.retry_s)

    def take(self, newer_than: float = 0.0) -> tuple[float, Any] | None:
        """The latest picture and when it arrived, once: None if there is nothing newer."""
        with self._lock:
            if self._latest is None or self._latest[0] <= newer_than:
                return None
            return self._latest


def clip(path: str, fps: float) -> Iterator[tuple[float, Any]]:
    """Pictures from a video file at about this many a second, each with its time into the clip."""
    import cv2

    capture = cv2.VideoCapture(path)
    if not capture.isOpened():
        raise OSError(f"cannot open {path}")
    native = capture.get(cv2.CAP_PROP_FPS) or 30.0
    every = max(1, round(native / fps))
    index = 0
    try:
        while True:
            ok, picture = capture.read()
            if not ok:
                return
            if index % every == 0:
                yield index / native, picture
            index += 1
    finally:
        capture.release()
