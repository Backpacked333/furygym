"""Following people from one picture to the next, within one camera.

Written here rather than taken from a library: the well-known tracking libraries are under licences
(AGPL) that would oblige the gym to publish its own code. The method is the published ByteTrack
idea (match confident detections first, then use the weak ones to keep hold of people who are
half hidden), with joints and clothing colour used to settle close calls.

What it cannot do: tell two similar people apart after one has walked behind the other. It says
when that may have happened (`crossed`) so that whoever relies on it can let go rather than guess.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .geometry import iou
from .types import MIN_JOINT, Box, Person, Pose

_FAR = 1e6


def assign(cost: np.ndarray, limit: float) -> list[tuple[int, int]]:
    """The cheapest way to pair rows with columns (the Hungarian method). Pairs costing more than
    `limit` are left unpaired."""
    rows, cols = cost.shape
    if rows == 0 or cols == 0:
        return []
    n = max(rows, cols)
    padded = np.full((n, n), limit, dtype=float)
    padded[:rows, :cols] = np.minimum(cost, _FAR)
    u, v = np.zeros(n + 1), np.zeros(n + 1)
    match, way = np.zeros(n + 1, dtype=int), np.zeros(n + 1, dtype=int)
    for i in range(1, n + 1):
        match[0], j0 = i, 0
        least, used = np.full(n + 1, np.inf), np.zeros(n + 1, dtype=bool)
        while True:
            used[j0] = True
            i0, delta, j1 = match[j0], np.inf, 0
            for j in range(1, n + 1):
                if used[j]:
                    continue
                current = padded[i0 - 1, j - 1] - u[i0] - v[j]
                if current < least[j]:
                    least[j], way[j] = current, j0
                if least[j] < delta:
                    delta, j1 = least[j], j
            for j in range(n + 1):
                if used[j]:
                    u[match[j]] += delta
                    v[j] -= delta
                else:
                    least[j] -= delta
            j0 = j1
            if match[j0] == 0:
                break
        while j0:
            match[j0] = match[way[j0]]
            j0 = way[j0]
    return [(match[j] - 1, j - 1) for j in range(1, n + 1) if match[j] - 1 < rows and j - 1 < cols and cost[match[j] - 1, j - 1] < limit]


@dataclass
class Track:
    """One person, for as long as this camera keeps hold of them."""

    id: int
    box: Box
    pose: Pose
    score: float
    first_seen: float
    last_seen: float
    hits: int = 1
    confirmed: bool = False
    velocity: tuple[float, float] = (0.0, 0.0)  # of the box's centre, pixels a second
    look: np.ndarray | None = None  # clothing colour while standing clear of everyone else
    last_look: np.ndarray | None = None  # clothing colour in the latest picture, crowded or not
    crowded_until: float = 0.0  # overlapping somebody else until then
    crowded_with: int | None = None

    def ahead(self, t: float) -> Box:
        """Where the box should be by now if they kept moving as they were."""
        dt = min(max(t - self.last_seen, 0.0), 1.0)
        dx, dy = self.velocity[0] * dt, self.velocity[1] * dt
        return (self.box[0] + dx, self.box[1] + dy, self.box[2] + dx, self.box[3] + dy)


def _centre(box: Box) -> tuple[float, float]:
    return ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)


def _pose_gap(a: Pose, b: Pose, box: Box) -> float | None:
    """How far apart two poses are, as a share of the person's size. None if too few joints show in both."""
    both = (a.conf >= MIN_JOINT) & (b.conf >= MIN_JOINT)
    if both.sum() < 4:
        return None
    size = max(float(np.hypot(box[2] - box[0], box[3] - box[1])), 1.0)
    return float(np.mean(np.linalg.norm(a.xy[both] - b.xy[both], axis=1)) / size)


def look_gap(a: np.ndarray | None, b: np.ndarray | None) -> float | None:
    """How different two clothing descriptions are: 0 the same, 1 nothing in common."""
    if a is None or b is None:
        return None
    return float(1.0 - np.minimum(a, b).sum())


