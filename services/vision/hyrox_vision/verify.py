"""A second opinion on a set the box is unsure of. Off unless the config turns it on.

The box measures; this only checks. When the box is unsure which movement a set was, it shows a
language model a strip of small still pictures from that set and asks it to pick from a short
closed list that includes "cannot determine". The answer can only raise or lower how sure the box
says it is. It never changes the movement, the reps, the times or the weight, and it is never
asked who anyone is.

What leaves the building when this is on: a few small stills of one consenting member, cropped
to them, with the head pixelated, sent to the AI provider. That is more than "no video leaves the
gym", so the wording members agree to has to say it before this is switched on (the config
refuses otherwise). Language models were not found able to count reps or read plates reliably,
so they are not asked to.
"""

from __future__ import annotations

import base64
import json
import sys
from collections.abc import Callable
from typing import Any

import numpy as np

from .activity import PLAIN, family_of
from .tracker import Track
from .types import K, SetDraft

CANNOT = "cannot determine"
OTHER = "something else"
Ask = Callable[[bytes, list[str]], str | None]

PROMPT = (
    "These are {count} still pictures, in order, of one person doing one set of an exercise in a gym. "
    "Their head is pixelated on purpose: do not try to identify them. "
    "Which of these movements is it? Choose exactly one of: {options}. "
    f'Choose "{OTHER}" if it is clearly a different movement, and "{CANNOT}" if the pictures do not show enough to tell. '
    "Do not guess."
)


