"""A wall mirror shows everyone twice. The box must follow the person and not the reflection."""

from hyrox_vision.synth import SynthCamera, stand
from hyrox_vision.zones import not_reflections

# The glass, as the camera sees it: a band across the back wall that ends above the floor in front.
MIRROR = [(0.0, 300.0), (1900.0, 300.0), (1900.0, 700.0), (0.0, 700.0)]
ROOM = SynthCamera()  # feet at 980 px: on the floor in front of the mirror
IN_THE_GLASS = SynthCamera(floor_px=600.0, seed=11)  # the same room again, as the mirror shows it


def test_a_reflection_is_dropped_and_the_person_in_front_of_the_mirror_is_kept():
    person, reflection = ROOM.person(stand(), at=2.0), IN_THE_GLASS.person(stand(), at=4.0)
    assert person.box[1] < 700  # their head and body overlap the glass in the picture; only their feet are below it
    assert not_reflections([person, reflection], [MIRROR]) == [person]


def test_a_reflection_with_hidden_ankles_is_placed_by_the_bottom_of_its_box():
    hidden = SynthCamera(floor_px=600.0, hidden={"ankle"})
    assert not_reflections([hidden.person(stand(), at=3.0)], [MIRROR]) == []


def test_a_camera_with_no_mirrors_keeps_everyone():
    people = [ROOM.person(stand(), at=2.0), IN_THE_GLASS.person(stand(), at=4.0)]
    assert not_reflections(people, []) == people
