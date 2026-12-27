"""The parts that look at pixels, on drawn pictures: clothing colour, plates, and the second opinion.

Drawn pictures show the code does what it says. They do not show it works on a real bar or a real
person, which only footage from the gym can.
"""

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import pytest

cv2 = pytest.importorskip("cv2")

from hyrox_vision.plates import Plates  # noqa: E402
from hyrox_vision.pose import box_of, look_of  # noqa: E402
from hyrox_vision.synth import SynthCamera, squat, stand  # noqa: E402
from hyrox_vision.tracker import Track, look_gap  # noqa: E402
from hyrox_vision.types import SetDraft  # noqa: E402
from hyrox_vision.verify import CANNOT, OTHER, Reviewer, claude, crop, hide_head  # noqa: E402
from hyrox_vision.zones import Zone  # noqa: E402

BGR = {25: (40, 40, 220), 20: (220, 90, 30), 15: (30, 210, 240), 10: (60, 170, 40)}  # red, blue, yellow, green
THICK = {25: 0.14, 20: 0.12, 15: 0.095, 10: 0.075}


def bar(left: list[float], right: list[float], height: int = 200) -> tuple[np.ndarray, Zone]:
    """A grey wall with a bar resting across it and these plates on each end, inner first."""
    picture = np.full((400, 900, 3), 150, dtype=np.uint8)
    picture[195:205, 100:800] = (90, 90, 90)
    boxes = []
    for plates, start, step in ((left, 300, -1), (right, 600, 1)):
        x = start
        for kg in plates:
            width = round(THICK[kg] * height)
            lo, hi = sorted((x, x + step * width))
            picture[100:300, lo:hi] = BGR[kg]
            x += step * (width + 2)  # a sliver of shadow between plates
        boxes.append((min(start, x) - 8.0, 100.0, max(start, x) + 8.0, 300.0))
    return picture, Zone("rack-1", "rack", sleeves={"side": boxes}, bar_kg=20.0)


@pytest.mark.parametrize("plates, total", [([25], 70), ([20, 10], 80), ([25, 25, 15], 150), ([10], 40)])
def test_reads_colour_coded_plates_when_both_ends_agree(plates, total):
    picture, zone = bar(plates, plates)
    kg, sure = Plates().read(picture, zone, "side")
    assert kg == total and sure >= 0.8


def test_is_not_sure_when_the_two_ends_differ():
    picture, zone = bar([25, 10], [25])
    kg, sure = Plates().read(picture, zone, "side")
    assert sure < 0.5  # the app will not fill this in


def test_says_nothing_about_a_bar_it_cannot_read():
    picture, zone = bar([], [])
    assert Plates().read(picture, zone, "side") is None  # empty, or iron plates: it cannot tell which
    assert Plates().read(picture, zone, "another-camera") is None
    assert Plates().read(picture, Zone("rig", "rig"), "side") is None


