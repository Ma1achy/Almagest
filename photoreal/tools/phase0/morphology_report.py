"""Read paired WebGPU optics captures, with the original aperture in all columns."""
import csv
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

from metrics import stretch
from match import BANDS, PRIOR, atmosphere, point_width, mad
from morphology import measure, reference, votes

PANEL = [1, 99, 76, 91, 48, 58, 80, 81, 10, 30, 7, 20]
LABELS = ["Legacy", "Round 11", "Round 12"]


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


def matched_profiles(frames, j, seeing):
    """Keep the historical detection aperture intact. Compare structure
    and absolute r surface brightness at a common atmospheric resolution."""
    n = j["size"]
    scale = j["scale"]
    y, x = np.indices((n, n)) - (n - 1) / 2
    sky = np.hypot(x, y) > 0.46 * n
    uv = (x + 1j * y) * np.exp(-1j * np.deg2rad(j["pa"]))
    h = 0.55 * j["params"]["kpcPerUnit"] / j["kpc_px"]
    radius = np.hypot(uv.real, uv.imag / max(0.2, j["axis_ratio"])) / h
    width, stars = point_width(frames[0][1], sky, scale, PRIOR[1])
    model = seeing * (BANDS[1] / 0.55) ** -0.2
    target = 1.05 * max(width, model)
    row = dict(
        psf_stars=stars, legacy_fwhm=width, model_fwhm=model, matched_fwhm=target
    )
    for key, frame, psf in zip(
        ("ref", "before", "after"), frames, (width, model, model)
    ):
        kernel = (target ** (5 / 3) - psf ** (5 / 3)) ** 0.6 / scale
        f = atmosphere(frame[1].astype(float), kernel)
        f -= np.median(f[sky])
        for label, r in zip(("core", "h1", "h2", "h3"), (0.1, 1, 2, 3)):
            intensity = np.median(f[abs(radius - r) < 0.1]) / scale**2
            row[f"{key}_mu_{label}"] = (
                22.5 - 2.5 * np.log10(intensity) if intensity > 0 else None
            )
        # Outer small-scale structure above the field floor. Use a
        # robust scale to limit isolated foreground contamination.
        outer = (radius >= 2) & (radius < 3.4)
        detail = f - gaussian_filter(f, 0.13 * h)
        signal = np.sqrt(max(0, mad(detail[outer]) ** 2 - mad(detail[sky]) ** 2))
        level = np.median(f[outer])
        row[key + "_detail"] = signal / level if level > 0 else None
        # Tangential contrast over 0.12h at the bright half of each ring.
        # Use the same sky difference statistic to estimate a noise floor.
        theta = np.arange(360) * np.pi / 180
        q = max(0.2, j["axis_ratio"])
        rotation = np.exp(1j * np.deg2rad(j["pa"]))
        rings = np.arange(2, 3.41, 0.1)[:, None]

        def sample(offset):
            angle = theta + offset / rings
            xy = h * rings * (np.cos(angle) + 1j * q * np.sin(angle)) * rotation
            mid = (n - 1) / 2
            return map_coordinates(f, [mid + xy.imag, mid + xy.real], order=1)

        ring = sample(0)
        difference = abs(sample(0.06) - sample(-0.06))
        median = np.median(ring, axis=1)
        lag = max(1, round(0.12 * h))
        background = sky & np.roll(sky, lag, axis=1)
        noise = np.percentile(abs(f - np.roll(f, lag, axis=1))[background], 80)
        edges = [
            np.sqrt(max(0, np.percentile(delta[values >= m], 80) ** 2 - noise**2)) / m
            for delta, values, m in zip(difference, ring, median)
            if m > 0
        ]
        row[key + "_edge"] = np.median(edges) if edges else None
        # Divide within narrow annuli to suppress radial gradients.
        contrast = []
        for r in np.arange(2, 3.5, 0.125):
            lo, hi = np.percentile(f[abs(radius - r) < 0.0625], [25, 75])
            if lo > 0:
                contrast.append(hi / lo)
        row[key + "_contrast"] = np.median(contrast) if contrast else None
    return row


