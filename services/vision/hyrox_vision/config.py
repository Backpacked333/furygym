"""The box's settings: which cameras it watches and where each place is in each camera's picture.

Read from a YAML file kept on the box (see config.example.yaml). The box's key is never in that
file: it comes from the HYROX_BOX_KEY variable, so a copied or photographed config gives nothing away.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .geometry import FloorMap
from .reps import MOVEMENTS
from .zones import Zone

KINDS = ("checkin", "rack", "rig", "lane", "erg", "station", "open")


class ConfigError(Exception):
    """Something in the config a person has to fix. The message says what and where."""


@dataclass(frozen=True)
class CameraConfig:
    name: str
    url: str  # rtsp://... or a video file, for trying things out
    floor: FloorMap | None = None  # four marks on the floor, so two cameras can agree where someone is
    # Outlines of mirrors as this camera sees them. A person whose feet are inside one is a reflection.
    mirrors: tuple[tuple[tuple[float, float], ...], ...] = ()


@dataclass(frozen=True)
class FaceConfig:
    detector: str  # path to OpenCV's YuNet face finder
    recogniser: str  # path to OpenCV's SFace


@dataclass(frozen=True)
class VerifyConfig:
    model: str = "claude-opus-5-6"


@dataclass(frozen=True)
class Config:
    site: str
    key: str
    cameras: dict[str, CameraConfig]
    zones: list[Zone]
    fps: float = 12.0
    mode: str = "balanced"
    device: str = "cpu"
    queue: str = "queue.sqlite3"
    face_spots: set[str] = field(default_factory=set)
    face: FaceConfig | None = None
    plates: bool = False
    verify: VerifyConfig | None = None


def _fill(text: str, where: str, env: Any) -> str:
    """Replaces ${NAME} with that variable, so a camera's password need not be written in the file."""

    def one(match: re.Match[str]) -> str:
        value = env.get(match.group(1))
        if value is None:
            raise ConfigError(f"{where}: the variable {match.group(1)} is not set")
        return value

    return re.sub(r"\$\{([A-Z0-9_]+)\}", one, text)


def _points(raw: Any, where: str, at_least: int) -> list[tuple[float, float]]:
    try:
        points = [(float(x), float(y)) for x, y in raw]
    except (TypeError, ValueError):
        raise ConfigError(f"{where}: expected a list of [x, y] points") from None
    if len(points) < at_least:
        raise ConfigError(f"{where}: needs at least {at_least} points, has {len(points)}")
    return points


def _boxes(raw: Any, where: str) -> list[tuple[float, float, float, float]]:
    try:
        boxes = [(float(left), float(top), float(right), float(bottom)) for left, top, right, bottom in raw]
    except (TypeError, ValueError):
        raise ConfigError(f"{where}: expected boxes as [left, top, right, bottom]") from None
    if len(boxes) != 2 or any(b[2] <= b[0] or b[3] <= b[1] for b in boxes):
        raise ConfigError(f"{where}: needs two boxes, one for each end of the bar, each with right > left and bottom > top")
    return boxes


