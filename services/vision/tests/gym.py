"""Shared pieces for the tests: a made-up gym, and a way to play stick figures through the box."""

from __future__ import annotations

from hyrox_vision.pipeline import Pipeline, stamp
from hyrox_vision.synth import Performer, SynthCamera
from hyrox_vision.zones import Zone

T0 = 1_800_000_000.0  # an arbitrary moment; the box only ever compares times
FPS = 12

SQUAT = {"id": "11111111-1111-4111-8111-111111111111", "name": "Back Squat", "today": True}
PRESS = {"id": "22222222-2222-4222-8222-222222222222", "name": "Strict Press", "today": True}
DEADLIFT = {"id": "33333333-3333-4333-8333-333333333333", "name": "Deadlift", "today": False}


def visit(session: str, zone: str | None = None, asked: float = T0, following: bool = False, kind: str = "checkin", face: bool = False) -> dict:
    """A visit as the server lists it. A scan at the desk names no place; a tap in the app does."""
    return {"id": session, "following": following, "link": {"kind": kind, "zone": zone, "requested_at": stamp(asked)}, "face": face}


def roster(*visits: dict, enabled: bool = True, exercises: tuple = (SQUAT, PRESS, DEADLIFT)) -> dict:
    return {"enabled": enabled, "server_time": stamp(T0), "zones": [], "exercises": list(exercises), "sessions": list(visits)}


class Gym:
    """One camera looking along a wall: the front desk at 1 m, a rack at 4 m, a sled lane from 7 to 9 m."""

    def __init__(self, **camera):
        self.camera = SynthCamera(**camera)
        self.zones = [
            Zone("front-desk", "checkin", {"cam": self.camera.spot(1.0)}),
            Zone("rack-1", "rack", {"cam": self.camera.spot(4.0, 0.9)}),
            Zone("sled-lane", "lane", {"cam": self.camera.spot(8.0, 1.2)}, distance_m=50),
        ]
        self.events: list[dict] = []
        self.pipeline = Pipeline(self.zones, self.events.append)

    def play(self, performers: list[Performer], seconds: float | None = None, start: float = T0, looks=None, each_picture=None) -> float:
        """Plays the performers through the box. Returns the time it stopped at."""
        seconds = max(p.length() for p in performers) if seconds is None else seconds
        for picture in range(int(seconds * FPS)):
            t = picture / FPS
            if each_picture:
                each_picture(start + t)
            self.pipeline.step("cam", start + t, self.camera.people(performers, t, looks))
        return start + seconds

    def of(self, kind: str) -> list[dict]:
        return [event for event in self.events if event["type"] == kind]
