"""The few shapes every part of the box passes around."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

# The 17 body points the pose model gives, in its order (the COCO layout). Body only: the models
# that also give hands and face were trained on pictures that may not be used commercially.
KEYPOINTS = (
    "nose", "left_eye", "right_eye", "left_ear", "right_ear",
    "left_shoulder", "right_shoulder", "left_elbow", "right_elbow", "left_wrist", "right_wrist",
    "left_hip", "right_hip", "left_knee", "right_knee", "left_ankle", "right_ankle",
)
K = {name: index for index, name in enumerate(KEYPOINTS)}

# Below this the model is guessing where a joint is: behind a rack, a plate or another person.
# Nothing is counted from a guessed joint.
MIN_JOINT = 0.4

Box = tuple[float, float, float, float]  # left, top, right, bottom, in picture pixels (y grows downwards)
Point = tuple[float, float]


@dataclass(frozen=True)
class Pose:
    """One person's joints in one picture: where each is, and how sure the model was (0 to 1)."""

    xy: np.ndarray  # (17, 2)
    conf: np.ndarray  # (17,)

    def seen(self, *names: str, at_least: float = MIN_JOINT) -> bool:
        return all(self.conf[K[name]] >= at_least for name in names)

    def at(self, name: str) -> np.ndarray:
        return self.xy[K[name]]

    def mid(self, part: str, at_least: float = MIN_JOINT) -> np.ndarray | None:
        """The middle of a left and right pair, or whichever side can be seen. None if neither."""
        sides = [self.xy[K[f"{side}_{part}"]] for side in ("left", "right") if self.conf[K[f"{side}_{part}"]] >= at_least]
        return np.mean(sides, axis=0) if sides else None

    def sureness(self, *parts: str) -> float:
        """How sure the model was of these pairs, taking the better side of each."""
        return float(np.mean([max(self.conf[K[f"left_{part}"]], self.conf[K[f"right_{part}"]]) for part in parts]))


@dataclass(frozen=True)
class Person:
    """Somebody the model found in one picture. Not yet anybody in particular."""

    box: Box
    score: float
    pose: Pose
    # A rough description of clothing colour, used only to tell two people apart after they cross.
    # It lives in memory for as long as the person is being followed and is never stored or sent.
    look: np.ndarray | None = None


@dataclass
class SetDraft:
    """What the box believes one set was. A draft: the member confirms or corrects it in the app."""

    session: str
    exercise: str  # a short key, e.g. "back_squat"
    started_at: float  # seconds since 1970, on the server's clock
    ended_at: float
    exercise_id: str | None = None
    zone: str | None = None
    reps: int | None = None
    load_kg: float | None = None
    distance_m: float | None = None
    # How sure the box is of each part, 0 to 1. None means it made no attempt.
    confidence: dict[str, float | None] = field(default_factory=dict)
