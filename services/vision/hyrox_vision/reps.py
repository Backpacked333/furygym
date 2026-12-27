"""Counting reps from joints.

Each movement is reduced to one number that goes away from where it started and comes back once
per rep: how high the hips are for a squat, how far the hands are above the shoulders for a press.
A rep is counted when that number has travelled far enough and returned. No language model is
involved: the best one measured got the count exactly right on 42% of clips, where this method,
on clear single-person video, is reported at 95% and up. On a busy gym floor nobody has published
a figure, which is what the pilot is for.

Two rules keep it honest:
  * a joint the pose model is unsure of is treated as not seen, and nothing is counted from it;
  * every rep and every set carries how sure the count is, and a gap in view during a set lowers it.

All distances are divided by the person's own torso length, so the same thresholds hold whether
they are near the camera or far from it. The thresholds are starting points, to be tuned on the
gym's own footage.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np

from .geometry import angle
from .types import K, Pose

Reading = tuple[float, float] | None  # the number and how sure the joints behind it were; None when not seen


def torso(pose: Pose) -> float | None:
    """Shoulder to hip, in pixels: the ruler everything else is measured against."""
    shoulders, hips = pose.mid("shoulder"), pose.mid("hip")
    if shoulders is None or hips is None:
        return None
    return float(np.linalg.norm(shoulders - hips))


def _height(pose: Pose, upper: str, lower: str, scale: float) -> Reading:
    """How far one pair of joints is above another, in torso lengths."""
    top, bottom = pose.mid(upper), pose.mid(lower)
    if top is None or bottom is None:
        return None
    return (float(bottom[1] - top[1]) / scale, pose.sureness(upper, lower))


def hip_height(pose: Pose, scale: float) -> Reading:
    """Hips above ankles. Drops in a squat, a lunge, a wall ball."""
    return _height(pose, "hip", "ankle", scale)


def hand_height(pose: Pose, scale: float) -> Reading:
    """Hands above ankles. Rises in a deadlift, a clean, a kettlebell swing."""
    return _height(pose, "wrist", "ankle", scale)


def hands_over_shoulders(pose: Pose, scale: float) -> Reading:
    """Hands above shoulders. Rises in a press; in a pull-up the shoulders rise to the hands instead."""
    return _height(pose, "wrist", "shoulder", scale)


def shoulder_height(pose: Pose, scale: float) -> Reading:
    """Shoulders above ankles. Falls to the floor and back in a burpee."""
    return _height(pose, "shoulder", "ankle", scale)


def chest_rise(pose: Pose, scale: float) -> Reading:
    """Shoulders above hips. Rises in a sit-up."""
    return _height(pose, "shoulder", "hip", scale)


def elbow_bend(pose: Pose, scale: float) -> Reading:
    """The elbow's angle, as a share of straight. Closes in a push-up or a bench press."""
    found = []
    for side in ("left", "right"):
        if pose.seen(f"{side}_shoulder", f"{side}_elbow", f"{side}_wrist"):
            sure = float(min(pose.conf[K[f"{side}_{part}"]] for part in ("shoulder", "elbow", "wrist")))
            found.append((angle(pose.at(f"{side}_shoulder"), pose.at(f"{side}_elbow"), pose.at(f"{side}_wrist")) / 180.0, sure))
    if not found:
        return None
    return (float(np.mean([value for value, _ in found])), float(np.max([sure for _, sure in found])))


@dataclass(frozen=True)
class Movement:
    """How one family of movements is counted."""

    family: str
    reading: Callable[[Pose, float], Reading]
    away: int  # -1 if the number falls during a rep and comes back up, +1 if it rises and comes back down
    travel: float  # how far it must go to count
    shortest_s: float = 0.4  # a rep faster than this is a twitch or the model's jitter
    longest_s: float = 12.0  # one slower than this is somebody changing position


MOVEMENTS = {m.family: m for m in (
    Movement("squat", hip_height, -1, travel=0.45),
    Movement("lunge", hip_height, -1, travel=0.28),
    Movement("hinge", hand_height, +1, travel=0.55),  # deadlift, clean pull, Romanian deadlift
    Movement("swing", hand_height, +1, travel=1.3),  # kettlebell swing
    Movement("press", hands_over_shoulders, +1, travel=0.6),  # strict press, push press, jerk
    Movement("pull", hands_over_shoulders, -1, travel=0.5),  # pull-up, chin-up, chest to bar
    Movement("pushup", elbow_bend, -1, travel=0.22, shortest_s=0.3),
    Movement("bench", elbow_bend, -1, travel=0.22),
    Movement("burpee", shoulder_height, -1, travel=1.4, shortest_s=0.8),
    Movement("situp", chest_rise, +1, travel=0.5),
)}


