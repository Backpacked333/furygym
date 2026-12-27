"""The whole path, one picture at a time: people found, followed, linked to visits, counted, sent.

    pictures -> people and joints -> followed per camera -> linked to a visit -> reps and sets -> events

Pictures are handed in, used and let go. Nothing here writes one down. The only things that leave
are the events at the end, and only about people linked to a visit.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Protocol

from .activity import Candidate, Follower
from .geometry import FloorMap
from .identity import Binder, Visit
from .tracker import Track, Tracker
from .types import Person, SetDraft
from .zones import Presence, Zone, ZoneMap, feet


def stamp(t: float) -> str:
    """Seconds since 1970 as the server reads time."""
    return datetime.fromtimestamp(t, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def read_time(text: str) -> float:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()


class FaceMatcher(Protocol):
    """Finds which waiting visit, if any, a person standing at a close-range spot belongs to."""

    def match(self, picture: Any, track: Track, sessions: list[str]) -> str | None: ...


class PlateReader(Protocol):
    """Tries to read the weight on a resting bar. Returns kilograms and how sure, or None."""

    def read(self, picture: Any, zone: Zone, camera: str) -> tuple[float, float] | None: ...


class Verifier(Protocol):
    """A second opinion on a set the box is unsure of. May change the draft's confidences."""

    def watch(self, session: str, t: float, picture: Any, track: Track) -> None: ...
    def review(self, draft: SetDraft, options: list[str]) -> SetDraft: ...
    def forget(self, session: str) -> None: ...


