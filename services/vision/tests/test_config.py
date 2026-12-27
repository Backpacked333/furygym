"""The config says what is wrong with it in words a gym owner can act on."""

import copy

import pytest

from hyrox_vision.config import ConfigError, read

KEY = "hvb_" + "b" * 64
ENV = {"HYROX_BOX_KEY": KEY, "CAM_PASSWORD": "hunter2"}
SQUARE = [[0, 0], [100, 0], [100, 100], [0, 100]]
GOOD = {
    "site": "https://app.example.com/",
    "cameras": {
        "desk": {"url": "rtsp://viewer:${CAM_PASSWORD}@10.0.0.11/stream1"},
        "floor": {"url": "rtsp://10.0.0.12/stream1", "floor": {"picture": SQUARE, "metres": [[0, 0], [4, 0], [4, 4], [0, 4]]}, "mirrors": [SQUARE]},
    },
    "zones": {
        "front-desk": {"kind": "checkin", "outlines": {"desk": SQUARE}},
        "rack-1": {"kind": "rack", "outlines": {"floor": SQUARE}, "sleeves": {"floor": [[10, 10, 60, 90], [200, 10, 250, 90]]}, "bar_kg": 20},
        "sled-lane": {"kind": "lane", "outlines": {"floor": SQUARE}, "distance_m": 50},
    },
}


def problem(change) -> str:
    raw = copy.deepcopy(GOOD)
    change(raw)
    with pytest.raises(ConfigError) as caught:
        read(raw, ENV)
    return str(caught.value)


def test_a_good_config_reads():
    config = read(GOOD, ENV)
    assert config.site == "https://app.example.com" and config.key == KEY
    assert config.cameras["desk"].url == "rtsp://viewer:hunter2@10.0.0.11/stream1"  # the password came from the variable
    assert config.cameras["floor"].floor is not None and config.cameras["desk"].floor is None
    assert {zone.slug: zone.kind for zone in config.zones} == {"front-desk": "checkin", "rack-1": "rack", "sled-lane": "lane"}
    assert config.zones[1].bar_kg == 20 and config.zones[2].distance_m == 50
    assert config.face is None and config.verify is None and not config.plates
    assert len(config.cameras["floor"].mirrors) == 1 and config.cameras["desk"].mirrors == ()


def test_the_key_never_goes_in_the_file():
    assert "HYROX_BOX_KEY" in problem(lambda raw: raw.update(key=KEY))
    with pytest.raises(ConfigError, match="HYROX_BOX_KEY"):
        read(GOOD, {})


@pytest.mark.parametrize("change, says", [
    (lambda raw: raw.pop("site"), "site"),
    (lambda raw: raw.update(cameras={}), "cameras"),
    (lambda raw: raw["cameras"]["desk"].update(url="rtsp://x:${NOT_SET}@h/"), "NOT_SET"),
    (lambda raw: raw["zones"].pop("front-desk"), "front desk"),
    (lambda raw: raw["zones"]["rack-1"].update(kind="bench"), "kind"),
    (lambda raw: raw["zones"]["rack-1"].update(outlines={"lobby": SQUARE}), "lobby"),
    (lambda raw: raw["zones"]["rack-1"].update(outlines={}), "outline"),
    (lambda raw: raw["zones"]["rack-1"].update(outlines={"floor": [[0, 0], [1, 1]]}), "3 points"),
    (lambda raw: raw["zones"]["rack-1"].pop("bar_kg"), "bar_kg"),
    (lambda raw: raw["zones"]["rack-1"].update(sleeves={"floor": [[10, 10, 60, 90]]}), "two boxes"),
    (lambda raw: raw["zones"].update({"Rack 2": {"outlines": {"floor": SQUARE}}}), "short name"),
    (lambda raw: raw.update(fps=2), "fps"),
    (lambda raw: raw["cameras"]["floor"].update(mirrors=[[[0, 0], [1, 1]]]), "mirrors[0]"),
    (lambda raw: raw["cameras"]["floor"].update(mirrors="left wall"), "mirrors"),
    (lambda raw: raw["zones"]["sled-lane"].update(count="thruster"), "counts"),
    (lambda raw: raw["zones"]["front-desk"].update(face=True), "face models"),
])
def test_each_mistake_is_named(change, says):
    assert says in problem(change)


def test_stills_are_not_sent_to_an_ai_provider_until_the_wording_says_so():
    assert "wording" in problem(lambda raw: raw.update(verify={"model": "claude-opus-5-6"}))
    raw = {**GOOD, "verify": {"wording_says_stills_are_sent": True}}
    assert read(raw, ENV).verify.model == "claude-opus-5-6"
