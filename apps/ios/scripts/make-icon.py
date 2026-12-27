#!/usr/bin/env python3
"""Draws the placeholder app icon (a red H on near-black). Replace AppIcon.png with Hyrox's
real 1024x1024 artwork before submitting to the App Store; it must have no transparency."""
from pathlib import Path
from PIL import Image, ImageDraw

SIZE = 1024
BACKGROUND = (11, 11, 13)
RED = (229, 72, 77)

image = Image.new("RGB", (SIZE, SIZE), BACKGROUND)
draw = ImageDraw.Draw(image)

# A slanted block "H": two stems and a bar, sheared to the right for a sense of motion.
def sheared(points, shear=0.18):
    return [(x + (SIZE - y) * shear - 90, y) for x, y in points]

left = [(262, 230), (412, 230), (412, 800), (262, 800)]
right = [(618, 230), (768, 230), (768, 800), (618, 800)]
middle = [(262, 448), (768, 448), (768, 582), (262, 582)]
for shape in (left, right, middle):
    draw.polygon(sheared(shape), fill=RED)

out = Path(__file__).resolve().parent.parent / "Hyrox/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png"
image.save(out, format="PNG")
print(f"wrote {out}")
