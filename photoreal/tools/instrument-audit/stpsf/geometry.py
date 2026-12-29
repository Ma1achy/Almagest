"""Report the WFI achromatic proxy used for area and ghost geometry."""
import base64
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import label, map_coordinates

path = Path(__file__).resolve().parents[3] / 'src/photometric/generated/stpsf.json'
stream = iter(base64.b64decode(json.loads(path.read_text())['masks']['F146']))
pixels = []
for byte in stream:
    count = 1 + (byte & 15)
    if count == 16:
        for extra in stream:
            count += extra
            if extra < 255:
                break
    pixels.extend([byte >> 4] * count)

mask = np.array(pixels).reshape(512, 512) / 15
scale = 512 * 1.2 / 2.36  # samples per nominal radius
y, x = (np.indices(mask.shape) - 255.5) / scale
r = np.hypot(x, y)
# Isolate the straight runs away from the hub and outer attachments.
regions, count = label((r > .45) & (r < .87) & (mask < .5), np.ones((3, 3)))
arms = []
for i in range(1, count + 1):
    selected = regions == i
    if selected.sum() < 100:
        continue
    points = np.column_stack((x[selected], y[selected]))
    centre = points.mean(0)
    tangent = np.linalg.svd(points - centre, full_matrices=False)[2][0]
    if tangent @ centre < 0:
        tangent = -tangent
    transverse = points @ np.array([-tangent[1], tangent[0]])
    # A uniform strip has variance width^2/12 in R units. Store width in D.
    arms.append(dict(angleDeg=round(np.degrees(np.arctan2(*tangent[::-1])) % 360, 5),
                     widthFrac=round(transverse.std() * np.sqrt(3), 7),
                     offsetFrac=round(transverse.mean(), 7), halfChord=True))
assert len(arms) == 6

theta = np.arange(3600) * np.pi / 1800
radii = np.linspace(.2, 1, 1601)[:, None]
samples = map_coordinates(mask, [255.5 + radii * np.sin(theta) * scale,
                                  255.5 + radii * np.cos(theta) * scale], order=1) >= .5
print(json.dumps(dict(centralObstructionRatio=round(np.median(radii[samples.argmax(axis=0)]), 4),
                      outerPupilRatio=round(np.median(radii[-1-samples[::-1].argmax(axis=0)]), 4),
                      spiderVanes=sorted(arms, key=lambda arm: arm['angleDeg'])), indent=2))