def score(d, i, j, requested):
    meta = json.load(open(d / "after" / f"{i}-1.json"))
    base = json.load(open(d / "before" / f"{i}-1.json"))
    for key in ["seed", "nStellar", "bands", "seconds", "backend", "stack", "seeing"]:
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
        source=j.get("source"),
        seed=meta["seed"],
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
        input_width=p.get("barWidth"),
        input_break=p.get("discBreak"),
        input_break_radius=p.get("discBreakRadius"),
        input_m1=p.get("lopsidedM1"),
        bar_kpc=p["barLen"] * p["kpcPerUnit"] if p["bar"] else None,
        stellar_mass=meta["mass"],
        luminosity=p["intrinsicLum1e6LsunR"],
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
    frames = read(d, i, j)
    row.update(matched_profiles(frames, j, meta["seeing"]))
    for key, frame in zip(("ref", "before", "after"), frames):
        obs = measure(frame[1], j)
        if key == "ref":
            row["ref_r25"] = obs["r25"]
        for field in (
            "ellipticity",
            "bar_contrast",
            "slope_change",
            "break_h",
            "asymmetry",
        ):
            row[key + "_" + field] = obs[field]
        row[key + "_length_h"] = obs["coherent_h"]
        row[key + "_length_rd"] = (
            obs["coherent_h"] / obs["rd"] if obs["coherent_h"] else None
        )
        row[key + "_length_r25"] = (
            obs["coherent_h"] / row["ref_r25"]
            if row["ref_r25"] and obs["coherent_h"]
            else None
        )
        row[key + "_bt"] = obs["bt"]
        row[key + "_rd"] = obs["rd"]
        row[key + "_a2"] = obs["bar"]
        row[key + "_extent_kpc"] = (
            obs["extent"] * j["params"]["kpcPerUnit"] if obs["bar"] >= 0.12 else None
        )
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
    jobs = json.load(open(d / "jobs.json"))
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
    print(
        "r PSF with field stars", sum(r["psf_stars"] > 0 for r in rows), "/", len(rows)
    )
    for field in ("mu_core", "mu_h1", "mu_h2", "mu_h3", "contrast", "detail", "edge"):
        valid = [
            r
            for r in rows
            if r["ref_bar"] is not None
            and all(r[k + "_" + field] is not None for k in ("ref", "before", "after"))
        ]
        a = np.array(
            [[r[k + "_" + field] for r in valid] for k in ("ref", "before", "after")]
        )
        print(
            field,
            len(valid),
            "medians",
            np.median(a, axis=1),
            "median absolute errors",
            np.median(abs(a[1:] - a[0]), axis=1),
        )
    for field in (
        "length_h",
        "length_rd",
        "length_r25",
        "ellipticity",
        "bar_contrast",
        "a2",
        "asymmetry",
        "slope_change",
    ):
        sample = [
            r
            for r in rows
            if (
                r["ref_bar"] is not None
                if field in ("asymmetry", "slope_change")
                else r["gz_bar"] == 1
            )
        ]
        keys = ("ref", "before", "after")
        a = np.array(
            [
                [r[k + "_" + field] for k in keys]
                for r in sample
                if all(r[k + "_" + field] is not None for k in keys)
            ]
        ).T
        if a.size:
            print(
                field,
                a.shape[1],
                "p10/50/90",
                np.percentile(a, [10, 50, 90], axis=1).T.round(3),
                "median absolute errors",
                np.median(abs(a[1:] - a[0]), axis=1),
            )
            if field == "slope_change":
                print("I/II/III", [[sum(x == 0), sum(x > 0), sum(x < 0)] for x in a])
                print("break agreement", (np.sign(a[1:]) == np.sign(a[0])).sum(1))
    if jobs[PANEL[0]]["name"] == "NGC7479":
        from stellar import deproject

        print("NGC7479 opposite pixel residual (1.5-3.5h)")
        for frame in read(d, PANEL[0], jobs[PANEL[0]]):
            z, _, r, _ = deproject(frame, jobs[PANEL[0]])
            ann = (abs(z) >= 1.5) & (abs(z) < 3.5)
            print(np.median(abs(r - r[::-1, ::-1])[ann]) / np.median(r[ann]))
        panel = PANEL
    else:
        panel = range(12)
    sheet(d, out / "comparison.jpg", jobs, panel, 364, 2)
    sheet(d, out / "all.jpg", jobs, range(len(jobs)), 224, 3)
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