@dataclass(frozen=True)
class Rep:
    started_at: float
    turned_at: float  # the bottom of a squat, the top of a press
    ended_at: float
    travel: float
    sureness: float  # 0 to 1: how well the joints were seen throughout


@dataclass
class RepCounter:
    """Watches one person doing one family of movement, a picture at a time."""

    movement: Movement
    smooth_s: float = 0.12  # the model's jitter is evened out over about this long
    blind_s: float = 2.5  # unseen for longer than this in the middle of a rep, and the rep is abandoned
    reps: list[Rep] = field(default_factory=list)

    def __post_init__(self) -> None:
        self._value: float | None = None
        self._last_t: float | None = None
        self._home: float | None = None  # the level the movement starts from: the lowest since the last rep
        self._home_t = 0.0  # when they were last there
        self._turn: float | None = None  # the furthest they have got in this rep
        self._turn_t = 0.0
        self._out_t = 0.0
        self._out = False
        self._sure: list[float] = []
        self._pictures = 0  # pictures since the rep began, seen or not

    def _reset(self, level: float | None, t: float) -> None:
        self._home, self._home_t, self._turn, self._out = level, t, None, False
        self._sure, self._pictures = [], 0

    def add(self, t: float, pose: Pose | None, scale: float | None) -> Rep | None:
        """Takes the next picture of the person. Returns a rep in the picture that completes one."""
        reading = self.movement.reading(pose, scale) if pose is not None and scale else None
        if reading is None:
            if self._out:
                self._pictures += 1
            if self._last_t is not None and t - self._last_t > self.blind_s:
                self._value = None
                self._reset(None, t)
            return None
        raw, sure = reading
        level = raw * self.movement.away  # from here on, a rep always goes UP and comes back down
        if self._value is None or self._last_t is None:
            self._value = level
        else:
            weight = 1.0 - float(np.exp(-(t - self._last_t) / self.smooth_s))
            self._value += weight * (level - self._value)
        self._last_t, level = t, self._value
        travel = self.movement.travel

        if self._home is None:
            self._reset(level, t)
            return None
        if not self._out:
            self._home = min(self._home, level)
            if level <= self._home + 0.25 * travel:
                self._home_t = t  # still at home
            elif level - self._home >= travel:
                self._out, self._out_t, self._turn, self._turn_t = True, t, level, t
                self._sure, self._pictures = [sure], 1
            return None

        self._pictures += 1
        self._sure.append(sure)
        if level > self._turn:
            self._turn, self._turn_t = level, t
        if t - self._out_t > self.movement.longest_s:
            self._reset(level, t)  # went away and stayed: sat down, lay down, walked off
            return None
        # Back far enough to call it a rep: half of the way, judged against a rep of ordinary size so
        # that getting into position first (lifting the bar to the shoulders before pressing it)
        # does not hide the reps that follow.
        went = self._turn - self._home
        if self._turn - level < max(0.75 * travel, 0.5 * min(went, 2 * travel)):
            return None
        rep = Rep(self._home_t, self._turn_t, t, went, sureness=float(np.mean(self._sure)) * len(self._sure) / self._pictures)
        self._reset(level, t)
        if rep.ended_at - rep.started_at < self.movement.shortest_s:
            return None
        self.reps.append(rep)
        return rep


def sure_of_count(reps: list[Rep], seen_share: float) -> float:
    """How far to trust the number of reps in a set, 0 to 1.

    Lower when joints were poorly seen, when the person was out of view for part of the set (a rep
    may have been missed), when the reps are uneven in length (one may be two, or half of one),
    and when there is only one (a single lift looks much like picking the bar up).
    """
    if not reps:
        return 0.0
    sure = float(np.mean([rep.sureness for rep in reps])) * min(1.0, 0.4 + 0.6 * seen_share)
    if len(reps) >= 3:
        lengths = np.array([rep.ended_at - rep.started_at for rep in reps])
        uneven = float(np.std(lengths) / max(np.mean(lengths), 1e-6))
        sure *= float(np.clip(1.25 - uneven, 0.5, 1.0))
    if len(reps) == 1:
        sure *= 0.7
    return float(np.clip(sure, 0.0, 1.0))