@dataclass
class Pipeline:
    zones: list[Zone]
    emit: Callable[[dict], None]  # takes each event to be sent
    floors: dict[str, FloorMap] = field(default_factory=dict)  # per camera, if marked out
    face_spots: set[str] = field(default_factory=set)  # places close enough to a camera to match a face
    faces: FaceMatcher | None = None
    plates: PlateReader | None = None
    verifier: Verifier | None = None
    unsure_below: float = 0.7  # sets less sure than this get a second opinion, if there is a verifier
    pause_s: float = 15.0

    def __post_init__(self) -> None:
        self.enabled = False
        self.map = ZoneMap(self.zones)
        self.binder = self._binder()
        self.candidates: list[Candidate] = []
        self._trackers: dict[str, Tracker] = {}
        self._standing: dict[tuple[str, int], Presence] = {}  # where unlinked people have settled: only that
        self._followers: dict[str, Follower] = {}
        self._pictures: dict[str, Any] = {}
        self._now = 0.0

    # MARK: what the server says

    def roster(self, roster: dict, t: float) -> None:
        """Takes the server's latest word on whether cameras are on, and which visits are under way."""
        self._now = max(self._now, t)
        self.enabled = bool(roster.get("enabled"))
        if not self.enabled:
            self._stop_everything()
            return
        kinds = {zone["slug"]: zone.get("kind", "open") for zone in roster.get("zones", [])}
        if any(kinds.get(zone.slug, zone.kind) != zone.kind for zone in self.zones):
            self.zones = [Zone(**{**zone.__dict__, "kind": kinds.get(zone.slug, zone.kind)}) for zone in self.zones]
            self.map = ZoneMap(self.zones)
            self.binder.desks = {zone.slug for zone in self.zones if zone.kind == "checkin"}
        self.candidates = [Candidate(x["id"], x["name"], bool(x.get("today"))) for x in roster.get("exercises", [])]
        over, orphans = self.binder.sync([Visit.read(raw, read_time) for raw in roster.get("sessions", [])])
        for session in over:
            # The visit ended on the server (the member stopped it, or took their agreement back).
            # Whatever was under way is dropped, not sent.
            self._drop(session)
        for session in orphans:
            self.emit({"type": "lost", "session": session, "at": stamp(self._now)})

    def _binder(self) -> Binder:
        binder = Binder()
        binder.desks = {zone.slug for zone in self.zones if zone.kind == "checkin"}
        return binder

    def _stop_everything(self) -> None:
        for session in list(self._followers):
            self._drop(session)
        self.binder = self._binder()
        self._trackers, self._standing, self._pictures = {}, {}, {}

    def _drop(self, session: str) -> None:
        self._followers.pop(session, None)
        self.binder.release(session)
        if self.verifier:
            self.verifier.forget(session)

    # MARK: one picture

    def step(self, camera: str, t: float, people: list[Person], picture: Any = None) -> None:
        """Takes everyone the pose model found in one camera's picture at time t (the server's clock)."""
        self._now = max(self._now, t)
        if not self.enabled:
            return
        tracker = self._trackers.setdefault(camera, Tracker())
        tracks = tracker.update(t, people)
        floor = self.floors.get(camera)
        can_hand_over = floor is not None and len(self.floors) > 1

        for gone in tracker.ended:
            self._standing.pop((camera, gone.id), None)
            where = floor.to_floor(feet(gone.pose, gone.box)) if can_hand_over else None
            session = self.binder.lost((camera, gone.id), gone.last_seen, where)
            if session:
                self._lose(session, t)
        for a, b in tracker.crossed:
            for session in self.binder.unsure_after_crossing(camera, tracker.tracks.get(a), tracker.tracks.get(b)):  # type: ignore[arg-type]
                self._lose(session, t)

        settled: dict[int, str | None] = {}
        floors: dict[int, tuple[float, float]] = {}
        in_view = set()
        for track in tracks:
            at = feet(track.pose, track.box)
            zone = self.map.zones.get(self.map.locate(camera, at) or "")
            session = self.binder.who.get((camera, track.id))
            if session is not None:
                in_view.add(session)
                self._send_sets(self._followers[session].add(t, track.pose, zone), camera, picture)
                if self.verifier and picture is not None:
                    self.verifier.watch(session, t, picture, track)
                continue
            # Not linked to a visit: the only thing noted is which place they are standing in, so a
            # scan or a tap can find them. No joints are kept, nothing is counted, nothing is sent.
            presence = self._standing.setdefault((camera, track.id), Presence())
            presence.update(zone.slug if zone else None, t)
            settled[track.id] = presence.zone
            if floor is not None:
                floors[track.id] = floor.to_floor(at)

        for session, seen in list(self.binder.where.items()):
            if seen[0] == camera and session not in in_view:
                self._send_sets(self._followers[session].unseen(t), camera, picture)

        for session, track_id in self.binder.hand_over(t, camera, floors):
            self._followers[session].new_view()
            self._standing.pop((camera, track_id), None)
            settled.pop(track_id, None)
        for session in self.binder.given_up(t):
            self._lose(session, t, already_released=True)
        for visit, track_id in self.binder.link(t, camera, settled):
            self._follow(visit.id, camera, track_id, t, visit.link_kind or "zone")
            settled.pop(track_id, None)
        if self.faces is not None and picture is not None:
            self._look_for_faces(camera, t, picture, tracks, settled)
        if picture is not None and any(camera in zone.sleeves for zone in self.zones):
            self._pictures[camera] = picture  # the latest only, in memory, to read a resting bar from

    def _follow(self, session: str, camera: str, track_id: int, t: float, by: str) -> None:
        presence = self._standing.pop((camera, track_id), None)
        follower = self._followers.get(session) or Follower(session, pause_s=self.pause_s)
        follower.candidates = self.candidates
        if presence is not None:
            follower.presence = presence
        self._followers[session] = follower
        self.emit({"type": "bound", "session": session, "at": stamp(t), "by": by})

    def _lose(self, session: str, t: float, already_released: bool = False) -> None:
        follower = self._followers.pop(session, None)
        if follower:
            self._send_sets(follower.finish(t), None, None)
        if not already_released:
            self.binder.release(session)
        if self.verifier:
            self.verifier.forget(session)
        self.emit({"type": "lost", "session": session, "at": stamp(t)})

    def _look_for_faces(self, camera: str, t: float, picture: Any, tracks: list[Track], settled: dict[int, str | None]) -> None:
        waiting = [v.id for v in self.binder.visits.values() if v.face and v.id not in self.binder.where]
        if not waiting:
            return
        for track in tracks:
            if settled.get(track.id) in self.face_spots and (camera, track.id) not in self.binder.who:
                session = self.faces.match(picture, track, waiting)  # type: ignore[union-attr]
                if session is not None:
                    self.binder.bind(session, (camera, track.id))
                    self._follow(session, camera, track.id, t, "face")
                    waiting.remove(session)

    # MARK: what goes out

    def _send_sets(self, drafts: list[SetDraft], camera: str | None, picture: Any) -> None:
        for draft in drafts:
            zone = self.map.zones.get(draft.zone or "")
            if self.plates is not None and zone is not None and camera in zone.sleeves and self._pictures.get(camera) is not None:
                read = self.plates.read(self._pictures[camera], zone, camera)
                if read is not None:
                    draft.load_kg, draft.confidence["load"] = read[0], round(read[1], 2)
            sure = [draft.confidence.get(part) for part in ("exercise", "reps")]
            if self.verifier is not None and any(s is not None and s < self.unsure_below for s in sure):
                options = sorted({c.name for c in self.candidates if c.today} or {c.name for c in self.candidates})
                draft = self.verifier.review(draft, options)
            self.emit({
                "type": "set", "session": draft.session, "zone": draft.zone, "exercise": draft.exercise, "exercise_id": draft.exercise_id,
                "started_at": stamp(draft.started_at), "ended_at": stamp(draft.ended_at), "reps": draft.reps, "load_kg": draft.load_kg,
                "distance_m": draft.distance_m, "confidence": {key: value for key, value in draft.confidence.items() if key in ("exercise", "reps", "load")},
            })

    def close(self, t: float | None = None) -> None:
        """The box is stopping: send what was under way and say everyone is no longer followed."""
        t = self._now if t is None else t
        for session in list(self._followers):
            self._lose(session, t)
