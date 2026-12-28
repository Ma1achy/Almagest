"""Side-by-side sheets at native pixel scale: real product | before | after.

Usage: python3 -I tools/measure/instruments/sheets.py REFERENCES BEFORE_DIR AFTER_DIR OUT_DIR

Each row is one band: a 256 px crop of the real product (blank-field region with
its brightest compact source), the same-sized crop of the before and after
calibrated renders, all in nMgy per product pixel on one shared asinh scale set
by the real product's sky RMS. A fourth row shows the after render's bright
star at the same scale, for wings, spikes and saturation.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
from audit import HOLDOUT, REFERENCES, background, blank_mask, mad, meta_for, to_nmgy  # noqa: E402

CROP = 256


def crop(img, centre=None):
    h, w = img.shape
    cy, cx = centre if centre else (h // 2, w // 2)
    cy = int(np.clip(cy, CROP // 2, h - CROP // 2))
    cx = int(np.clip(cx, CROP // 2, w - CROP // 2))
    return img[cy - CROP // 2:cy + CROP // 2, cx - CROP // 2:cx + CROP // 2]


def tile(img, sigma):
    v = (np.arcsinh(np.nan_to_num(img) / sigma) + 1) / (np.arcsinh(300) + 1)
    return Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).convert("RGB")


def main():
    root, before, after, out = map(Path, sys.argv[1:5])
    out.mkdir(parents=True, exist_ok=True)
    for job, refs in REFERENCES.items():
        if not (after / f"{job}-field.json").exists():
            continue
        info = json.loads((after / f"{job}-field.json").read_text())
        n = info["size"]
        planes = {k: np.fromfile(d / f"{job}-field-calibrated.f32", "<f4").reshape(3, n, n)
                  for k, d in (("before", before), ("after", after)) if (d / f"{job}-field-calibrated.f32").exists()}
        star = np.fromfile(after / f"{job}-star-calibrated.f32", "<f4").reshape(3, n, n)
        rows = []
        seen = set()
        for path, idx, ch, lab in refs:
            if HOLDOUT.search(path) or lab in seen:
                continue
            seen.add(lab)
            meta = meta_for(root, path)
            k = to_nmgy(meta, idx, lab)
            if k is None:
                continue
            arr = np.load(root / (path + ".npy"), mmap_mode="r")
            plane = np.array(arr[idx] if arr.ndim == 3 else arr, dtype=np.float64) * k
            plane -= background(plane)
            blank = blank_mask(plane)
            sigma = mad(plane[blank])
            # Centre the real crop on a blank-rich region near the product centre.
            h, w = plane.shape
            best, centre = -1, None
            for cy in range(CROP // 2, h - CROP // 2, CROP // 2):
                for cx in range(CROP // 2, w - CROP // 2, CROP // 2):
                    f = blank[cy - CROP // 2:cy + CROP // 2, cx - CROP // 2:cx + CROP // 2].mean()
                    if f > best:
                        best, centre = f, (cy, cx)
            cells = [tile(crop(plane, centre), sigma)]
            for key in ("before", "after"):
                if key in planes:
                    r = planes[key][ch].astype(np.float64)
                    cells.append(tile(crop(r - background(r)), sigma))
            # One outer-annulus level: a box background would eat the aureole.
            s = star[ch].astype(np.float64)
            yy, xx = np.indices(s.shape)
            far = np.hypot(yy - s.shape[0] / 2, xx - s.shape[1] / 2) > 0.45 * s.shape[0]
            cells.append(tile(crop(s - np.median(s[far]), np.unravel_index(np.argmax(s), s.shape)), sigma))
            rows.append((lab, meta["pixel_scale_arcsec"], cells))
        if not rows:
            continue
        sheet = Image.new("RGB", (4 * (CROP + 8) + 8, len(rows) * (CROP + 24) + 24), "black")
        draw = ImageDraw.Draw(sheet)
        for j, head in enumerate(("real", "before", "after", "after: bright star")):
            draw.text((8 + j * (CROP + 8), 4), head, fill="white")
        for i, (lab, scale, cells) in enumerate(rows):
            y = 20 + i * (CROP + 24)
            draw.text((8, y), f"{job} {lab}  {scale}\"/px  asinh, black at -1 sigma(real)", fill="white")
            for j, c in enumerate(cells):
                sheet.paste(c, (8 + j * (CROP + 8), y + 14))
        sheet.save(out / f"sheet-{job}.png")
        print(out / f"sheet-{job}.png")


if __name__ == "__main__":
    main()
