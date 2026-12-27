"""The whole box, played with stick figures: who is linked, what is sent, and what never is."""

import numpy as np
import pytest
from gym import FPS, PRESS, SQUAT, T0, Gym, roster, visit

from hyrox_vision.geometry import FloorMap
from hyrox_vision.pipeline import Pipeline, read_time, stamp
from hyrox_vision.synth import Away, Performer, Reps, Stand, SynthCamera, Walk
from hyrox_vision.zones import Zone

MEMBER = [Stand(4), Walk(6, 4.0), Stand(3), Reps("squat", 5, 3.0), Stand(40), Reps("squat", 3, 3.0), Stand(20)]


def test_nothing_at_all_is_sent_about_people_nobody_asked_to_follow(gym: Gym):
    gym.pipeline.roster(roster(), T0)
    gym.play([Performer(MEMBER), Performer([Stand(3), Reps("press", 6, 2.5), Stand(30)], at=6.0)])
    assert gym.events == []
    assert gym.pipeline._followers == {}


def test_a_scan_at_the_desk_links_the_person_standing_there_and_their_sets_follow(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    gym.play([Performer([*MEMBER, Away(5)])])

    assert [event["type"] for event in gym.events] == ["bound", "set", "set", "lost"]
    bound, first, second, lost = gym.events
    assert (bound["session"], bound["by"]) == ("visit-1", "checkin")
    assert read_time(bound["at"]) - T0 < 3.0
    assert (first["exercise"], first["exercise_id"], first["reps"], first["zone"]) == ("back_squat", SQUAT["id"], 5, "rack-1")
    assert (second["exercise"], second["reps"]) == ("back_squat", 3)
    assert read_time(first["started_at"]) - T0 == pytest.approx(13.0, abs=0.8)
    assert read_time(second["started_at"]) - read_time(first["ended_at"]) == pytest.approx(40.0, abs=2.0)
    assert first["load_kg"] is None and first["confidence"]["load"] is None  # no guess at the weight
    assert first["confidence"]["reps"] > 0.7 and first["confidence"]["exercise"] > 0.7
    assert lost["session"] == "visit-1"
    # Every time is one the server can read, and nothing names or describes the person.
    for event in gym.events:
        assert set(event) <= {"type", "session", "at", "by", "zone", "exercise", "exercise_id", "started_at", "ended_at", "reps", "load_kg", "distance_m", "confidence"}


def test_only_the_linked_person_is_reported_when_someone_trains_beside_them(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    bystander = Performer([Stand(8), Reps("press", 8, 2.5), Stand(60)], at=6.5)
    gym.play([Performer(MEMBER), bystander])
    assert [(event["session"], event["exercise"], event["reps"]) for event in gym.of("set")] == [("visit-1", "back_squat", 5), ("visit-1", "back_squat", 3)]


def test_two_people_at_the_desk_are_not_guessed_between(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    gym.play([Performer([Stand(20)], at=0.8), Performer([Stand(20)], at=1.3)])
    assert gym.events == []


def test_two_scans_waiting_on_one_spot_are_not_guessed_between(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1"), visit("visit-2")), T0)
    gym.play([Performer([Stand(20)])])
    assert gym.events == []


def test_a_scan_from_a_while_ago_links_nobody(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1", asked=T0 - 300)), T0)
    gym.play([Performer([Stand(20)])])
    assert gym.events == []


def test_a_person_who_arrives_at_the_desk_just_after_the_scan_is_still_linked(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    gym.play([Performer([Stand(2), Walk(5, 1.0), Stand(10)], at=4.0)])
    assert [event["type"] for event in gym.events] == ["bound"]


def test_someone_passing_the_desk_without_stopping_is_not_linked(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    gym.play([Performer([Walk(8, 9.0), Stand(5)], at=-0.5)])
    assert gym.events == []


def test_a_lost_member_is_picked_up_again_where_they_say_they_are(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    member = Performer([Stand(4), Walk(5, 4.0), Away(10), Stand(6), Reps("squat", 4, 3.0), Stand(20)])
    asked = T0 + 21

    def tap(t: float) -> None:
        if abs(t - asked) < 0.5 / FPS:  # they tap "I'm at Rack 1" in the app
            gym.pipeline.roster(roster(visit("visit-1", zone="rack-1", asked=asked, kind="zone")), t)

    gym.play([member], each_picture=tap)
    assert [(event["type"], event.get("by")) for event in gym.events] == [("bound", "checkin"), ("lost", None), ("bound", "zone"), ("set", None)]
    assert gym.events[-1]["reps"] == 4


def test_one_tap_links_once(gym: Gym):
    # The roster keeps listing the request after it was acted on. The box must not link a second
    # person by it when the first walks off.
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    first = Performer([Stand(5), Walk(4, 12.0), Away(40)])
    second = Performer([Away(12), Stand(30)])
    gym.play([first, second], each_picture=lambda t: gym.pipeline.roster(roster(visit("visit-1")), t))
    assert [event["type"] for event in gym.events] == ["bound", "lost"]


def test_a_visit_the_server_has_ended_is_dropped_without_another_word(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)

    def end(t: float) -> None:
        if abs(t - (T0 + 20)) < 0.5 / FPS:  # mid-set: the member withdrew, or tapped stop
            gym.pipeline.roster(roster(), t)

    gym.play([Performer(MEMBER)], each_picture=end)
    assert [event["type"] for event in gym.events] == ["bound"]
    assert gym.pipeline._followers == {} and gym.pipeline.binder.who == {}


def test_switching_the_cameras_off_stops_everything(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)

    def off(t: float) -> None:
        if abs(t - (T0 + 20)) < 0.5 / FPS:
            gym.pipeline.roster(roster(visit("visit-1"), enabled=False), t)

    gym.play([Performer(MEMBER)], each_picture=off)
    assert [event["type"] for event in gym.events] == ["bound"]
    assert gym.pipeline._trackers == {} and gym.pipeline._standing == {} and gym.pipeline._followers == {}


def test_a_box_that_restarted_says_it_no_longer_has_hold_of_anyone(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1", following=True, asked=T0 - 900)), T0)
    assert gym.events == [{"type": "lost", "session": "visit-1", "at": stamp(T0)}]


def test_stopping_the_box_sends_what_was_under_way(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    end = gym.play([Performer(MEMBER)], seconds=26)  # four squats in
    gym.pipeline.close(end)
    assert [event["type"] for event in gym.events] == ["bound", "set", "lost"]
    assert gym.of("set")[0]["reps"] == 4


def test_a_station_is_timed_and_carries_its_distance(gym: Gym):
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    gym.play([Performer([Stand(4), Walk(8, 8.0), Stand(35), Walk(6, 12.5), Stand(5)])])
    (station,) = gym.of("set")
    assert (station["zone"], station["exercise"], station["distance_m"], station["reps"]) == ("sled-lane", "station", 50, None)
    assert read_time(station["ended_at"]) - read_time(station["started_at"]) == pytest.approx(38.0, abs=4.0)


RED, BLUE = np.eye(8)[0], np.eye(8)[5]


def crossing(swap_at: float | None):
    """Two people who walk through each other. If swap_at is set, their clothes change places then:
    what it looks like when the tracker comes out of a crossing holding the wrong person."""
    gym = Gym()
    gym.pipeline.roster(roster(visit("visit-1")), T0)
    member = Performer([Stand(4), Walk(4, 4.0), Stand(4), Walk(4, 6.0), Stand(10)])
    other = Performer([Stand(8), Walk(8, 2.0), Stand(10)], at=8.0)
    for picture in range(int(26 * FPS)):
        t = picture / FPS
        looks = [BLUE, RED] if swap_at is not None and t >= swap_at else [RED, BLUE]
        gym.pipeline.step("cam", T0 + t, gym.camera.people([member, other], t, looks))
    return gym


def test_people_who_cross_and_stay_recognisable_stay_linked():
    assert [event["type"] for event in crossing(None).events] == ["bound"]


def test_when_it_cannot_be_sure_who_is_who_after_a_crossing_it_lets_go():
    assert [event["type"] for event in crossing(13.0).events] == ["bound", "lost"]


def test_another_camera_takes_over_someone_standing_where_the_first_lost_them():
    # Two cameras looking at the same floor from the same side, one seeing 0 to 6 m and one 4 to 10 m.
    near, far = SynthCamera(seed=1), SynthCamera(seed=2, left_px=100 - 4 * 190)
    corners = [(0.0, 0.0), (10.0, 0.0), (10.0, 1.0), (0.0, 1.0)]

    def floor(camera: SynthCamera) -> FloorMap:
        return FloorMap([(camera.left_px + camera.pixels_per_metre * x, camera.floor_px - 100 * y) for x, y in corners], corners)

    events: list[dict] = []
    zones = [Zone("front-desk", "checkin", {"near": near.spot(1.0)})]
    pipeline = Pipeline(zones, events.append, floors={"near": floor(near), "far": floor(far)})
    pipeline.roster(roster(visit("visit-1")), T0)
    member = Performer([Stand(4), Walk(8, 7.0), Stand(3), Reps("squat", 4, 3.0), Stand(20)])
    for picture in range(int(member.length() * FPS)):
        t = picture / FPS
        joints, at = member.joints_at(t)
        if at < 6.0:
            pipeline.step("near", T0 + t, [near.person(joints, at)])
        else:
            pipeline.step("near", T0 + t, [])
        if at > 4.0:
            pipeline.step("far", T0 + t, [far.person(joints, at)])
        else:
            pipeline.step("far", T0 + t, [])
    assert [(event["type"], event.get("reps")) for event in events] == [("bound", None), ("set", 4)]


class Faces:
    def __init__(self, answer):
        self.answer, self.asked = answer, []

    def match(self, picture, track, sessions):
        self.asked.append(list(sessions))
        return self.answer


def test_a_face_is_only_looked_for_at_the_close_up_spot_and_only_for_members_who_gave_a_photo():
    def run(at: float, face: bool, answer="visit-1"):
        gym = Gym()
        faces = Faces(answer)
        gym.pipeline.faces, gym.pipeline.face_spots = faces, {"front-desk"}
        gym.pipeline.roster(roster(visit("visit-1", asked=T0 - 900, face=face)), T0)  # checked in a while ago, since lost
        for picture in range(6 * FPS):
            gym.pipeline.step("cam", T0 + picture / FPS, gym.camera.people([Performer([Stand(10)], at=at)], picture / FPS), picture="a picture")
        return gym, faces

    gym, faces = run(at=1.0, face=True)
    assert [(event["type"], event.get("by")) for event in gym.events] == [("bound", "face")]
    assert faces.asked[0] == ["visit-1"]
    gym, faces = run(at=4.0, face=True)  # at the rack: too far from a camera to trust a face
    assert gym.events == [] and faces.asked == []
    gym, faces = run(at=1.0, face=False)  # no photo given: nobody to look for
    assert gym.events == [] and faces.asked == []
    gym, faces = run(at=1.0, face=True, answer=None)  # the matcher was not sure
    assert gym.events == []


class Plates:
    def read(self, picture, zone, camera):
        return (102.5, 0.9) if zone.slug == "rack-1" else None


class SecondOpinion:
    def __init__(self):
        self.reviewed, self.watched, self.forgotten = [], 0, []

    def watch(self, session, t, picture, track):
        self.watched += 1

    def review(self, draft, options):
        self.reviewed.append((draft.exercise, options))
        draft.confidence["exercise"] = 0.95
        return draft

    def forget(self, session):
        self.forgotten.append(session)


def test_the_weight_is_sent_only_when_a_reader_read_it_and_a_second_opinion_only_for_unsure_sets():
    camera = SynthCamera()
    rack = Zone("rack-1", "rack", {"cam": camera.spot(4.0, 0.9)}, sleeves={"cam": [(0, 0, 10, 10), (20, 0, 30, 10)]}, bar_kg=20)
    events: list[dict] = []
    opinion = SecondOpinion()
    pipeline = Pipeline([Zone("front-desk", "checkin", {"cam": camera.spot(1.0)}), rack], events.append, plates=Plates(), verifier=opinion)
    # Back squat and front squat are both in today's workout, so the box is unsure which this was.
    front = {"id": "44444444-4444-4444-8444-444444444444", "name": "Front Squat", "today": True}
    pipeline.roster(roster(visit("visit-1"), exercises=(SQUAT, front, PRESS)), T0)
    member = Performer(MEMBER[:5])
    for picture in range(int(member.length() * FPS)):
        pipeline.step("cam", T0 + picture / FPS, camera.people([member], picture / FPS), picture="a picture")
    (found,) = [event for event in events if event["type"] == "set"]
    assert (found["load_kg"], found["confidence"]["load"]) == (102.5, 0.9)
    assert opinion.reviewed == [("squat", ["Back Squat", "Front Squat", "Strict Press"])]
    assert found["confidence"]["exercise"] == 0.95 and opinion.watched > 100
