"""Stick figures that train like people, for testing the box without a camera.

These stand in for the pose model's output: joints for somebody who walks in, squats five, rests
and presses three. They prove the logic downstream (following, linking, counting, timing, sending)
and nothing about how well a real camera sees a real gym. That is measured in the pilot.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np

from .types import KEYPOINTS, Person, Pose

# A body about 1.75 m tall, in metres. x is forwards, y is up, as seen from the side.
SHIN, THIGH, TORSO, UPPER_ARM, FOREARM = 0.45, 0.45, 0.52, 0.30, 0.27
ANKLE = 0.08
HIP = ANKLE + SHIN + THIGH
SHOULDER = HIP + TORSO
# How far each joint sits to the side of the body's midline, for views that are not side-on.
WIDTH = {"shoulder": 0.19, "elbow": 0.22, "wrist": 0.20, "hip": 0.13, "knee": 0.13, "ankle": 0.13, "eye": 0.03, "ear": 0.07}

Joints = dict[str, tuple[float, float]]


def _bend(a: tuple[float, float], b: tuple[float, float], first: float, second: float, towards: float) -> tuple[float, float]:
    """The middle joint of a two-part limb from a to b (a knee, an elbow), bent to the given side."""
    ax, ay = a
    bx, by = b
    reach = min(max(float(np.hypot(bx - ax, by - ay)), 1e-6), first + second - 1e-6)
    along = (first**2 - second**2 + reach**2) / (2 * reach)
    off = float(np.sqrt(max(first**2 - along**2, 0.0)))
    ux, uy = (bx - ax) / reach, (by - ay) / reach
    return (ax + along * ux - towards * off * uy, ay + along * uy + towards * off * ux)


def _body(hip: tuple[float, float], lean_deg: float) -> tuple[tuple[float, float], tuple[float, float]]:
    lean = np.radians(lean_deg)
    shoulder = (hip[0] + TORSO * float(np.sin(lean)), hip[1] + TORSO * float(np.cos(lean)))
    return shoulder, (shoulder[0] + 0.08, shoulder[1] + 0.18)


def stand(_: float = 0.0) -> Joints:
    return {"ankle": (0, ANKLE), "knee": (0.02, ANKLE + SHIN), "hip": (0, HIP), "shoulder": (0, SHOULDER),
            "elbow": (0, SHOULDER - UPPER_ARM), "wrist": (0.02, SHOULDER - UPPER_ARM - FOREARM), "nose": (0.08, SHOULDER + 0.18)}


def squat(d: float) -> Joints:
    """A back squat. d runs from 0 standing to 1 at the bottom."""
    ankle, hip = (0.0, ANKLE), (-0.28 * d, HIP - 0.50 * d)
    shoulder, nose = _body(hip, 40 * d)
    return {"ankle": ankle, "knee": _bend(ankle, hip, SHIN, THIGH, -1), "hip": hip, "shoulder": shoulder,
            "elbow": (shoulder[0] - 0.08, shoulder[1] - 0.24), "wrist": (shoulder[0] + 0.05, shoulder[1] - 0.03), "nose": nose}


def deadlift(d: float) -> Joints:
    """d runs from 0 with the bar on the floor to 1 standing tall, as the lift does."""
    d = 1 - d
    ankle, hip = (0.0, ANKLE), (-0.30 * d, HIP - 0.33 * d)
    shoulder, nose = _body(hip, 65 * d)
    return {"ankle": ankle, "knee": _bend(ankle, hip, SHIN, THIGH, -1), "hip": hip, "shoulder": shoulder,
            "elbow": (shoulder[0], shoulder[1] - UPPER_ARM), "wrist": (shoulder[0], shoulder[1] - UPPER_ARM - FOREARM), "nose": nose}


def press(d: float) -> Joints:
    """An overhead press. d runs from 0 with the bar at the shoulders to 1 overhead."""
    joints = stand()
    wrist = (0.10, SHOULDER + 0.02 + 0.53 * d)
    return {**joints, "wrist": wrist, "elbow": _bend(joints["shoulder"], wrist, UPPER_ARM, FOREARM, -1)}


def pull_up(d: float) -> Joints:
    """d runs from 0 hanging to 1 with the chin over the bar."""
    wrist = (0.0, 2.30)
    shoulder = (0.0, 2.30 - 0.56 + 0.44 * d)
    hip = (0.0, shoulder[1] - TORSO)
    return {"wrist": wrist, "shoulder": shoulder, "elbow": _bend(shoulder, wrist, UPPER_ARM, FOREARM, 1), "hip": hip,
            "knee": (0.03, hip[1] - THIGH), "ankle": (0.0, hip[1] - THIGH - SHIN), "nose": (0.08, shoulder[1] + 0.18)}


def push_up(d: float) -> Joints:
    """d runs from 0 with arms straight to 1 with the chest at the floor."""
    wrist, ankle = (0.0, 0.02), (-1.42, ANKLE)
    shoulder = (0.0, 0.56 - 0.40 * d)
    hip = (-0.52, 0.08 + 0.72 * shoulder[1])
    return {"wrist": wrist, "shoulder": shoulder, "elbow": _bend(shoulder, wrist, UPPER_ARM, FOREARM, 1), "hip": hip,
            "knee": ((hip[0] + ankle[0]) / 2, (hip[1] + ankle[1]) / 2), "ankle": ankle, "nose": (0.2, shoulder[1] + 0.05)}


def bench_press(d: float) -> Joints:
    """Lying on a bench. d runs from 0 with arms straight to 1 with the bar at the chest."""
    shoulder, hip = (0.0, 0.50), (TORSO, 0.50)
    wrist = (0.0, 0.50 + 0.56 - 0.36 * d)
    return {"shoulder": shoulder, "hip": hip, "wrist": wrist, "elbow": _bend(shoulder, wrist, UPPER_ARM, FOREARM, -1),
            "knee": (TORSO + 0.42, 0.50), "ankle": (TORSO + 0.44, ANKLE), "nose": (-0.2, 0.55)}


def sit_up(d: float) -> Joints:
    """d runs from 0 lying back to 1 sitting up."""
    hip = (0.0, 0.10)
    lean = np.radians(88 - 75 * d)
    shoulder = (-TORSO * float(np.sin(lean)), hip[1] + TORSO * float(np.cos(lean)))
    return {"hip": hip, "shoulder": shoulder, "knee": (0.40, 0.42), "ankle": (0.72, ANKLE),
            "elbow": (shoulder[0] + 0.15, shoulder[1] + 0.05), "wrist": (shoulder[0] + 0.05, shoulder[1] + 0.15), "nose": (shoulder[0] - 0.05, shoulder[1] + 0.2)}


def lunge(d: float) -> Joints:
    """A split-stance lunge, left foot forward. d runs from 0 standing in the split to 1 at the bottom."""
    front, back = (0.42, ANKLE), (-0.50, 0.12)
    hip = (-0.04, 0.93 - 0.40 * d)
    joints = stand()
    shoulder, nose = _body(hip, 5)
    return {**joints, "hip": hip, "shoulder": shoulder, "nose": nose, "elbow": (shoulder[0], shoulder[1] - UPPER_ARM), "wrist": (shoulder[0], shoulder[1] - UPPER_ARM - FOREARM),
            "left_ankle": front, "right_ankle": back, "left_knee": _bend(front, hip, SHIN, THIGH, -1), "right_knee": _bend(back, hip, SHIN, THIGH, -1)}


def swing(d: float) -> Joints:
    """A kettlebell swing. d runs from 0 with the bell between the legs to 1 at eye level."""
    hip = (-0.25 * (1 - d), HIP - 0.22 * (1 - d))
    shoulder, nose = _body(hip, 50 * (1 - d))
    reach = np.radians(-25 + 120 * d)  # the arms' angle from straight down, swinging forwards and up
    wrist = (shoulder[0] + 0.57 * float(np.sin(reach)), shoulder[1] - 0.57 * float(np.cos(reach)))
    ankle = (0.0, ANKLE)
    return {"ankle": ankle, "knee": _bend(ankle, hip, SHIN, THIGH, -1), "hip": hip, "shoulder": shoulder,
            "elbow": ((shoulder[0] + wrist[0]) / 2, (shoulder[1] + wrist[1]) / 2), "wrist": wrist, "nose": nose}


def _mix(a: Joints, b: Joints, share: float) -> Joints:
    names = set(a) | set(b)

    def get(joints: Joints, name: str) -> tuple[float, float]:
        return joints.get(name) or joints[name.split("_")[-1]]

    return {name: tuple((1 - share) * np.array(get(a, name)) + share * np.array(get(b, name))) for name in names}  # type: ignore[misc]


def burpee(d: float) -> Joints:
    """d runs from 0 standing to 1 with the chest on the floor, by way of a crouch."""
    crouch = {**squat(1.0), "wrist": (0.25, 0.05), "elbow": (0.2, 0.3)}
    floor = {name: (x + 0.3, y) for name, (x, y) in push_up(1.0).items()}
    return _mix(stand(), crouch, d * 2) if d < 0.5 else _mix(crouch, floor, d * 2 - 1)


def thruster(d: float) -> Joints:
    """A squat straight into a press: d runs 0 (bar overhead) to 1 (bottom of the squat)."""
    if d > 0.5:
        return {**squat(d * 2 - 1)}
    joints = press(1 - d * 2)
    return joints


MOVES: dict[str, Callable[[float], Joints]] = {
    "squat": squat, "deadlift": deadlift, "press": press, "pull_up": pull_up, "push_up": push_up, "bench_press": bench_press,
    "sit_up": sit_up, "lunge": lunge, "swing": swing, "burpee": burpee, "thruster": thruster,
}


# MARK: what a person does, step by step

@dataclass(frozen=True)
class Stand:
    seconds: float


@dataclass(frozen=True)
class Walk:
    seconds: float
    to: float  # metres along the floor, left to right in the picture


@dataclass(frozen=True)
class Reps:
    move: str
    count: int
    each_s: float = 3.0
    depth: float = 1.0


@dataclass(frozen=True)
class Away:
    """Out of every camera's view."""

    seconds: float


