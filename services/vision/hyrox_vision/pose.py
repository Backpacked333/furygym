"""People and their joints in one picture.

Uses rtmlib's YOLOX person finder and RTMPose (both Apache-2.0, with weights that may be used
commercially) on ONNX Runtime. Chosen over the better-known alternatives because of licences:
Ultralytics YOLO is AGPL, and several strong pose and face models are research-only.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from .types import K, Person, Pose

SEEN = 0.3  # a joint under this is not used to draw the box round a person


def box_of(xy: np.ndarray, conf: np.ndarray, pad: float = 0.08) -> tuple[float, float, float, float] | None:
    """The box round the joints that were found, a little larger so it reaches the head and feet."""
    seen = xy[conf >= SEEN]
    if len(seen) < 4:
        return None
    left, top = seen.min(axis=0)
    right, bottom = seen.max(axis=0)
    grow_x, grow_y = (right - left) * pad, (bottom - top) * pad
    return (float(left - grow_x), float(top - grow_y * 1.5), float(right + grow_x), float(bottom + grow_y))


def look_of(picture: np.ndarray, pose: Pose) -> np.ndarray | None:
    """A rough note of the colour of someone's top: how much of each of a few hues.

    Used only to tell two followed people apart after they cross. It is a handful of numbers
    about clothing, lives in memory while they are followed, and is never stored or sent.
    """
    import cv2

    corners = ("left_shoulder", "right_shoulder", "left_hip", "right_hip")
    if not pose.seen(*corners):
        return None
    points = np.array([pose.at(name) for name in corners])
    left, top = np.floor(points.min(axis=0)).astype(int)
    right, bottom = np.ceil(points.max(axis=0)).astype(int)
    height, width = picture.shape[:2]
    left, right, top, bottom = max(left, 0), min(right, width), max(top, 0), min(bottom, height)
    if right - left < 6 or bottom - top < 6:
        return None
    hsv = cv2.cvtColor(picture[top:bottom, left:right], cv2.COLOR_BGR2HSV)
    # Twelve hues by three strengths of colour, plus four greys from black to white.
    coloured = hsv[..., 1] >= 50
    hues = np.histogram2d(hsv[..., 0][coloured], hsv[..., 1][coloured], bins=(12, 3), range=((0, 180), (50, 256)))[0].ravel()
    greys = np.histogram(hsv[..., 2][~coloured], bins=4, range=(0, 256))[0]
    look = np.concatenate([hues, greys]).astype(float)
    return look / look.sum() if look.sum() else None


class Poser:
    def __init__(self, mode: str = "balanced", device: str = "cpu"):
        from rtmlib import Body  # heavy, and only the real box needs it

        self._body = Body(mode=mode, to_openpose=False, backend="onnxruntime", device=device)

    def __call__(self, picture: Any) -> list[Person]:
        joints, scores = self._body(picture)
        people = []
        for xy, conf in zip(np.asarray(joints, dtype=float), np.asarray(scores, dtype=float), strict=False):
            xy, conf = xy[: len(K)], np.clip(conf[: len(K)], 0.0, 1.0)
            box = box_of(xy, conf)
            if box is None:
                continue
            pose = Pose(xy, conf)
            people.append(Person(box, float(conf[conf >= SEEN].mean()), pose, look_of(picture, pose)))
        return people
