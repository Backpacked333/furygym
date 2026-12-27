"""Places on the floor: where each is in each camera's picture, and who is standing in which."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field

from .geometry import inside
from .types import Box, Person, Point, Pose


@dataclass(frozen=True)
class Zone:
    """One place, under the short name it has on the Cameras page of the console."""

    slug: str
    kind: str = "open"  # checkin, rack, rig, lane, erg, station or open
    # Its outline in each camera that can see it, in that camera's pixels: the patch of FLOOR, since
    # people are placed by their feet.
    outlines: dict[str, list[Point]] = field(default_factory=dict)
    # For a lane or a machine: the distance done each time someone works there.
    distance_m: float | None = None
    # For a station where reps matter (wall balls): the family of movement to count, as named in reps.py.
    count: str | None = None
    # For a rack: where the two ends of a resting bar are in each camera's picture, and what the
    # empty bar weighs. Only used to try to read coloured plates.
    sleeves: dict[str, list[Box]] = field(default_factory=dict)
    bar_kg: float | None = None

    @property
    def times_visits(self) -> bool:
        """Whether simply being here is the work, as at a sled lane or a rower."""
        return self.kind in ("lane", "erg", "station")


def feet(pose: Pose, box: Box) -> Point:
    """Where someone is standing: between their ankles, or the bottom of their box if those are hidden."""
    ankles = pose.mid("ankle")
    if ankles is not None:
        return (float(ankles[0]), float(ankles[1]))
    left, _, right, bottom = box
    return ((left + right) / 2, bottom)


def not_reflections(people: list[Person], mirrors: Sequence[Sequence[Point]]) -> list[Person]:
    """Drops the people a camera sees in a mirror.

    A wall mirror shows everyone a second time, and the model cannot tell a reflection from a person.
    What sets them apart is where their feet are: a reflection stands inside the mirror, while someone
    in front of it stands on the floor below its edge. Without this a reflection could be counted, or
    could make the box see two people on a mark where one is standing, so it would follow nobody.
    """
    if not mirrors:
        return people
    return [person for person in people if not any(inside(feet(person.pose, person.box), mirror) for mirror in mirrors)]


def _area(outline: list[Point]) -> float:
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(outline, [*outline[1:], outline[0]], strict=True))) / 2


class ZoneMap:
    def __init__(self, zones: list[Zone]):
        self.zones = {zone.slug: zone for zone in zones}
        # Smallest first, so a rack drawn inside the open floor is found before the floor around it.
        self._by_camera: dict[str, list[tuple[float, Zone]]] = {}
        for zone in zones:
            for camera, outline in zone.outlines.items():
                self._by_camera.setdefault(camera, []).append((_area(outline), zone))
        for found in self._by_camera.values():
            found.sort(key=lambda pair: pair[0])

    def locate(self, camera: str, point: Point) -> str | None:
        for _, zone in self._by_camera.get(camera, []):
            if inside(point, zone.outlines[camera]):
                return zone.slug
        return None


class Presence:
    """Which place one person has settled in.

    Somebody walking through a place has not arrived, and somebody whose feet flicker over its edge
    has not left, so both arriving and leaving take a moment to count.
    """

    def __init__(self, arrive_s: float = 1.0, leave_s: float = 2.0):
        self.arrive_s, self.leave_s = arrive_s, leave_s
        self.zone: str | None = None
        self.since: float | None = None  # when they first stood in the place they are settled in
        self._moving = False  # their feet are somewhere other than the place they are settled in
        self._other: str | None = None
        self._other_since = 0.0

    def update(self, zone: str | None, t: float) -> list[tuple[str, str, float]]:
        """Returns what changed: ("leave", place, when) and ("enter", place, when), in that order."""
        if zone == self.zone:
            self._moving = False
            return []
        if not self._moving or zone != self._other:
            self._moving, self._other, self._other_since = True, zone, t
        wait = self.leave_s if self.zone is not None and zone is None else self.arrive_s
        if t - self._other_since < wait:
            return []
        changes: list[tuple[str, str, float]] = []
        if self.zone is not None:
            changes.append(("leave", self.zone, self._other_since))
        if zone is not None:
            changes.append(("enter", zone, self._other_since))
        self.zone, self.since, self._moving = zone, (self._other_since if zone is not None else None), False
        return changes