Step = Stand | Walk | Reps | Away


@dataclass
class Performer:
    steps: list[Step]
    at: float = 1.0  # where they start, metres along the floor
    facing: int = 1  # +1 facing right in the picture, -1 facing left

    def length(self) -> float:
        return sum(step.count * step.each_s if isinstance(step, Reps) else step.seconds for step in self.steps)

    def joints_at(self, t: float) -> tuple[Joints, float] | None:
        """Their joints and where they are standing at t seconds into their script. None while away."""
        at = self.at
        for step in self.steps:
            long = step.count * step.each_s if isinstance(step, Reps) else step.seconds
            if t >= long:
                t -= long
                at = step.to if isinstance(step, Walk) else at
                continue
            if isinstance(step, Away):
                return None
            if isinstance(step, Walk):
                share = t / step.seconds
                sway = 0.03 * float(np.sin(t * 10))
                joints = stand()
                return ({**joints, "left_ankle": (0.15 * float(np.sin(t * 6)), ANKLE), "right_ankle": (-0.15 * float(np.sin(t * 6)), ANKLE), "hip": (0, HIP + sway)}, at + (step.to - at) * share)
            if isinstance(step, Reps):
                phase = (t % step.each_s) / step.each_s
                d = step.depth * (1 - float(np.cos(2 * np.pi * phase))) / 2
                return (MOVES[step.move](d), at)
            return (stand(), at)
        return None


