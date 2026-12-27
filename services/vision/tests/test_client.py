"""The box's side of the wire, against a pretend website."""

import json
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from hyrox_vision.client import Client, Revoked

KEY = "hvb_" + "a" * 64


class Site:
    """A stand-in for the website that answers as it is told to and remembers what it was sent."""

    def __init__(self):
        self.status, self.posted, self.keys = 200, [], []
        self.answer = {"accepted": 0, "ignored": 0}
        site = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def _reply(self, body: dict):
                site.keys.append(self.headers.get("Authorization"))
                self.send_response(site.status)
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())

            def do_GET(self):
                self._reply({"enabled": True, "server_time": "2027-01-04T10:00:00.000Z", "zones": [], "exercises": [], "sessions": []})

            def do_POST(self):
                events = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["events"]
                if site.status == 200:
                    site.posted.extend(events)
                self._reply(site.answer if site.answer["accepted"] or site.answer["ignored"] else {"accepted": len(events), "ignored": 0})

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"


@pytest.fixture
def site(monkeypatch):
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    site = Site()
    yield site
    site.server.shutdown()


def test_the_box_keeps_the_websites_time_not_its_own(site):
    client = Client(site.url, KEY, clock=lambda: 1_000.0)  # a box whose clock is decades out
    client.roster()
    assert client.now() == pytest.approx(datetime(2027, 1, 4, 10, tzinfo=timezone.utc).timestamp(), abs=1)
    assert site.keys == [f"Bearer {KEY}"]


def test_events_get_an_id_once_so_sending_twice_is_harmless(site, tmp_path):
    queue = str(tmp_path / "queue.sqlite3")
    client = Client(site.url, KEY, queue=queue)
    client.add({"type": "set", "session": "s1", "reps": 5})
    site.status = 503
    with pytest.raises(OSError):
        client.flush()
    assert client.waiting() == 1
    # The box restarts: what was waiting is still there, with the id it was first given.
    again = Client(site.url, KEY, queue=queue)
    site.status = 200
    assert again.flush() == (1, 0)
    assert again.waiting() == 0
    assert len(site.posted) == 1 and len(site.posted[0]["id"]) == 32


def test_a_removed_key_stops_the_box(site):
    client = Client(site.url, KEY)
    client.add({"type": "bound", "session": "s1"})
    site.status = 401
    with pytest.raises(Revoked):
        client.roster()
    with pytest.raises(Revoked):
        client.flush()
    with pytest.raises(Revoked):
        client.face("s1")


def test_what_the_website_cannot_read_is_dropped_not_sent_forever(site):
    client = Client(site.url, KEY)
    client.add({"type": "nonsense"})
    site.status = 400
    assert client.flush() == (0, 1)
    assert client.waiting() == 0


def test_no_face_photo_is_not_an_error(site):
    site.status = 404
    assert Client(site.url, KEY).face("s1") is None


def test_an_unreachable_website_keeps_everything_waiting():
    client = Client("http://127.0.0.1:9", KEY, timeout=0.5)
    client.add({"type": "set", "session": "s1"})
    with pytest.raises(OSError):
        client.flush()
    with pytest.raises(OSError):
        client.roster()
    assert client.waiting() == 1
