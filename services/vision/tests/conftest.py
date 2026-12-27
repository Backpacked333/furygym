import pytest
from gym import Gym


@pytest.fixture
def gym() -> Gym:
    return Gym()