def person(camera: SynthCamera, shirt: tuple[int, int, int], d: float = 0.0):
    """A picture with a figure whose torso is one colour, and that figure as the tracker holds it."""
    found = camera.person(squat(d), at=3.0)
    picture = np.full((1080, 1920, 3), 140, dtype=np.uint8)
    corners = np.array([found.pose.at(n) for n in ("left_shoulder", "right_shoulder", "right_hip", "left_hip")])
    (left, top), (right, bottom) = np.floor(corners.min(axis=0)).astype(int) - 12, np.ceil(corners.max(axis=0)).astype(int) + 12
    picture[top:bottom, left:right] = shirt
    # A face: a fine black and white pattern, so it is easy to see whether any detail survives.
    nose = found.pose.at("nose").astype(int)
    ys, xs = np.mgrid[nose[1] - 14 : nose[1] + 14, nose[0] - 14 : nose[0] + 14]
    picture[ys, xs] = np.where(((ys // 2 + xs // 2) % 2 == 0)[..., None], 255, 0)
    return picture, Track(1, found.box, found.pose, found.score, 0.0, 0.0)


def test_clothing_colour_tells_a_red_top_from_a_blue_one():
    camera = SynthCamera(noise_px=0)
    red, a = person(camera, (30, 30, 200))
    blue, b = person(camera, (200, 60, 30))
    again, c = person(camera, (30, 30, 200), d=0.6)
    assert look_gap(look_of(red, a.pose), look_of(again, c.pose)) < 0.2
    assert look_gap(look_of(red, a.pose), look_of(blue, b.pose)) > 0.8
    assert box_of(a.pose.xy, a.pose.conf) is not None
    assert box_of(a.pose.xy, np.zeros(17)) is None


def test_the_head_is_hidden_before_anything_is_kept():
    camera = SynthCamera(noise_px=0)
    picture, track = person(camera, (30, 30, 200))
    nose = track.pose.at("nose").astype(int)
    def detail(image: np.ndarray) -> int:
        """How many pixels round the nose are still pure black or pure white."""
        patch = image[nose[1] - 14 : nose[1] + 14, nose[0] - 14 : nose[0] + 14, 0]
        return int(((patch == 0) | (patch == 255)).sum())

    assert detail(picture) == 28 * 28
    assert detail(hide_head(picture, track)) == 0  # blended into a few grey blocks
    assert detail(picture) == 28 * 28  # the original was not drawn on
    # Even if the model lost the face, the top of the box is covered.
    blind = Track(1, track.box, type(track.pose)(track.pose.xy, np.where(np.arange(17) < 5, 0.0, track.pose.conf)), 0.9, 0.0, 0.0)
    assert detail(hide_head(picture, blind)) == 0
    assert crop(picture, track).shape == (224, 224, 3)


def reviewed(answer, exercise="squat", sure=0.5, options=("Back Squat", "Push Press")):
    """A set the box was half sure of, after a second opinion that gives this answer."""
    asked = []

    def ask(jpeg: bytes, choices: list[str]):
        asked.append((jpeg, choices))
        if isinstance(answer, Exception):
            raise answer
        return answer

    reviewer = Reviewer(ask)
    camera = SynthCamera(noise_px=0)
    for i in range(20):
        picture, track = person(camera, (30, 30, 200), d=(i % 4) / 4)
        reviewer.watch("visit", 100 + i * 0.5, picture, track)
    reviewer.watch("someone-else", 100.0, *person(camera, (200, 60, 30)))
    draft = SetDraft("visit", exercise, 100.0, 110.0, reps=5, confidence={"exercise": sure, "reps": 0.9, "load": None})
    return reviewer, reviewer.review(draft, list(options)), asked


def test_a_second_opinion_only_moves_how_sure_the_box_is():
    _, agreed, asked = reviewed("squat")
    assert agreed.confidence == {"exercise": 0.8, "reps": 0.9, "load": None}
    assert (agreed.exercise, agreed.reps) == ("squat", 5)
    jpeg, choices = asked[0]
    assert choices == ["overhead press", "squat", OTHER, CANNOT]  # today's movements, and two ways to decline
    sheet = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
    assert sheet.shape == (448, 896, 3)  # eight small stills, nothing else

    _, disagreed, _ = reviewed("overhead press")
    assert disagreed.confidence["exercise"] == 0.4 and disagreed.exercise == "squat"
    for nothing in (CANNOT, None, RuntimeError("no network")):
        assert reviewed(nothing)[1].confidence["exercise"] == 0.5


def test_stills_are_dropped_when_the_visit_ends_and_too_few_are_not_sent():
    reviewer, _, asked = reviewed("squat")
    reviewer.forget("visit")
    draft = SetDraft("visit", "squat", 100.0, 110.0, reps=5, confidence={"exercise": 0.5})
    assert reviewer.review(draft, []).confidence["exercise"] == 0.5 and len(asked) == 1
    # One still of someone else's visit is not enough to ask about, and is never mixed in.
    other = SetDraft("someone-else", "squat", 99.0, 101.0, reps=5, confidence={"exercise": 0.5})
    reviewer.review(other, [])
    assert len(asked) == 1


def test_the_request_to_claude_is_a_closed_question_about_one_picture(monkeypatch):
    pytest.importorskip("anthropic")
    seen = {}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            seen["path"], seen["beta"] = self.path, self.headers.get("anthropic-beta")
            seen["body"] = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            reply = {
                "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "stop_sequence": None,
                "stop_reason": seen.get("stop", "end_turn"), "usage": {"input_tokens": 1, "output_tokens": 1},
                "content": [{"type": "text", "text": seen.get("text", '{"movement": "squat"}')}],
            }
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(reply).encode())

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for name in ("NO_PROXY", "no_proxy"):
        monkeypatch.setenv(name, "127.0.0.1")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "not-a-real-key")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    try:
        ask = claude()
        assert ask(b"\xff\xd8jpeg", ["squat", OTHER, CANNOT]) == "squat"
        body = seen["body"]
        assert body["model"] == "claude-opus-5-6" and body["fallbacks"] == "default" and "server-side-fallback" in seen["beta"]
        assert body["output_config"]["format"]["schema"]["properties"]["movement"]["enum"] == ["squat", OTHER, CANNOT]
        kinds = [block["type"] for block in body["messages"][0]["content"]]
        assert kinds == ["image", "text"] and len(body["messages"]) == 1 and "system" not in body
        assert "do not try to identify" in body["messages"][0]["content"][1]["text"]
        # An answer outside the list, or a refusal, is no answer.
        seen["text"] = '{"movement": "a person named Alex"}'
        assert ask(b"\xff\xd8jpeg", ["squat", OTHER, CANNOT]) is None
        seen["text"], seen["stop"] = '{"movement": "squat"}', "refusal"
        assert ask(b"\xff\xd8jpeg", ["squat", OTHER, CANNOT]) is None
    finally:
        server.shutdown()


def test_stand_is_importable_for_other_tests():
    assert stand() is not None