def hide_head(picture: np.ndarray, track: Track) -> np.ndarray:
    """A copy of the picture with this person's head reduced to a few blocks."""
    import cv2

    out = picture.copy()
    pose, (left, top, right, bottom) = track.pose, track.box
    head = [pose.xy[K[name]] for name in ("nose", "left_eye", "right_eye", "left_ear", "right_ear") if pose.conf[K[name]] >= 0.3]
    half = max((bottom - top) * 0.11, 8.0)
    if head and pose.seen("left_shoulder", "right_shoulder", at_least=0.3):
        cx, cy = np.mean(head, axis=0)
        half = max(half, float(np.linalg.norm(pose.at("left_shoulder") - pose.at("right_shoulder"))) * 0.6)
    else:
        # The model could not find the face. Cover where a head would be: the top of their box.
        cx, cy, half = (left + right) / 2, top + (bottom - top) * 0.1, max(half, (right - left) * 0.35)
    height, width = out.shape[:2]
    x0, x1 = int(max(cx - half, 0)), int(min(cx + half, width))
    y0, y1 = int(max(cy - half, 0)), int(min(cy + half, height))
    if x1 > x0 and y1 > y0:
        small = cv2.resize(out[y0:y1, x0:x1], (5, 5), interpolation=cv2.INTER_AREA)
        out[y0:y1, x0:x1] = cv2.resize(small, (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST)
    return out


def crop(picture: np.ndarray, track: Track, side: int = 224) -> np.ndarray | None:
    """Just this person, head hidden, shrunk to a small square with grey round it."""
    import cv2

    left, top, right, bottom = track.box
    pad = (bottom - top) * 0.12
    height, width = picture.shape[:2]
    x0, x1 = int(max(left - pad, 0)), int(min(right + pad, width))
    y0, y1 = int(max(top - pad, 0)), int(min(bottom + pad, height))
    if x1 - x0 < 16 or y1 - y0 < 16:
        return None
    person = hide_head(picture, track)[y0:y1, x0:x1]
    scale = side / max(person.shape[:2])
    person = cv2.resize(person, (max(int(person.shape[1] * scale), 1), max(int(person.shape[0] * scale), 1)), interpolation=cv2.INTER_AREA)
    square = np.full((side, side, 3), 128, dtype=np.uint8)
    y, x = (side - person.shape[0]) // 2, (side - person.shape[1]) // 2
    square[y : y + person.shape[0], x : x + person.shape[1]] = person
    return square


def sheet(stills: list[np.ndarray]) -> bytes:
    """The stills side by side in order, numbered, as one JPEG."""
    import cv2

    numbered = []
    for index, still in enumerate(stills, start=1):
        still = still.copy()
        cv2.putText(still, str(index), (8, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2, cv2.LINE_AA)
        numbered.append(still)
    per_row = 4
    rows = [np.hstack(numbered[i : i + per_row] + [np.full_like(numbered[0], 128)] * (per_row - len(numbered[i : i + per_row]))) for i in range(0, len(numbered), per_row)]
    ok, jpeg = cv2.imencode(".jpg", np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
    if not ok:
        raise ValueError("could not make the picture")
    return jpeg.tobytes()


class Reviewer:
    def __init__(self, ask: Ask, every_s: float = 0.5, keep_s: float = 120.0, stills: int = 8):
        self.ask, self.every_s, self.keep_s, self.stills = ask, every_s, keep_s, stills
        self._kept: dict[str, list[tuple[float, np.ndarray]]] = {}  # in memory only, the last two minutes
        self._complained = False

    def watch(self, session: str, t: float, picture: Any, track: Track) -> None:
        kept = self._kept.setdefault(session, [])
        if kept and t - kept[-1][0] < self.every_s:
            return
        still = crop(picture, track)
        if still is not None:
            kept.append((t, still))
        while kept and kept[0][0] < t - self.keep_s:
            kept.pop(0)

    def forget(self, session: str) -> None:
        self._kept.pop(session, None)

    def review(self, draft: SetDraft, options: list[str]) -> SetDraft:
        family = family_of(draft.exercise)
        sure = draft.confidence.get("exercise")
        during = [still for t, still in self._kept.get(draft.session, []) if draft.started_at - 0.5 <= t <= draft.ended_at + 0.5]
        if family is None or sure is None or len(during) < 3:
            return draft
        chosen = [during[round(i)] for i in np.linspace(0, len(during) - 1, min(self.stills, len(during)))]
        # Offer today's movements if the gym published a workout, otherwise everything the box can tell apart.
        families = {family} | ({family_of(name) for name in options} - {None} or set(PLAIN))
        names = sorted(PLAIN[f].replace("_", " ") for f in families if f in PLAIN)
        try:
            answer = self.ask(sheet(chosen), [*names, OTHER, CANNOT])
        except Exception as problem:  # noqa: BLE001 - a second opinion that fails is no opinion; the set still goes out
            if not self._complained:
                print(f"The second opinion is not working, so sets go out without one: {problem}", file=sys.stderr)
                self._complained = True
            answer = None
        if answer is None or answer == CANNOT:
            return draft
        if answer == PLAIN[family].replace("_", " "):
            draft.confidence["exercise"] = round(max(sure, 0.8), 2)
        else:
            draft.confidence["exercise"] = round(min(sure, 0.4), 2)
        return draft


def claude(model: str = "claude-opus-5-6") -> Ask:
    """Asks Claude through Anthropic's SDK. Needs the `verify` extra installed and credentials on the box."""
    import anthropic

    client = anthropic.Anthropic()

    def ask(jpeg: bytes, options: list[str]) -> str | None:
        try:
            response = client.beta.messages.create(
                model=model,
                max_tokens=4000,
                # If a safety check declines the request, let the API retry it on another model.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                output_config={
                    "effort": "low",
                    "format": {
                        "type": "json_schema",
                        "schema": {
                            "type": "object",
                            "properties": {"movement": {"type": "string", "enum": options}},
                            "required": ["movement"],
                            "additionalProperties": False,
                        },
                    },
                },
                messages=[{
                    "role": "user",
                    "content": [
                        {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.standard_b64encode(jpeg).decode()}},
                        {"type": "text", "text": PROMPT.format(count="several", options=", ".join(f'"{o}"' for o in options))},
                    ],
                }],
            )
        except anthropic.RateLimitError:
            return None  # busy: this set goes without a second opinion
        except anthropic.APIStatusError as problem:
            if problem.status_code >= 500:
                return None
            raise  # a wrong key or a refused request is a setup problem: say so, once (see Reviewer)
        except anthropic.APIConnectionError:
            return None
        if response.stop_reason != "end_turn":  # refused, cut off, or the answer did not fit the list
            return None
        try:
            text = next(block.text for block in reversed(response.content) if block.type == "text")
            movement = json.loads(text).get("movement")
        except (StopIteration, ValueError, AttributeError):
            return None
        return movement if movement in options else None

    return ask
