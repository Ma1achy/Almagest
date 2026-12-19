"""Matched optical dark-ridge morphology. This does not estimate dust mass."""

import sys
import json
import numpy as np
from pathlib import Path
from PIL import Image
from scipy.ndimage import gaussian_filter

root = Path(sys.argv[1])


def crop(im, w, h, x=0.5, y=0.5):
    a, b = im.size
    return im.crop(
        tuple(
            round(k)
            for k in (x * a - w / 2, y * b - h / 2, x * a + w / 2, y * b + h / 2)
        )
    )


def measure(im, pc, x=0.5, y=0.5):
    # Central 5 x 2 kpc projected field, sampled at 10 pc.
    image = (
        crop(im, 5000 / pc, 2000 / pc, x, y)
        .convert("L")
        .resize((500, 200), Image.Resampling.LANCZOS)
    )
    light = np.asarray(image, dtype=float)
    residual = np.log(
        (gaussian_filter(light, 12) + 1) / (gaussian_filter(light, 1) + 1)
    )
    result = {}
    for s in [2, 4, 8]:
        r = gaussian_filter(residual, s)
        yy = gaussian_filter(residual, s, order=(2, 0))
        xx = gaussian_filter(residual, s, order=(0, 2))
        xy = gaussian_filter(residual, s, order=(1, 1))
        delta = np.hypot(xx - yy, 2 * xy)
        lo, hi = (xx + yy - delta) / 2, (xx + yy + delta) / 2
        mask = (r > max(0, np.percentile(r, 90))) & (lo < 0) & (abs(hi) <= abs(lo))
        ratio = np.abs(hi[mask] / lo[mask])
        result[10 * s] = dict(
            filament=float(np.mean(ratio < 1 / 3)),
            blob=float(np.mean(ratio > 2 / 3)),
            p90=float(np.percentile(r, 90)),
        )
    return result


out = {
    # NGC 4013, HST/WFPC2 (opo0107a, 1.73 arcmin over 1041 px) at 17 Mpc
    # (Howk & Savage 1999). NGC 891 is held out for evaluation.
    "4013": measure(
        Image.open(root / "4013.jpg").rotate(37.4, Image.Resampling.BICUBIC),
        17000000 * 1.73 * 60 / 206265 / 1041,
        0.62,
        0.437,
    )
}
rounds = [("R1", root.parent), ("R2", root)]
if root.name.lower() == "r3":
    rounds = [("R2", root.parent / "r2"), ("R3", root)]
for v, d in rounds:
    for cell in ["offoff", "offon", "onon"]:
        if not (d / cell / "metrics.json").exists():
            continue
        scale = json.loads((d / cell / "metrics.json").read_text())["catalogues"][
            "628"
        ]["kpcPerUnit"]
        cam = json.loads((d / cell / "report1920.json").read_text())["results"][0][
            "state"
        ]["camera"]
        px = cam["baseScale256"] * 1080 / 256 * cam["zoom"]
        if cam.get("orbitDistance") and cam.get("sensorShortMm") and cam.get("focalLength_mm"):
            px = (cam["focalLength_mm"] * cam.get("framingCrop", 1)
                  * 1080 / cam["sensorShortMm"] / cam["orbitDistance"])
        pc = scale * 1000 / px
        for angle in [84, 87, 88]:
            out[f"{v}{cell}_{angle}"] = measure(
                Image.open(d / cell / f"base_i{angle}.png"), pc
            )
for k, x in out.items():
    print(k, *(round(z, 3) for z in x[4 * 10].values()))
(root / "edge_structure.json").write_text(json.dumps(out, indent=2))
