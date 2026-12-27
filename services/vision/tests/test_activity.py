import pytest

from hyrox_vision.activity import Candidate, Follower, family_of, key_of
from hyrox_vision.synth import Performer, Reps, Stand, SynthCamera
from hyrox_vision.zones import Zone

FPS = 12
SQUAT, FRONT, PRESS, DEADLIFT = Candidate("s", "Back Squat", True), Candidate("f", "Front Squat"), Candidate("p", "Strict Press"), Candidate("d", "Deadlift")


def follow(steps, candidates=(), zone=None, view=30, pause_s=15.0, **camera):
    cam, who = SynthCamera(view_deg=view, **camera), Performer(steps)
    follower = Follower("visit-1", list(candidates), pause_s=pause_s)
    sets = []
    for picture in range(int(who.length() * FPS)):
        t = picture / FPS
        placed = who.joints_at(t)
        sets += follower.unseen(t) if placed is None else follower.add(t, cam.person(*placed).pose, zone)
    return sets + follower.finish(who.length())


MOVES = [("squat", "squat"), ("deadlift", "deadlift"), ("press", "overhead_press"), ("pull_up", "pull_up"), ("push_up", "push_up"),
         ("sit_up", "sit_up"), ("lunge", "lunge"), ("swing", "kettlebell_swing"), ("burpee", "burpee"), ("thruster", "thruster"), ("bench_press", "bench_press")]


@pytest.mark.parametrize("move,name", MOVES)
def test_says_which_movement_it_was_and_how_many(move, name):
    sets = follow([Stand(3), Reps(move, 5, 3.0), Stand(20)])
    assert [(s.exercise, s.reps) for s in sets] == [(name, 5)]
    assert sets[0].confidence["exercise"] >= 0.5 and sets[0].confidence["reps"] >= 0.6
    assert sets[0].session == "visit-1" and sets[0].load_kg is None and sets[0].confidence["load"] is None


@pytest.mark.parametrize("view", [0, 60])
@pytest.mark.parametrize("move,name", [("squat", "squat"), ("deadlift", "deadlift"), ("press", "overhead_press"), ("lunge", "lunge")])
def test_also_from_side_on_and_nearly_face_on(move, name, view):
    assert [(s.exercise, s.reps) for s in follow([Stand(3), Reps(move, 5, 3.0), Stand(20)], view=view)] == [(name, 5)]


def test_a_rest_splits_two_sets_and_gives_their_times():
    sets = follow([Stand(5), Reps("squat", 5, 3.0), Stand(60), Reps("squat", 3, 3.0), Stand(20)])
    assert [s.reps for s in sets] == [5, 3]
    assert sets[0].started_at == pytest.approx(5.0, abs=0.7) and sets[0].ended_at == pytest.approx(20.0, abs=1.2)
    assert sets[1].started_at == pytest.approx(80.0, abs=0.7)
    assert sets[1].started_at - sets[0].ended_at == pytest.approx(60.0, abs=1.5)  # the rest


def test_a_short_breather_does_not_split_a_set():
    sets = follow([Stand(3), Reps("squat", 4, 3.0), Stand(8), Reps("squat", 4, 3.0), Stand(20)])
    assert [s.reps for s in sets] == [8]


def test_two_movements_one_after_the_other_are_two_sets():
    sets = follow([Stand(3), Reps("squat", 5, 3.0), Stand(40), Reps("press", 4, 2.5), Stand(20)])
    assert [(s.exercise, s.reps) for s in sets] == [("squat", 5), ("overhead_press", 4)]


def test_names_the_exact_exercise_only_when_today_leaves_one_it_could_be():
    one = follow([Stand(3), Reps("squat", 5), Stand(20)], candidates=[SQUAT, FRONT, PRESS])
    assert (one[0].exercise, one[0].exercise_id) == ("back_squat", "s")
    # Back squat and front squat both in today's workout: the box cannot tell them apart, so it does not pick.
    two = follow([Stand(3), Reps("squat", 5), Stand(20)], candidates=[SQUAT, Candidate("f", "Front Squat", True)])
    assert (two[0].exercise, two[0].exercise_id) == ("squat", None)
    assert two[0].confidence["exercise"] < one[0].confidence["exercise"]
    # Something that is not in today's workout is still noted, but trusted less.
    off_plan = follow([Stand(3), Reps("deadlift", 5), Stand(20)], candidates=[SQUAT, DEADLIFT])
    assert (off_plan[0].exercise, off_plan[0].exercise_id) == ("deadlift", None)
    assert off_plan[0].confidence["exercise"] < 0.6


def test_standing_about_and_walking_make_no_sets():
    from hyrox_vision.synth import Walk
    assert follow([Stand(20), Walk(6, 5.0), Stand(20), Walk(6, 1.0), Stand(20)]) == []


def test_a_set_under_way_is_closed_when_the_person_is_lost():
    sets = follow([Stand(3), Reps("squat", 4, 3.0)])
    assert [(s.exercise, s.reps) for s in sets] == [("squat", 4)]


def test_is_less_sure_of_the_count_when_the_view_was_broken():
    from hyrox_vision.synth import Away
    clear = follow([Stand(3), Reps("squat", 6, 3.0), Stand(20)])
    broken = follow([Stand(3), Reps("squat", 2, 3.0), Away(1.5), Reps("squat", 4, 3.0), Stand(20)])
    assert broken[0].confidence["reps"] < clear[0].confidence["reps"]


def test_a_station_is_timed_from_arriving_to_leaving():
    lane = Zone("sled-lane", "lane", distance_m=50)
    cam, follower, sets = SynthCamera(), Follower("visit-1"), []
    for picture in range(60 * FPS):
        t = picture / FPS
        where = lane if 10 <= t < 45 else None
        sets += follower.add(t, cam.person(*Performer([Stand(100)]).joints_at(t)).pose, where)
    assert len(sets) == 1
    (visit,) = sets
    assert (visit.exercise, visit.zone, visit.distance_m, visit.reps) == ("station", "sled-lane", 50, None)
    assert visit.started_at == pytest.approx(10.0, abs=0.2) and visit.ended_at == pytest.approx(45.0, abs=0.2)


def test_walking_through_a_station_is_not_a_visit():
    lane = Zone("sled-lane", "lane")
    cam, follower, sets = SynthCamera(), Follower("visit-1"), []
    for picture in range(30 * FPS):
        t = picture / FPS
        sets += follower.add(t, cam.person(*Performer([Stand(100)]).joints_at(t)).pose, lane if 10 <= t < 13 else None)
    assert sets == []


def test_reps_are_counted_at_a_station_that_asks_for_them():
    wall = Zone("wall-balls", "station", count="squat")
    cam, who, follower, sets = SynthCamera(), Performer([Stand(4), Reps("thruster", 10, 2.4), Stand(8)]), Follower("visit-1"), []
    for picture in range(int(who.length() * FPS)):
        t = picture / FPS
        sets += follower.add(t, cam.person(*who.joints_at(t)).pose, wall if 2 <= t < 31 else None)
    assert [(s.exercise, s.zone, s.reps) for s in sets] == [("station", "wall-balls", 10)]


def test_names_and_families_from_the_gyms_library():
    assert key_of("Back Squat") == "back_squat" and key_of("Pull-Up (strict)") == "pull_up_strict" and key_of("!!") == "unknown"
    assert [family_of(n) for n in ("Back Squat", "Bench Press", "Push Press", "Push-Up", "Wall Ball", "Romanian Deadlift (RDL)", "Chest-to-Bar Pull-Up", "Row")] == [
        "squat", "bench", "press", "pushup", "thruster", "hinge", "pull", None]
