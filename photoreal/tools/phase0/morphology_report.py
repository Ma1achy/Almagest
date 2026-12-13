"""Read paired WebGPU optics captures, with the original aperture in all columns."""
import csv
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

from metrics import stretch
from morphology import measure, reference, votes

PANEL = [1, 99, 76, 91, 48, 58, 80, 81, 10, 30, 7, 20]
LABELS = ["Legacy", "Round 8", "Round 9"]


def read(d, i, j):
    frames = [reference(d, i, j)]
    for mode in ["before", "after"]:
        raw = np.fromfile(d / mode / f"{i}-1.bin", "<f4").reshape(
            3, j["size"], j["size"]
        )
        assert np.isfinite(raw).all() and raw.std() > 0
        frames.append(raw)
    return frames


def sheet(d, out, jobs, indices, size, columns):
    pad = 14
    width = size * 3 + 4 * pad
    height = size + 66
    canvas = Image.new(
        "RGB",
        (width * columns, height * ((len(indices) + columns - 1) // columns) + pad),
        "#121721",
    )
    ink = ImageDraw.Draw(canvas)
    for k, i in enumerate(indices):
        j = jobs[i]
        x, y = width * (k % columns) + pad, height * (k // columns) + pad
        ink.text(
            (x, y),
            f"{j['name']}   /   {j['morphology']}",
            font=ImageFont.load_default(19),
            fill="#f2f4fb",
        )
        for label, frame in zip(LABELS, read(d, i, j)):
            ink.text(
                (x, y + 25), label, font=ImageFont.load_default(15), fill="#9ec9e0"
            )
            rgb = stretch(gaussian_filter(frame, (0, 0.85, 0.85)), j["scale"])
            photo = Image.fromarray(
                np.rint(255 * rgb.transpose(1, 2, 0)).astype("uint8")
            )
            canvas.paste(
                photo.resize((size, size), Image.Resampling.LANCZOS), (x, y + 44)
            )
            x += size + pad
    canvas.save(out, quality=96, subsampling=0)


def score(d, i, j, requested):
    meta = json.load(open(d / "after" / f"{i}-1.json"))
    base = json.load(open(d / "before" / f"{i}-1.json"))
    for key in ["seed", "nStellar", "bands", "seconds", "backend", "stack"]:
        assert meta[key] == base[key], (j["name"], key)
    p = meta["spec"]
    assert abs(meta["bt"] - requested["bulgeLight"]) < 1e-5
    assert meta["nStellar"] == 8400
    assert meta["seed"] == j["params"]["seed"] and meta["backend"] == "webgpu"
    t = j["morphology"]
    disk = not t.startswith("E") and not t.startswith("I") and j["axis_ratio"] >= 0.5
    gz = j.get("gz", {})
    for key, value in requested["params"].items():
        assert p[key] == value, (j["name"], key)
    bar, arms, wind = (votes(j, q) for q in ("t03", "t11", "t10"))
    row = dict(
        name=j["name"],
        type=t,
        ref_sha256=j["sha256"],
        axis_ratio=j["axis_ratio"],
        gz=gz.get("id"),
        separation=gz.get("separation"),
        s4g=j.get("s4g"),
        preset=j["preset"],
        bar_vote=None if bar is None else bar[0],
        gz_bar=int(bar[0] >= 0.5) if disk and bar is not None else None,
        gz_arms=int(arms.argmax() + 1)
        if disk and arms is not None and arms.argmax() != 5
        else None,
        gz_pitch=wind @ [11, 20, 32] if disk and wind is not None else None,
        input_bar=p["bar"],
        input_arms=p["arms"],
        input_pitch=p["pitchDeg"] if p["arms"] else None,
        input_bt=meta["bt"],
        flocc=p["flocc"],
        scale=p["kpcPerUnit"],
        budget=p["nStellar"],
        inclination=j["inc"],
        actual_mass_bulge=p["bulge"],
        pitch_offset=p.get("pitchOffsetDeg"),
        raw_number=arms.tolist() if arms is not None else None,
        raw_winding=wind.tolist() if wind is not None else None,
    )
    for key, frame in zip(("ref", "before", "after"), read(d, i, j)):
        obs = measure(frame[1], j)
        row[key + "_bt"] = obs["bt"]
        row[key + "_rd"] = obs["rd"]
        row[key + "_a2"] = obs["bar"]
        row[key + "_bar"] = int(obs["bar"] >= 0.12) if disk else None
        row[key + "_strength"] = obs["strength"]
        row[key + "_arms"] = (
            obs["arms"] if disk and obs["strength"] >= 0.045 else 0 if disk else None
        )
        row[key + "_pitch"] = abs(obs["pitch"]) if row[key + "_arms"] else None
    for key in ("before", "after"):
        for prop in ("bar", "arms", "pitch"):
            target = row["gz_" + prop]
            value = row[key + "_" + prop]
            if prop == "arms":
                value = min(value, 5) if value else value
            row[key + "_gz_" + prop + "_ok"] = (
                None
                if target is None
                else int(
                    value is not None
                    and abs(value - target) <= (5 if prop == "pitch" else 0)
                )
            )
        for prop in ("bar", "arms", "pitch", "bt"):
            target = row["ref_" + prop]
            value = row[key + "_" + prop]
            if prop == "pitch" and (target == 38 or row["ref_strength"] < 0.06):
                target = None
            if prop == "arms" and not target:
                target = None
            row[key + "_" + prop + "_ok"] = (
                None
                if target is None
                else int(
                    value is not None
                    and abs(value - target)
                    <= dict(bar=0, arms=0, pitch=5, bt=0.1)[prop]
                )
            )
    return row


def report(d, out):
    out.mkdir(parents=True, exist_ok=True)
    jobs = json.load(open(d / "before/jobs.json"))
    requested = json.load(open(d / "after/jobs.json"))
    assert len(jobs) == len(requested)
    rows = [score(d, i, j, requested[i]) for i, j in enumerate(jobs)]
    with (out / "targets.csv").open("w") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    for prop in ("bar", "arms", "pitch", "bt"):
        valid = [r for r in rows if r["after_" + prop + "_ok"] is not None]
        print(
            prop,
            len(valid),
            *[
                sum(r[k + "_" + prop + "_ok"] for r in valid)
                for k in ("before", "after")
            ],
        )
    for prop in ("bar", "arms", "pitch"):
        valid = [r for r in rows if r["gz_" + prop] is not None]
        print("GZ", prop, len(valid))
        for k in ("gz", "ref", "before", "after"):
            v = [r[k + "_" + prop] for r in valid]
            if prop == "arms":
                v = [min(x, 5) for x in v]
            if prop == "pitch":
                hist = [
                    sum(x is not None and lo <= x < hi for x in v)
                    for lo, hi in [(0, 16), (16, 26), (26, 90)]
                ]
            else:
                hist = np.bincount([min(5, x) for x in v]).tolist()
            print(
                k,
                hist,
                sum(
                    x is not None
                    and abs(x - r["gz_" + prop]) <= (5 if prop == "pitch" else 0)
                    for x, r in zip(v, valid)
                ),
            )
    print(
        "B/T MAE",
        *[
            np.mean([abs(r[k + "_bt"] - r["ref_bt"]) for r in rows])
            for k in ("before", "after")
        ],
    )
    from stellar import deproject

    print("NGC7479 opposite pixel residual (1.5-3.5h)")
    for frame in read(d, PANEL[0], jobs[PANEL[0]]):
        z, _, r, _ = deproject(frame, jobs[PANEL[0]])
        ann = (abs(z) >= 1.5) & (abs(z) < 3.5)
        print(np.median(abs(r - r[::-1, ::-1])[ann]) / np.median(r[ann]))
    sheet(d, out / "comparison.jpg", jobs, PANEL, 364, 2)
    for i in range(0, len(jobs), 12):
        sheet(
            d,
            out / f"sheet-{1+i//12:02}.jpg",
            jobs,
            range(i, min(len(jobs), i + 12)),
            320,
            2,
        )


if __name__ == "__main__":
    report(*map(Path, sys.argv[1:]))
