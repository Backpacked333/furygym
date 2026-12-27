import numpy as np
import pytest

from hyrox_vision.reps import MOVEMENTS, RepCounter, sure_of_count, torso
from hyrox_vision.synth import Performer, Reps, Stand, SynthCamera

FPS = 12


def count(move: str, family: str, reps: int = 6, each_s: float = 3.0, depth: float = 1.0, fps: int = FPS, **camera) -> RepCounter:
    cam = SynthCamera(**camera)
    who = Performer([Stand(3), Reps(move, reps, each_s, depth), Stand(4)])
    counter, scale = RepCounter(MOVEMENTS[family]), 0.0
    for picture in range(int(who.length() * fps)):
        t = picture / fps
        joints, at = who.joints_at(t)
        pose = cam.person(joints, at).pose
        scale = max(scale, torso(pose) or 0.0)
        counter.add(t, pose, scale)
    return counter


PAIRS = [("squat", "squat"), ("deadlift", "hinge"), ("press", "press"), ("pull_up", "pull"), ("push_up", "pushup"), ("sit_up", "situp"),
         ("lunge", "lunge"), ("swing", "swing"), ("burpee", "burpee"), ("thruster", "squat")]


@pytest.mark.parametrize("move,family", PAIRS)
@pytest.mark.parametrize("view", [0, 30, 60])
def test_counts_every_rep_from_the_side_and_from_an_angle(move, family, view):
    assert len(count(move, family, reps=6, view_deg=view).reps) == 6


@pytest.mark.parametrize("move,family", PAIRS)
def test_counts_fast_and_slow_reps_alike(move, family):
    assert len(count(move, family, reps=8, each_s=1.6).reps) == 8
    assert len(count(move, family, reps=3, each_s=6.0).reps) == 3


def test_counts_at_a_low_picture_rate_and_with_shaky_joints():
    assert len(count("squat", "squat", fps=6).reps) == 6
    assert len(count("squat", "squat", noise_px=8.0).reps) == 6


def test_does_not_count_someone_standing_about():
    assert count("squat", "squat", reps=0).reps == []
    assert count("press", "press", reps=0).reps == []


def test_does_not_count_a_dip_that_is_not_a_squat():
    # A quarter squat, as in the dip of a push press, is not a squat.
    assert count("squat", "squat", depth=0.3).reps == []


def test_times_each_rep():
    reps = count("squat", "squat", reps=4, each_s=3.0).reps
    starts = [rep.started_at for rep in reps]
    assert starts == pytest.approx([3.0, 6.0, 9.0, 12.0], abs=0.6)
    assert all(rep.started_at < rep.turned_at < rep.ended_at for rep in reps)
    # A rep is called done once the lifter is half-way back, so it reads a little short of the full 3 s.
    assert all(1.5 < rep.ended_at - rep.started_at <= 3.1 for rep in reps)


def test_counts_nothing_from_joints_it_cannot_see():
    # The legs are behind a rack: the model guesses where they are, and the box must not count guesses.
    hidden = count("squat", "squat", hidden={"knee", "ankle"})
    assert hidden.reps == []


def test_is_less_sure_when_the_view_was_broken_or_the_reps_uneven():
    clean = count("squat", "squat").reps
    assert sure_of_count(clean, seen_share=1.0) > 0.8
    assert sure_of_count(clean, seen_share=0.5) < sure_of_count(clean, seen_share=1.0)
    assert sure_of_count(clean[:1], seen_share=1.0) < sure_of_count(clean, seen_share=1.0)
    uneven = [clean[0], clean[1], type(clean[0])(clean[2].started_at, clean[2].turned_at, clean[2].ended_at + 9, clean[2].travel, clean[2].sureness)]
    assert sure_of_count(uneven, 1.0) < sure_of_count(clean[:3], 1.0)
    assert sure_of_count([], 1.0) == 0.0


def test_a_press_is_counted_from_the_first_one_after_lifting_the_bar_to_the_shoulders():
    cam, counter, scale = SynthCamera(), RepCounter(MOVEMENTS["press"]), 0.0
    who = Performer([Stand(4), Reps("press", 5, 2.5), Stand(3)])  # arms hang, then the bar comes up and is pressed
    for picture in range(int(who.length() * FPS)):
        joints, at = who.joints_at(picture / FPS)
        pose = cam.person(joints, at).pose
        scale = max(scale, torso(pose) or 0.0)
        counter.add(picture / FPS, pose, scale)
    assert len(counter.reps) == 5


def test_forgets_a_half_made_rep_when_the_person_goes_out_of_view():
    cam, counter = SynthCamera(), RepCounter(MOVEMENTS["squat"])
    who = Performer([Stand(2), Reps("squat", 1, 3.0)])
    scale = None
    for picture in range(int(3.5 * FPS)):  # stops at the bottom of the squat
        joints, at = who.joints_at(picture / FPS)
        pose = cam.person(joints, at).pose
        scale = torso(pose) if scale is None else scale
        counter.add(picture / FPS, pose, scale)
    for picture in range(int(3.5 * FPS), int(9 * FPS)):
        counter.add(picture / FPS, None, None)
    stand = Performer([Stand(5)])
    for picture in range(int(9 * FPS), int(13 * FPS)):
        joints, at = stand.joints_at(1.0)
        counter.add(picture / FPS, cam.person(joints, at).pose, scale)
    assert counter.reps == []
    assert np.isfinite(scale)