class Tracker:
    def __init__(self, sure: float = 0.5, faint: float = 0.1, reach: float = 0.8, confirm_hits: int = 3, lose_after_s: float = 1.5, crowd_iou: float = 0.45):
        self.sure, self.faint, self.reach = sure, faint, reach
        self.confirm_hits, self.lose_after_s, self.crowd_iou = confirm_hits, lose_after_s, crowd_iou
        self.tracks: dict[int, Track] = {}
        self.ended: list[Track] = []  # people this camera let go of in the latest picture
        self.crossed: list[tuple[int, int]] = []  # pairs who have just stepped clear of each other
        self._next = 1

    def _cost(self, track: Track, person: Person, t: float) -> float:
        overlap = iou(track.ahead(t), person.box)
        parts, weights = [1.0 - overlap], [0.6]
        gap = _pose_gap(track.pose, person.pose, person.box)
        if gap is not None:
            parts.append(min(gap * 4, 1.0))
            weights.append(0.25)
        colour = look_gap(track.look, person.look)
        if colour is not None:
            parts.append(colour)
            weights.append(0.15)
        # No overlap and no joints close by: not the same person, however alike they are dressed.
        if overlap < 0.05 and (gap is None or gap > 0.25):
            return _FAR
        return float(np.average(parts, weights=weights))

    def update(self, t: float, people: list[Person]) -> list[Track]:
        """Takes everyone found in one picture; returns the people being followed who are in it."""
        self.ended, self.crossed = [], []
        sure = [p for p in people if p.score >= self.sure]
        faint = [p for p in people if self.faint <= p.score < self.sure]
        waiting = list(self.tracks.values())
        seen: list[Track] = []

        def take(track: Track, person: Person) -> None:
            dt = t - track.last_seen
            if dt > 0:
                (ox, oy), (nx, ny) = _centre(track.box), _centre(person.box)
                vx, vy = (nx - ox) / dt, (ny - oy) / dt
                track.velocity = (0.7 * track.velocity[0] + 0.3 * vx, 0.7 * track.velocity[1] + 0.3 * vy)
            track.box, track.pose, track.score, track.last_seen = person.box, person.pose, person.score, t
            track.hits += 1
            track.confirmed = track.confirmed or track.hits >= self.confirm_hits
            track.last_look = person.look
            if person.look is not None and t >= track.crowded_until and track.crowded_with is None:
                track.look = person.look if track.look is None else 0.9 * track.look + 0.1 * person.look
            seen.append(track)

        # First the people the model is sure of.
        if waiting and sure:
            cost = np.array([[self._cost(track, person, t) for person in sure] for track in waiting])
            pairs = assign(cost, self.reach)
            for row, col in pairs:
                take(waiting[row], sure[col])
            waiting = [track for i, track in enumerate(waiting) if i not in {row for row, _ in pairs}]
            sure = [person for j, person in enumerate(sure) if j not in {col for _, col in pairs}]
        # Then the faint ones, by position alone: somebody half hidden is still where they were.
        if waiting and faint:
            cost = np.array([[1.0 - iou(track.ahead(t), person.box) for person in faint] for track in waiting])
            pairs = assign(cost, 0.5)
            for row, col in pairs:
                take(waiting[row], faint[col])
            waiting = [track for i, track in enumerate(waiting) if i not in {row for row, _ in pairs}]

        for track in waiting:
            if t - track.last_seen > self.lose_after_s or not track.confirmed:
                del self.tracks[track.id]
                if track.confirmed:
                    self.ended.append(track)
        for person in sure:
            track = Track(self._next, person.box, person.pose, person.score, t, t, look=person.look)
            self.tracks[track.id] = track
            self._next += 1

        self._watch_crowding(t, seen)
        return [track for track in seen if track.confirmed]

    def _watch_crowding(self, t: float, seen: list[Track]) -> None:
        for i, a in enumerate(seen):
            for b in seen[i + 1:]:
                if iou(a.box, b.box) >= self.crowd_iou:
                    for one, other in ((a, b), (b, a)):
                        one.crowded_until, one.crowded_with = t + 1.0, other.id
        for track in seen:
            if track.crowded_with is not None and t >= track.crowded_until:
                other = track.crowded_with
                track.crowded_with = None
                # Reported even when the other has gone from view: the one left standing may be either.
                if (other, track.id) not in self.crossed:
                    self.crossed.append((track.id, other))
                if other in self.tracks:
                    self.tracks[other].crowded_with = None
