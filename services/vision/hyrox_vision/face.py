"""Finding a member again by their face, for those who gave a photo for exactly that.

Only at a place marked as close to a camera, only for visits under way whose member agreed
separately to this, and only to pick up someone the cameras lost. The photo comes from the
website when needed and is held in memory; the measurement made from it exists for the visit and
is never written down or sent.

Uses OpenCV's YuNet (finding a face) and SFace (measuring it), both Apache-2.0. The better-known
InsightFace models are research-only and are not used.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np

from .tracker import Track

# OpenCV's own figure for "the same person" with SFace's cosine score.
SAME = 0.363
# The best match must beat the next by this much, or nobody is chosen: with two similar people
# waiting, guessing would put one member's workout in another's log.
CLEAR_BY = 0.08
# A face smaller than this in the picture is too far away to measure. In pixels across.
SMALLEST = 80


class Faces:
    def __init__(self, photo: Callable[[str], bytes | None], detector: str, recogniser: str):
        import cv2

        self._cv2 = cv2
        self._photo = photo
        self._find = cv2.FaceDetectorYN.create(detector, "", (320, 320), 0.8)
        self._measure = cv2.FaceRecognizerSF.create(recogniser, "")
        self._known: dict[str, np.ndarray | None] = {}  # visit -> the measurement of its member's photo

    def _feature(self, picture: Any) -> np.ndarray | None:
        height, width = picture.shape[:2]
        self._find.setInputSize((width, height))
        _, found = self._find.detect(picture)
        if found is None or len(found) != 1:  # nobody, or more than one face: not a picture to trust
            return None
        if found[0][2] < SMALLEST:
            return None
        return self._measure.feature(self._measure.alignCrop(picture, found[0]))

    def _enrolled(self, session: str) -> np.ndarray | None:
        if session not in self._known:
            feature = None
            data = self._photo(session)
            if data:
                photo = self._cv2.imdecode(np.frombuffer(data, dtype=np.uint8), self._cv2.IMREAD_COLOR)
                feature = self._feature(photo) if photo is not None else None
            self._known[session] = feature
        return self._known[session]

    def match(self, picture: Any, track: Track, sessions: list[str]) -> str | None:
        left, top, right, bottom = (int(v) for v in track.box)
        height, width = picture.shape[:2]
        # The head is in the top part of a standing person's box.
        head = picture[max(top, 0) : max(top, 0) + max(int((bottom - top) * 0.4), 1), max(left, 0) : min(right, width)]
        if head.size == 0:
            return None
        seen = self._feature(head)
        if seen is None:
            return None
        scores = []
        for session in sessions:
            known = self._enrolled(session)
            if known is not None:
                scores.append((float(self._measure.match(known, seen, self._cv2.FaceRecognizerSF_FR_COSINE)), session))
        scores.sort(reverse=True)
        if not scores or scores[0][0] < SAME:
            return None
        if len(scores) > 1 and scores[0][0] - scores[1][0] < CLEAR_BY:
            return None
        return scores[0][1]

    def keep(self, sessions: set[str]) -> None:
        """Forgets everyone whose visit is over."""
        for session in list(self._known):
            if session not in sessions:
                del self._known[session]
