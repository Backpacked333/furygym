"""From one followed person's joints to draft sets: what they did, how many, from when to when.

A set is a run of reps with no long pause, closed when the reps stop for a while or the person
leaves. Its times come from the reps themselves, which is far more exact than asking a language
model when something happened (the best one measured placed 19 of 100 moments within half a second).

Which movement it was is decided here by simple rules about posture: where the hands are, whether
the body is upright or lying, whether the feet are split. That is a starting point. The research is
clear that a small classifier trained on a few hundred of the gym's own confirmed sets will do
better; members' corrections in the app are those examples.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import numpy as np

from .reps import MOVEMENTS, Rep, RepCounter, sure_of_count, torso
from .types import MIN_JOINT, K, Pose, SetDraft
from .zones import Presence, Zone

# What each family is called when the box cannot say which exact exercise it was.
PLAIN = {
    "squat": "squat", "lunge": "lunge", "hinge": "deadlift", "swing": "kettlebell_swing", "press": "overhead_press", "pull": "pull_up",
    "pushup": "push_up", "bench": "bench_press", "burpee": "burpee", "situp": "sit_up", "thruster": "thruster",
}

# Which family an exercise from the gym's library belongs to, by words in its name. First match wins.
# Anything not listed (cleans, snatches, carries, rowing) is not recognised by the cameras yet.
_WORDS = (
    ("thruster", "thruster"), ("wall_ball", "thruster"), ("burpee", "burpee"), ("bench", "bench"), ("push_up", "pushup"), ("pushup", "pushup"),
    ("pull_up", "pull"), ("pullup", "pull"), ("chin_up", "pull"), ("chest_to_bar", "pull"), ("sit_up", "situp"), ("situp", "situp"),
    ("swing", "swing"), ("lunge", "lunge"), ("split_squat", "lunge"), ("squat", "squat"), ("deadlift", "hinge"), ("rdl", "hinge"),
    ("push_press", "press"), ("jerk", "press"), ("press", "press"),
)


def key_of(name: str) -> str:
    """An exercise's name as the short key sent with a set: "Back Squat" becomes "back_squat"."""
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:40] or "unknown"


def family_of(name: str) -> str | None:
    key = key_of(name)
    return next((family for word, family in _WORDS if word in key), None)


@dataclass(frozen=True)
class Candidate:
    """An exercise from the gym's library, as the roster lists it."""

    id: str
    name: str
    today: bool = False  # in a workout published for today


@dataclass
class _Picture:
    t: float
    hands_below_hips: bool
    hands_overhead: bool
    hands_under_shoulders: bool
    lying: bool
    low: bool
    wrist_y: float
    shoulder_y: float
    knee_gap: float


def _picture(t: float, pose: Pose, scale: float) -> _Picture | None:
    shoulders, hips, wrists = pose.mid("shoulder"), pose.mid("hip"), pose.mid("wrist")
    if shoulders is None or hips is None or wrists is None:
        return None
    ankles = pose.mid("ankle")
    head = pose.at("nose")[1] if pose.conf[K["nose"]] >= MIN_JOINT else shoulders[1] - 0.35 * scale
    knees = abs(float(pose.at("left_knee")[1] - pose.at("right_knee")[1])) / scale if pose.seen("left_knee", "right_knee") else 0.0
    return _Picture(
        t,
        hands_below_hips=bool(wrists[1] > hips[1]),
        hands_overhead=bool(wrists[1] < head),
        hands_under_shoulders=bool(wrists[1] > shoulders[1]),
        lying=bool(abs(shoulders[1] - hips[1]) < 0.45 * float(np.linalg.norm(shoulders - hips))),
        low=bool(ankles is not None and (ankles[1] - shoulders[1]) / scale < 1.2),
        wrist_y=float(wrists[1]) / scale, shoulder_y=float(shoulders[1]) / scale, knee_gap=knees,
    )


