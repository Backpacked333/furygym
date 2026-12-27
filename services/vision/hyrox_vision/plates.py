"""Reading the weight on a resting bar from the colours of its plates.

Works only where all of this is true: the gym uses colour-coded bumper plates (red 25, blue 20,
yellow 15, green 10 kg), a camera sees the bar from the side, and each end of the resting bar has
been marked in the config. It reads the colour bands along each end and needs both ends to agree.
Anything else (iron plates, change plates, dumbbells, kettlebells, a bar seen end-on) it does not
attempt, and the member types the weight as before.

Not yet tried on a real bar. It is tested on drawn pictures only, so the app treats what it reads
as a suggestion the member confirms.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

from .zones import Zone


@dataclass(frozen=True)
class Plate:
    kg: float
    hue: tuple[int, int]  # OpenCV hue, 0 to 180
    width: float  # how thick it is, as a share of its diameter


# Competition bumper colours. Red wraps round the end of the hue circle, so it has two ranges.
PLATES = (
    Plate(25, (0, 8), 0.14), Plate(25, (170, 180), 0.14),
    Plate(20, (100, 130), 0.12),
    Plate(15, (20, 35), 0.095),
    Plate(10, (40, 85), 0.075),
)
VIVID = 110  # plates are strongly coloured; walls, floors and skin mostly are not
BRIGHT = 60


def _bands(sleeve: np.ndarray) -> list[tuple[float, int]] | None:
    """The plates along one end of the bar, as (kilograms, how many), reading across the picture."""
    import cv2

    height, width = sleeve.shape[:2]
    if height < 20 or width < 8:
        return None
    hsv = cv2.cvtColor(sleeve, cv2.COLOR_BGR2HSV)
    middle = hsv[height // 4 : height * 3 // 4]  # the hub and the rim confuse; the band between does not
    column: list[float | None] = []
    for x in range(width):
        pixels = middle[:, x]
        vivid = pixels[(pixels[:, 1] >= VIVID) & (pixels[:, 2] >= BRIGHT)]
        if len(vivid) < len(pixels) * 0.5:
            column.append(None)
            continue
        hue = int(np.median(vivid[:, 0]))
        column.append(next((plate.kg for plate in PLATES if plate.hue[0] <= hue <= plate.hue[1]), None))
    runs: list[tuple[float, int]] = []
    start = 0
    for x in range(1, width + 1):
        if x == width or column[x] != column[start]:
            if column[start] is not None:
                thick = next(plate.width for plate in PLATES if plate.kg == column[start]) * height
                count = round((x - start) / thick)
                if count >= 1:
                    runs.append((float(column[start]), count))  # type: ignore[arg-type]
            start = x
    return runs


class Plates:
    def read(self, picture: Any, zone: Zone, camera: str) -> tuple[float, float] | None:
        boxes = zone.sleeves.get(camera)
        if not boxes or zone.bar_kg is None:
            return None
        sides = []
        for left, top, right, bottom in boxes:
            sleeve = picture[int(top) : int(bottom), int(left) : int(right)]
            bands = _bands(sleeve) if sleeve.size else None
            if bands is None:
                return None
            sides.append(sum(kg * count for kg, count in bands))
        if sides[0] == 0 and sides[1] == 0:
            return None  # an empty bar, or plates it cannot read: it cannot tell which, so it says nothing
        if sides[0] != sides[1]:
            # People load both ends the same. If the two readings differ, one of them is wrong.
            return (zone.bar_kg + 2 * min(sides), 0.3)
        return (zone.bar_kg + 2 * sides[0], 0.85)
