"""Small pieces of geometry: overlap, angles, polygons, and picture-to-floor mapping."""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np

from .types import Box, Point


def iou(a: Box, b: Box) -> float:
    """How much two boxes overlap: 0 not at all, 1 the same box."""
    left, top, right, bottom = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    shared = max(0.0, right - left) * max(0.0, bottom - top)
    total = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - shared
    return shared / total if total > 0 else 0.0


def angle(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
    """The angle at b between a and c, in degrees. A straight limb is 180."""
    u, v = a - b, c - b
    size = float(np.linalg.norm(u) * np.linalg.norm(v))
    if size == 0:
        return 180.0
    return float(np.degrees(np.arccos(np.clip(np.dot(u, v) / size, -1.0, 1.0))))


def inside(point: Point, polygon: Sequence[Point]) -> bool:
    """Whether a point is inside a polygon (ray casting). A point on the edge may go either way."""
    x, y = point
    within = False
    for (x1, y1), (x2, y2) in zip(polygon, [*polygon[1:], polygon[0]], strict=True):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            within = not within
    return within


class FloorMap:
    """Turns a spot in one camera's picture into a spot on the gym's floor plan, in metres.

    Made from four or more places marked both in the picture and on the plan (tape crosses on the
    floor do it). Only right for things touching the floor, which is why feet are what is mapped.
    """

    def __init__(self, picture: Sequence[Point], floor: Sequence[Point]):
        if len(picture) < 4 or len(picture) != len(floor):
            raise ValueError("a floor map needs the same four or more places in the picture and on the plan")
        rows = []
        for (x, y), (u, v) in zip(picture, floor, strict=True):
            rows.append([-x, -y, -1, 0, 0, 0, u * x, u * y, u])
            rows.append([0, 0, 0, -x, -y, -1, v * x, v * y, v])
        _, _, vt = np.linalg.svd(np.asarray(rows, dtype=float))
        self.matrix = vt[-1].reshape(3, 3)

    def to_floor(self, point: Point) -> Point:
        u, v, w = self.matrix @ np.array([point[0], point[1], 1.0])
        return (float(u / w), float(v / w))
