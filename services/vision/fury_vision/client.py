"""Talking to the website: asking what the box may know, and sending what it saw.

Events wait in a small file on the box until the website has taken them, so a dropped connection
loses nothing, and each carries its own number so sending one twice stores it once. What waits in
that file is what is sent: visit numbers, exercise names, counts and times. No pictures, no names.
"""

from __future__ import annotations

import json
import sqlite3
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Callable
from datetime import datetime

BATCH = 200  # the most the website takes at once


class Revoked(Exception):
    """The website no longer accepts this box's key. The box must stop."""


class Client:
    def __init__(self, url: str, key: str, queue: str = ":memory:", timeout: float = 10.0, clock: Callable[[], float] = time.time):
        self.url, self._key, self.timeout, self._clock = url.rstrip("/"), key, timeout, clock
        self.offset = 0.0  # the server's clock minus this box's
        self._db = sqlite3.connect(queue)
        self._db.execute("create table if not exists events (n integer primary key autoincrement, body text not null)")
        self._db.commit()

    # MARK: the wire

    def _ask(self, method: str, path: str, body: bytes | None = None) -> tuple[int, bytes]:
        request = urllib.request.Request(f"{self.url}{path}", data=body, method=method, headers={"Authorization": f"Bearer {self._key}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()

    def now(self) -> float:
        """The time on the server's clock, which is the one every event is stamped with."""
        return self._clock() + self.offset

    def roster(self) -> dict:
        """What the box may know: whether cameras are on, the places, today's exercises, and the
        visits under way. Raises Revoked if the key is no longer accepted, OSError if unreachable."""
        asked = self._clock()
        status, body = self._ask("GET", "/api/vision/roster")
        if status == 401:
            raise Revoked()
        if status != 200:
            raise OSError(f"the website answered {status}")
        roster = json.loads(body)
        answered = self._clock()
        server = datetime.fromisoformat(roster["server_time"].replace("Z", "+00:00")).timestamp()
        self.offset = server - (asked + answered) / 2
        return roster

    def face(self, session: str) -> bytes | None:
        """The photo given by the member of one visit under way, to look for them with. Held in memory only."""
        status, body = self._ask("GET", f"/api/vision/face?session={session}")
        if status == 401:
            raise Revoked()
        return body if status == 200 else None

    # MARK: the queue

    def add(self, event: dict) -> None:
        self._db.execute("insert into events (body) values (?)", (json.dumps({"id": uuid.uuid4().hex, **event}),))
        self._db.commit()

    def waiting(self) -> int:
        return int(self._db.execute("select count(*) from events").fetchone()[0])

    def flush(self) -> tuple[int, int]:
        """Sends what is waiting, oldest first. Returns how many the website kept and how many it
        set aside (a visit that had ended, a member who withdrew). Either way they are done with.
        Raises OSError if the website cannot be reached; what was not sent goes on waiting."""
        accepted = ignored = 0
        while True:
            rows = self._db.execute("select n, body from events order by n limit ?", (BATCH,)).fetchall()
            if not rows:
                return accepted, ignored
            status, body = self._ask("POST", "/api/vision/events", json.dumps({"events": [json.loads(row[1]) for row in rows]}).encode())
            if status == 401:
                raise Revoked()
            if status == 400:
                ignored += len(rows)  # refused as unreadable: sending it again would be refused again
            elif status == 200:
                counts = json.loads(body)
                accepted, ignored = accepted + counts.get("accepted", 0), ignored + counts.get("ignored", 0)
            else:
                raise OSError(f"the website answered {status}")
            self._db.execute("delete from events where n <= ?", (rows[-1][0],))
            self._db.commit()
