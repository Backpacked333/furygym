"""Who is who.

The box is never told who anybody is. It is told that a visit, known by a number, has begun at a
named place: a member's code was scanned at the desk, or a member tapped "I'm at Rack 3" in the app.
If exactly one person nobody is following yet is standing in that place, that person is the visit.
If nobody is, or two are, the box does nothing and the app goes on saying so; it never guesses.

Once linked, a person is followed for as long as this camera keeps hold of them. When it loses
them, or cannot be sure which of two people is which after they cross, it lets go and says so, and
the member taps where they are to be picked up again. Anyone not linked to a visit is ignored
entirely: nothing is counted, kept or sent about them.
"""

from __future__ import annotations

from dataclasses import dataclass

from .tracker import Track, look_gap
from .types import Point

Seen = tuple[str, int]  # a camera and its number for one person it is following


@dataclass(frozen=True)
class Visit:
    """One visit under way, as the server's roster describes it."""

    id: str
    following: bool = False  # the server believes a box has hold of them
    link_kind: str | None = None  # "checkin" or "zone"
    link_zone: str | None = None  # the short name of the place they said they are; none for a scan at the desk
    link_requested_at: float | None = None
    face: bool = False  # they agreed to a face photo, and gave one

    @classmethod
    def read(cls, raw: dict, parse_time) -> Visit:
        link = raw.get("link") or {}
        asked = link.get("requested_at")
        return cls(raw["id"], bool(raw.get("following")), link.get("kind"), link.get("zone"), parse_time(asked) if asked else None, bool(raw.get("face")))


class Binder:
    def __init__(self, window_s: float = 60.0, handoff_m: float = 1.0, handoff_s: float = 3.0, walking_m_s: float = 1.5):
        self.window_s = window_s  # how long after a scan or a tap the box keeps looking
        self.handoff_m, self.handoff_s, self.walking_m_s = handoff_m, handoff_s, walking_m_s
        self.desks: set[str] = set()  # the places where codes are scanned
        self.who: dict[Seen, str] = {}
        self.where: dict[str, Seen] = {}
        self.visits: dict[str, Visit] = {}
        self._answered: dict[str, float] = {}  # the request each visit was last linked by
        self._handing: dict[str, tuple[str, Point, float]] = {}  # visits between cameras: from which, where, since when

    # MARK: the roster

    def sync(self, visits: list[Visit]) -> tuple[list[str], list[str]]:
        """Takes the latest roster. Returns visits that are over (stop following) and visits the
        server thinks are followed but this box has no hold of (say so, so the app stops claiming it)."""
        fresh = {visit.id: visit for visit in visits}
        over = [session for session in self.where if session not in fresh]
        for session in over:
            self.release(session)
        for session in [s for s in self._handing if s not in fresh]:
            del self._handing[session]
        self._answered = {session: at for session, at in self._answered.items() if session in fresh}
        orphans = [v.id for v in visits if v.following and v.id not in self.where and v.id not in self._handing]
        self.visits = fresh
        return over, orphans

    def bind(self, session: str, seen: Seen) -> None:
        self.release(session)
        self.who[seen], self.where[session] = session, seen
        self._handing.pop(session, None)
        visit = self.visits.get(session)
        if visit and visit.link_requested_at is not None:
            self._answered[session] = visit.link_requested_at

    def release(self, session: str) -> None:
        seen = self.where.pop(session, None)
        if seen is not None:
            self.who.pop(seen, None)

    # MARK: linking

    def pending(self, t: float) -> list[Visit]:
        """Visits waiting to be linked to somebody: asked for recently, and not yet acted on."""
        return [
            v for v in self.visits.values()
            if v.id not in self.where and (v.link_zone or v.link_kind == "checkin") and v.link_requested_at is not None
            and self._answered.get(v.id) != v.link_requested_at and -5.0 <= t - v.link_requested_at <= self.window_s
        ]

    def link(self, t: float, camera: str, settled: dict[int, str | None]) -> list[tuple[Visit, int]]:
        """Links waiting visits to people standing in the right place in this camera's picture.

        `settled` maps each person this camera is following to the place they have settled in.
        Only a clear case is acted on: one waiting visit for the place, and one unlinked person in it.
        """
        made = []
        waiting: dict[str | None, list[Visit]] = {}
        for visit in self.pending(t):
            waiting.setdefault(visit.link_zone, []).append(visit)  # no place named: scanned at the desk
        for zone, visits in waiting.items():
            places = {zone} if zone else self.desks
            there = [track for track, place in settled.items() if place in places and (camera, track) not in self.who]
            if len(visits) == 1 and len(there) == 1:
                self.bind(visits[0].id, (camera, there[0]))
                made.append((visits[0], there[0]))
        return made

    # MARK: letting go

    def lost(self, seen: Seen, t: float, floor: Point | None = None) -> str | None:
        """This camera no longer has the person; t is when it last saw them, and floor where on the
        plan. Returns their visit if that means they are lost; None if nobody was following them,
        or another camera may yet pick them up."""
        session = self.who.pop(seen, None)
        if session is None:
            return None
        del self.where[session]
        if floor is None:
            return session
        self._handing[session] = (seen[0], floor, t)
        return None

    def hand_over(self, t: float, camera: str, floors: dict[int, Point]) -> list[tuple[str, int]]:
        """Picks up, in this camera, people another camera has just lost, by where they are on the
        floor plan: only when exactly one unlinked person is standing where they were."""
        taken = []
        for session, (from_camera, spot, since) in list(self._handing.items()):
            if from_camera == camera:
                continue
            # They may have kept walking since the first camera last saw them.
            reach = self.handoff_m + self.walking_m_s * max(t - since, 0.0)
            near = [track for track, at in floors.items() if (camera, track) not in self.who and _apart(at, spot) <= reach]
            if len(near) == 1:
                self.who[(camera, near[0])], self.where[session] = session, (camera, near[0])
                del self._handing[session]
                taken.append((session, near[0]))
        return taken

    def given_up(self, t: float) -> list[str]:
        """Visits no other camera picked up in time: now lost."""
        late = [session for session, (_, _, since) in self._handing.items() if t - since > self.handoff_s]
        for session in late:
            del self._handing[session]
        return late

    def unsure_after_crossing(self, camera: str, a: Track, b: Track | None) -> list[str]:
        """Two people overlapped and have stepped apart. Returns the visits it is no longer safe to
        attribute: those whose person now looks more like the other one than like themselves."""
        unsure = []
        for one, other in ((a, b), (b, a)):
            if one is None:
                continue
            session = self.who.get((camera, one.id))
            if session is not None and not _still_them(one, other):
                unsure.append(session)
        return unsure


def _apart(a: Point, b: Point) -> float:
    return float(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5)


def _still_them(one: Track, other: Track | None) -> bool:
    if one.look is None or one.last_look is None:
        return True  # no clothing colour to judge by: keep hold, as position said it was them
    own = look_gap(one.look, one.last_look)
    if other is not None and other.look is not None:
        return own <= look_gap(other.look, one.last_look) + 0.05
    return own < 0.5