def read(raw: dict[str, Any], env: dict[str, str] | None = None) -> Config:
    """Turns the file's contents into settings, or says exactly what is wrong with them."""
    env = os.environ if env is None else env  # type: ignore[assignment]
    if not isinstance(raw, dict):
        raise ConfigError("the config is empty or is not a list of settings")
    if "key" in raw:
        raise ConfigError("key: do not write the box's key in the config. Set HYROX_BOX_KEY instead and delete this line")
    site = str(raw.get("site") or env.get("HYROX_SITE_URL") or "").rstrip("/")
    if not re.match(r"^https?://", site):
        raise ConfigError("site: the website's address is missing (for example https://app.yourgym.com)")
    key = env.get("HYROX_BOX_KEY", "")
    if not re.fullmatch(r"hvb_[0-9a-f]{64}", key):
        raise ConfigError("HYROX_BOX_KEY is not set, or is not a key from the Cameras page (they start with hvb_)")

    cameras: dict[str, CameraConfig] = {}
    for name, cam in (raw.get("cameras") or {}).items():
        where = f"cameras.{name}"
        if not isinstance(cam, dict) or not cam.get("url"):
            raise ConfigError(f"{where}: needs a url")
        floor = None
        if cam.get("floor"):
            picture = _points(cam["floor"].get("picture"), f"{where}.floor.picture", 4)
            metres = _points(cam["floor"].get("metres"), f"{where}.floor.metres", 4)
            if len(picture) != len(metres):
                raise ConfigError(f"{where}.floor: picture and metres must list the same marks in the same order")
            floor = FloorMap(picture, metres)
        mirrors = cam.get("mirrors") or []
        if not isinstance(mirrors, list):
            raise ConfigError(f"{where}.mirrors: expected a list of outlines, each a list of [x, y] points")
        glass = tuple(tuple(_points(outline, f"{where}.mirrors[{i}]", 3)) for i, outline in enumerate(mirrors))
        cameras[str(name)] = CameraConfig(str(name), _fill(str(cam["url"]), where, env), floor, glass)
    if not cameras:
        raise ConfigError("cameras: list at least one")

    zones: list[Zone] = []
    face_spots: set[str] = set()
    for slug, zone in (raw.get("zones") or {}).items():
        where = f"zones.{slug}"
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", str(slug)):
            raise ConfigError(f"{where}: use the short name shown on the Cameras page (small letters, digits and dashes)")
        zone = zone or {}
        kind = zone.get("kind", "open")
        if kind not in KINDS:
            raise ConfigError(f"{where}.kind: {kind!r} is not one of {', '.join(KINDS)}")
        outlines = {}
        for camera, outline in (zone.get("outlines") or {}).items():
            if camera not in cameras:
                raise ConfigError(f"{where}.outlines: there is no camera called {camera!r}")
            outlines[camera] = _points(outline, f"{where}.outlines.{camera}", 3)
        if not outlines:
            raise ConfigError(f"{where}: draw its outline on at least one camera, or the box can never see anyone there")
        sleeves = {}
        for camera, boxes in (zone.get("sleeves") or {}).items():
            if camera not in cameras:
                raise ConfigError(f"{where}.sleeves: there is no camera called {camera!r}")
            sleeves[camera] = _boxes(boxes, f"{where}.sleeves.{camera}")
        if zone.get("count") is not None and zone["count"] not in MOVEMENTS:
            raise ConfigError(f"{where}.count: {zone['count']!r} is not something the box counts. One of: {', '.join(MOVEMENTS)}")
        if sleeves and not zone.get("bar_kg"):
            raise ConfigError(f"{where}: sleeves are marked, so say what the empty bar weighs (bar_kg)")
        zones.append(Zone(
            str(slug), kind, outlines,
            distance_m=float(zone["distance_m"]) if zone.get("distance_m") else None,
            count=zone.get("count"), sleeves=sleeves, bar_kg=float(zone["bar_kg"]) if zone.get("bar_kg") else None,
        ))
        if zone.get("face"):
            face_spots.add(str(slug))
    if not any(zone.kind == "checkin" for zone in zones):
        raise ConfigError("zones: mark the front desk (kind: checkin). It is where a scan tells the cameras who to follow")

    face = None
    if raw.get("face"):
        face = FaceConfig(str(raw["face"].get("detector", "")), str(raw["face"].get("recogniser", "")))
        for label, path in (("detector", face.detector), ("recogniser", face.recogniser)):
            if not Path(path).is_file():
                raise ConfigError(f"face.{label}: no file at {path!r}. See the README for where to get it")
        if not face_spots:
            raise ConfigError("face: is set up, but no place has face: true. Pick one where people stand close to a camera")
    elif face_spots:
        raise ConfigError("a place has face: true, but the face models are not set up (face.detector and face.recogniser)")

    verify = None
    if raw.get("verify"):
        settings = raw["verify"]
        if settings.get("wording_says_stills_are_sent") is not True:
            raise ConfigError(
                "verify: this sends face-blurred still pictures of members to an AI provider. Turn it on only once the wording "
                "members agree to says so, then set verify.wording_says_stills_are_sent: true"
            )
        verify = VerifyConfig(str(settings.get("model", "claude-opus-5-6")))

    fps = float(raw.get("fps", 12))
    if not 5 <= fps <= 30:
        raise ConfigError("fps: between 5 and 30. Under 5 fast reps are missed")
    mode = raw.get("mode", "balanced")
    if mode not in ("lightweight", "balanced", "performance"):
        raise ConfigError("mode: lightweight, balanced or performance")
    return Config(
        site, key, cameras, zones, fps, mode, str(raw.get("device", "cpu")), str(raw.get("queue", "queue.sqlite3")),
        face_spots, face, bool(raw.get("plates")), verify,
    )


def load(path: str) -> Config:
    import yaml  # only the real box needs it; the tests and the simulator do not

    try:
        with open(path) as file:
            raw = yaml.safe_load(file)
    except FileNotFoundError:
        raise ConfigError(f"no config at {path}. Copy config.example.yaml and fill it in") from None
    except yaml.YAMLError as problem:
        raise ConfigError(f"{path} is not valid YAML: {problem}") from None
    return read(raw)
