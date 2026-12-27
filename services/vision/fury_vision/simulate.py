"""A pretend visit, played through the real box against the real website.

A stick figure stands where a member's code was just scanned, walks to a rack and trains. Its joints
go through exactly the code a camera's would (following, linking, counting, timing) and what comes
out is sent to the website with the box's key. Use it to see the whole path work before any camera
is bought, and in the end-to-end tests.

It needs a visit waiting to be linked: scan a member's code at the front desk first (the member
must have agreed to camera tracking in the app), then run this within a minute.
"""

from __future__ import annotations

import json
import sys
import time

from .activity import family_of
from .client import Client
from .identity import Visit
from .pipeline import Pipeline, read_time
from .synth import Performer, Reps, Stand, SynthCamera, Walk
from .zones import Zone

FPS = 12
# The stick figure's version of each family of movement.
ACT = {"squat": "squat", "hinge": "deadlift", "press": "press", "pushup": "push_up", "thruster": "thruster", "lunge": "lunge", "burpee": "burpee", "swing": "swing", "situp": "sit_up"}


def script(roster: dict) -> tuple[list, list[str]]:
    """What the figure does: two movements from today's workout if the cameras know them, else squats and presses."""
    today = [family_of(x["name"]) for x in roster.get("exercises", []) if x.get("today")]
    known = list(dict.fromkeys(ACT[f] for f in today if f in ACT))
    first, second = (known + ["squat", "press"])[:2] if known else ("squat", "press")
    if second == first:
        second = "press" if first != "press" else "squat"
    steps = [Stand(3), Walk(5, 4.0), Stand(3), Reps(first, 5, 3.0), Stand(20), Reps(first, 5, 3.0), Stand(18), Reps(second, 3, 2.5), Stand(17)]
    return steps, [first, first, second]


def run(url: str, key: str, session: str | None = None, realtime: bool = False, out=sys.stdout) -> int:
    client = Client(url, key)
    roster = client.roster()
    if not roster.get("enabled"):
        print("Camera tracking is switched off for this gym (Cameras page of the console).", file=sys.stderr)
        return 2
    visits = [Visit.read(raw, read_time) for raw in roster.get("sessions", [])]
    waiting = [v for v in visits if v.link_requested_at and not v.following and (session is None or v.id == session)]
    waiting = [v for v in waiting if client.now() - v.link_requested_at <= 60]
    if not waiting:
        print("No visit is waiting to be linked. Scan a member's code at the front desk (they must have agreed to camera tracking), then run this within a minute.", file=sys.stderr)
        return 2
    visit = max(waiting, key=lambda v: v.link_requested_at or 0)

    camera = SynthCamera()
    kinds = {zone["slug"]: zone.get("kind") for zone in roster.get("zones", [])}
    # Where the figure stands to be linked: the place the member tapped, or else the front desk.
    spot = visit.link_zone or next((slug for slug, kind in kinds.items() if kind == "checkin"), "front-desk")
    rack = next((slug for slug, kind in kinds.items() if kind == "rack" and slug != spot), None)
    zones = [Zone(spot, kinds.get(spot) or "checkin", {"sim": camera.spot(1.0)})]
    if rack:
        zones.append(Zone(rack, "rack", {"sim": camera.spot(4.0, 0.9)}))
    events: list[dict] = []

    def emit(event: dict) -> None:
        events.append(event)
        client.add(event)

    pipeline = Pipeline(zones, emit)
    steps, _ = script(roster)
    figure = Performer(steps)
    # Played as fast as it will go, the pretend clock starts at the scan and runs ahead of the real
    # one; the website allows a set to end up to two minutes "from now", which this script fits in.
    start = client.now() if realtime else visit.link_requested_at
    pipeline.roster({**roster, "sessions": [raw for raw in roster["sessions"] if raw["id"] == visit.id]}, start)
    began = time.monotonic()
    for picture in range(int(figure.length() * FPS)):
        t = picture / FPS
        if realtime:
            time.sleep(max(0.0, began + t - time.monotonic()))
            if picture % (2 * FPS) == 0:
                client.flush()
        pipeline.step("sim", start + t, camera.people([figure], t))
    # The website sets aside news of a visit dated more than a minute ahead, so when played fast
    # the closing "no longer followed" is dated no later than that.
    pipeline.close(min(start + figure.length(), client.now() + 50))
    accepted, ignored = client.flush()
    json.dump({
        "session": visit.id, "accepted": accepted, "ignored": ignored,
        "events": [event["type"] for event in events],
        "sets": [{k: event[k] for k in ("exercise", "exercise_id", "zone", "reps", "started_at", "ended_at", "confidence")} for event in events if event["type"] == "set"],
    }, out, indent=2)
    out.write("\n")
    return 0 if accepted and not ignored else 1
