"""The box's two ways of running: watching the gym's cameras, and looking at one video file."""

from __future__ import annotations

import json
import signal
import sys
import time

from .activity import Follower
from .client import Client, Revoked
from .config import Config, ConfigError, load
from .pipeline import Pipeline
from .tracker import Tracker
from .zones import not_reflections

ROSTER_EVERY_S = 2.0
# If the website cannot be reached for this long, the box stops following everyone. It has no other
# way to learn that a member has taken their agreement back, so it must not carry on without it.
STOP_WITHOUT_SERVER_S = 60.0


def build(config: Config, client: Client) -> Pipeline:
    faces = plates = verifier = None
    if config.face:
        from .face import Faces

        faces = Faces(client.face, config.face.detector, config.face.recogniser)
    if config.plates:
        from .plates import Plates

        plates = Plates()
    if config.verify:
        from .verify import Reviewer, claude

        verifier = Reviewer(claude(config.verify.model))
    floors = {name: camera.floor for name, camera in config.cameras.items() if camera.floor is not None}
    return Pipeline(config.zones, client.add, floors, config.face_spots, faces, plates, verifier)


def watch(path: str) -> int:
    try:
        config = load(path)
    except ConfigError as problem:
        print(problem, file=sys.stderr)
        return 2
    from .capture import Feed
    from .pose import Poser

    client = Client(config.site, config.key, queue=config.queue)
    pipeline = build(config, client)
    poser = Poser(config.mode, config.device)
    feeds = {name: Feed(name, camera.url).start() for name, camera in config.cameras.items()}
    taken = dict.fromkeys(feeds, 0.0)
    stopping = False

    def stop(*_: object) -> None:
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)

    asked, heard = 0.0, time.monotonic()
    code = 0
    try:
        while not stopping:
            began = time.monotonic()
            if began - asked >= ROSTER_EVERY_S:
                asked = began
                try:
                    roster = client.roster()
                    heard = began
                    pipeline.roster(roster, client.now())
                    if pipeline.faces is not None:
                        pipeline.faces.keep({visit["id"] for visit in roster.get("sessions", [])})  # type: ignore[attr-defined]
                    client.flush()
                except OSError as problem:
                    if began - heard > STOP_WITHOUT_SERVER_S and pipeline.enabled:
                        print(f"The website has not answered for a minute ({problem}). Following nobody until it does.", file=sys.stderr)
                        pipeline.roster({"enabled": False}, client.now())
            for name, feed in feeds.items():
                latest = feed.take(newer_than=taken[name])
                if latest is None:
                    continue
                taken[name], picture = latest
                # People are only looked for while someone is being followed or waiting to be.
                if pipeline.enabled and pipeline.binder.visits:
                    people = not_reflections(poser(picture), config.cameras[name].mirrors)
                    pipeline.step(name, client.now(), people, picture)
            time.sleep(max(0.0, 1.0 / config.fps - (time.monotonic() - began)))
    except Revoked:
        print("This box's key has been removed on the Cameras page. Stopping.", file=sys.stderr)
        code = 3
    finally:
        for feed in feeds.values():
            feed.stop()
        if code == 0:
            pipeline.close(client.now())
            try:
                client.flush()
            except (OSError, Revoked):
                pass  # kept in the queue on disk and sent when the box next starts
    return code


def analyze(video: str, fps: float, mode: str) -> int:
    """Counts what the most visible person in a video file does. Prints it; sends nothing anywhere.

    For trying the counting on a clip you filmed yourself, before any camera is on a wall.
    """
    from .capture import clip
    from .pose import Poser

    poser = Poser(mode)
    tracker = Tracker()
    followers: dict[int, Follower] = {}
    weight: dict[int, float] = {}
    sets: dict[int, list] = {}
    last = 0.0
    for t, picture in clip(video, fps):
        last = t
        for track in tracker.update(t, poser(picture)):
            follower = followers.setdefault(track.id, Follower(f"person-{track.id}"))
            sets.setdefault(track.id, []).extend(follower.add(t, track.pose, None))
            left, top, right, bottom = track.box
            weight[track.id] = weight.get(track.id, 0.0) + (right - left) * (bottom - top)
        for gone in tracker.ended:
            if gone.id in followers:
                sets[gone.id].extend(followers.pop(gone.id).finish(gone.last_seen))
    for track_id, follower in followers.items():
        sets[track_id].extend(follower.finish(last))
    if not weight:
        print("Nobody was found in this video.", file=sys.stderr)
        return 1
    main = max(weight, key=lambda track_id: weight[track_id])
    for draft in sets[main]:
        print(json.dumps({
            "exercise": draft.exercise, "reps": draft.reps, "from_s": round(draft.started_at, 1), "to_s": round(draft.ended_at, 1),
            "confidence": {key: value for key, value in draft.confidence.items() if key in ("exercise", "reps")},
        }))
    print(f"{len(sets[main])} sets from the most visible of {len(weight)} people, over {last:.0f} s.", file=sys.stderr)
    return 0