def which_family(reps: dict[str, list[Rep]], pictures: list[_Picture]) -> tuple[str | None, float]:
    """Which family of movement a run of reps was, and how sure (0 to 1). None if nothing fits.

    Every counter runs all the time, and most movements set off more than one: a squat moves the
    hands as well as the hips. Each rule below looks at posture only during the reps its own counter
    found, so that walking up to the bar or jumping to the rig does not blur the picture.
    """
    counts = {family: len(found) for family, found in reps.items() if found}

    def during(*families: str) -> list[_Picture]:
        spans = [(reps[f][0].started_at, reps[f][-1].ended_at) for f in families if counts.get(f)]
        return [p for p in pictures if any(start <= p.t <= end for start, end in spans)]

    def share(seen: list[_Picture], name: str) -> float:
        return float(np.mean([getattr(p, name) for p in seen])) if seen else 0.0

    def moved(seen: list[_Picture], name: str) -> float:
        """How far something moved, ignoring the odd stray picture."""
        values = [getattr(p, name) for p in seen]
        return float(np.percentile(values, 90) - np.percentile(values, 10)) if values else 0.0

    def split(seen: list[_Picture]) -> float:
        return float(np.percentile([p.knee_gap for p in seen], 85)) if seen else 0.0

    if counts.get("burpee"):
        return "burpee", 0.85  # nothing else takes the shoulders from standing height to the floor and back
    seen = during("situp")
    if seen and share(seen, "low") > 0.8 and not (share(seen, "lying") > 0.8 and share(seen, "hands_under_shoulders") > 0.5):
        return "situp", 0.7
    seen = during("pushup", "bench")
    if seen and share(seen, "lying") > 0.7:
        under = share(seen, "hands_under_shoulders")
        return ("pushup", 0.5 + 0.8 * abs(under - 0.5)) if under > 0.5 else ("bench", 0.4 + 0.6 * abs(under - 0.5))
    seen = during("pull")
    if seen and share(seen, "hands_under_shoulders") < 0.1 and moved(seen, "wrist_y") < 0.35 * max(moved(seen, "shoulder_y"), 1e-6):
        return "pull", 0.85  # the hands stay put and the body moves
    seen = during("swing")
    if seen and 0.15 < share(seen, "hands_below_hips") < 0.85 and counts["swing"] >= counts.get("press", 0) - 1:
        return "swing", 0.7
    seen = during("hinge", "lunge")
    if seen and share(seen, "hands_below_hips") > 0.7:
        if counts.get("lunge") and split(during("lunge")) > 0.3:
            return "lunge", 0.7
        if counts.get("hinge"):
            return "hinge", 0.8
    squats, presses = counts.get("squat", 0), counts.get("press", 0)
    if squats and presses and share(during("squat"), "hands_overhead") > 0.08 and abs(squats - presses) <= 1 + 0.2 * squats:
        return "thruster", 0.75
    seen = during("press")
    if presses and squats < max(1, presses // 2) and moved(seen, "shoulder_y") < 0.5 * max(moved(seen, "wrist_y"), 1e-6):
        return "press", 0.8
    if squats or counts.get("lunge"):
        if split(during("squat", "lunge")) > 0.3:
            return "lunge", 0.75
        return ("squat", 0.85) if squats else ("squat", 0.4)  # shallow: counted, but not trusted
    if counts.get("hinge"):
        return "hinge", 0.5
    return None, 0.0


@dataclass
class Follower:
    """Everything the box keeps about one person it has been asked to follow. Gone when the visit ends."""

    session: str
    candidates: list[Candidate] = field(default_factory=list)
    pause_s: float = 15.0  # this long without a rep and the set is over
    shortest_visit_s: float = 5.0  # less than this at a station is walking through it

    def __post_init__(self) -> None:
        self.presence = Presence()
        self._counters = {family: RepCounter(movement) for family, movement in MOVEMENTS.items()}
        self._seen: dict[str, list[tuple[float, bool]]] = {family: [] for family in MOVEMENTS}
        self._pictures: list[_Picture] = []
        self._scale: float | None = None
        self._scale_t = 0.0
        self._last_rep_t: float | None = None
        self._visit: tuple[Zone, float] | None = None  # the station they are working at, and since when
        self._last_t = 0.0

    # MARK: taking pictures in

    def add(self, t: float, pose: Pose, zone: Zone | None) -> list[SetDraft]:
        """Takes the next picture of them and the place their feet are in. Returns any sets it completes."""
        done: list[SetDraft] = []
        self._last_t = t
        for change, slug, when in self.presence.update(zone.slug if zone else None, t):
            if change == "leave":
                done += self._end_visit(when) if self._visit else self._close(when)
            elif zone is not None and zone.slug == slug and zone.times_visits:
                done += self._close(when)
                self._visit = (zone, when)

        length = torso(pose)
        if length:
            # The longest the torso has looked lately is the truest: leaning towards the camera shortens it.
            faded = (self._scale or 0.0) * float(np.exp(-(t - self._scale_t) / 20.0))
            self._scale, self._scale_t = max(length, faded), t
        if self._scale:
            for family, counter in self._counters.items():
                self._seen[family].append((t, counter.movement.reading(pose, self._scale) is not None))
                if counter.add(t, pose, self._scale) is not None:
                    self._last_rep_t = t
            picture = _picture(t, pose, self._scale)
            if picture is not None:
                self._pictures.append(picture)
        if self._last_rep_t is not None and t - self._last_rep_t > self.pause_s and not self._visit:
            done += self._close(t)
        elif self._last_rep_t is None and len(self._pictures) > 600:
            self._forget(keep_since=t - 20.0)
        return done

    def new_view(self) -> None:
        """Another camera has picked them up: they are a different size in its picture."""
        self._scale = None
        for counter in self._counters.values():
            counter.add(self._last_t + 60.0, None, None)  # as if unseen for a while: any half-made rep is dropped

    def unseen(self, t: float) -> list[SetDraft]:
        """A picture in which they could not be found."""
        self._last_t = t
        for family, counter in self._counters.items():
            self._seen[family].append((t, False))
            counter.add(t, None, None)
        return self._close(t) if self._last_rep_t is not None and t - self._last_rep_t > self.pause_s else []

    def finish(self, t: float | None = None) -> list[SetDraft]:
        """They were lost or the visit ended: close whatever was under way."""
        t = self._last_t if t is None else t
        return self._end_visit(t) if self._visit else self._close(t)

    # MARK: closing sets

    def _forget(self, keep_since: float = float("inf")) -> None:
        self._pictures = [p for p in self._pictures if p.t >= keep_since]
        for family, counter in self._counters.items():
            counter.reps = []
            self._seen[family] = [(t, seen) for t, seen in self._seen[family] if t >= keep_since]
        self._last_rep_t = None

    def _close(self, t: float) -> list[SetDraft]:
        if self._visit:
            return []  # at a station the visit is the set; reps there are counted when the visit ends
        reps = {family: list(counter.reps) for family, counter in self._counters.items() if counter.reps}
        if not reps:
            return []
        family, sure = which_family(reps, self._pictures)
        counted = reps.get("squat" if family == "thruster" else family or "") or []
        draft = self._draft(family, sure, counted, self.presence.zone) if family and counted else None
        self._forget(keep_since=t - 5.0)
        return [draft] if draft else []

    def _draft(self, family: str, sure: float, reps: list[Rep], zone: str | None) -> SetDraft:
        start, end = reps[0].started_at, reps[-1].ended_at
        counter = "squat" if family == "thruster" else family
        seen = [was for t, was in self._seen.get(counter, []) if start <= t <= end]
        exercise, exercise_id, sure = self._name(family, sure)
        return SetDraft(
            self.session, exercise, start, end, exercise_id=exercise_id, zone=zone, reps=len(reps),
            confidence={"exercise": round(sure, 2), "reps": round(sure_of_count(reps, float(np.mean(seen)) if seen else 1.0), 2), "load": None},
        )

    def _name(self, family: str, sure: float) -> tuple[str, str | None, float]:
        """The exact exercise, if today's workout leaves only one it could be."""
        same = [c for c in self.candidates if family_of(c.name) == family]
        today = [c for c in same if c.today]
        planned = {family_of(c.name) for c in self.candidates if c.today} - {None}
        if len(today) == 1:
            return key_of(today[0].name), today[0].id, sure
        if planned and family not in planned:
            sure *= 0.6  # not something in today's workout: possible, but less likely than a mistake
        if len(today) > 1:
            sure *= 0.6  # back squat or front squat: the box cannot tell, so it does not pick
        return PLAIN[family], None, sure

    def _end_visit(self, t: float) -> list[SetDraft]:
        if self._visit is None:
            return []
        (zone, since), self._visit = self._visit, None
        if t - since < self.shortest_visit_s:
            return []
        # What is done at a station, and at what weight, is set on the Cameras page and filled in by
        # the server. The box adds the time, the distance if the lane has one, and the reps if any.
        counted = self._counters[zone.count].reps if zone.count in self._counters else []
        reps = len([rep for rep in counted if rep.started_at >= since]) or None
        self._forget(keep_since=t - 5.0)
        return [SetDraft(
            self.session, "station", since, t, zone=zone.slug, reps=reps, distance_m=zone.distance_m,
            confidence={"exercise": None, "reps": 0.6 if reps else None, "load": None},
        )]