@dataclass
class SynthCamera:
    """Turns metres into the pixels a wall camera would give, with the pose model's kind of noise."""

    pixels_per_metre: float = 190.0
    floor_px: float = 980.0
    left_px: float = 100.0
    view_deg: float = 30.0  # 0 is side-on, 90 is facing the camera
    noise_px: float = 2.5
    sure: float = 0.9
    seed: int = 7
    hidden: set[str] = field(default_factory=set)  # joints behind something, e.g. {"knee", "ankle"}

    def __post_init__(self) -> None:
        self._random = np.random.default_rng(self.seed)

    def person(self, joints: Joints, at: float, facing: int = 1, look: np.ndarray | None = None) -> Person:
        turn = np.radians(self.view_deg)
        xy, conf = np.zeros((17, 2)), np.zeros(17)
        for index, name in enumerate(KEYPOINTS):
            side, _, part = name.partition("_")
            if name == "nose":
                side, part = "", "nose"
            x, y = joints.get(name) or joints.get(part) or joints["nose"]
            z = (WIDTH.get(part, 0.0) if side == "left" else -WIDTH.get(part, 0.0)) if side else 0.0
            if part in ("eye", "ear"):
                y += 0.03
            xy[index] = (self.left_px + self.pixels_per_metre * (at + facing * x * float(np.cos(turn)) + z * float(np.sin(turn))), self.floor_px - self.pixels_per_metre * y)
            conf[index] = self.sure
        xy += self._random.normal(0, self.noise_px, xy.shape)
        conf = np.clip(conf + self._random.normal(0, 0.03, 17), 0, 1)
        for index, name in enumerate(KEYPOINTS):
            if name.split("_")[-1] in self.hidden:
                conf[index] = 0.15
                xy[index] += self._random.normal(0, 40, 2)
        left, top = xy[:, 0].min() - 25, xy[:, 1].min() - 30
        right, bottom = xy[:, 0].max() + 25, max(xy[:, 1].max() + 15, top + 10)
        return Person((float(left), float(top), float(right), float(bottom)), 0.92, Pose(xy, conf), look)

    def people(self, performers: list[Performer], t: float, looks: list[np.ndarray | None] | None = None) -> list[Person]:
        found = []
        for index, performer in enumerate(performers):
            placed = performer.joints_at(t)
            if placed is not None:
                found.append(self.person(placed[0], placed[1], performer.facing, looks[index] if looks else None))
        return found

    def spot(self, at: float, half_width: float = 0.6) -> list[tuple[float, float]]:
        """The outline of a patch of floor around a place, for drawing a zone there."""
        left, right = self.left_px + self.pixels_per_metre * (at - half_width), self.left_px + self.pixels_per_metre * (at + half_width)
        return [(left, self.floor_px - 60), (right, self.floor_px - 60), (right, self.floor_px + 40), (left, self.floor_px + 40)]
