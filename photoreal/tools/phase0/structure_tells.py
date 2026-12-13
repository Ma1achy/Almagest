"""Local r-band structure on the fixed Legacy apertures."""
import csv
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.signal import find_peaks

from morphology import measure, reference, votes, secondary


def geometry(j):
    return (j["size"] - 1) / 2, 0.55 * j["params"]["kpcPerUnit"] / j["kpc_px"]


def profiles(image, j):
    c, h = geometry(j)
    y, x = np.indices(image.shape) - c
    f = gaussian_filter(
        image.astype(float) - np.median(image[np.hypot(x, y) > 0.92 * c]),
        max(0.9, 0.06 * h),
    )
    angle = np.arange(180) * np.pi / 90
    ray = (
        h
        * (np.cos(angle) + 1j * j["axis_ratio"] * np.sin(angle))
        * np.exp(1j * np.radians(j["pa"]))
    )

    def polar(r):
        z = r[:, None] * ray
        return map_coordinates(f, [c + z.imag, c + z.real], order=1)

    obs = measure(image, j)
    length = obs["coherent_h"]
    out = dict(length=length, length_rd=length / obs["rd"] if length else None)
    # Independent angular maxima, searched within +/-60 deg of either end.
    tip = length or obs["extent"] / 0.55
    sector = polar(np.linspace(0.93, 1.22, 8) * tip).mean(0)
    sector = gaussian_filter(sector, 3, mode="wrap")
    offsets = np.arange(-30, 31)
    ends = (round(obs["angle"] / 2) + np.array([[0], [90]]) + offsets) % 180
    light = sector[ends]
    out["bend_deg"] = abs(np.diff(offsets[light.argmax(1)])[0]) * 2
    out["end_ratio"] = light.max(1).min() / max(light.max(), 1e-9)
    # Link adjacent annular ridges, one-to-one, closest first. A gap
    # ends a segment. Use the same fractional prominence for all images.
    radii = np.geomspace(1.45, 3.4, 28)
    rings = polar(radii)
    tracks = []
    active = {}
    for i, row in enumerate(rings):
        med = max(1e-8, np.median(row))
        v = gaussian_filter(np.clip(row / med, 0, 3), 2, mode="wrap")
        peaks = find_peaks(np.tile(v, 3), height=1.12, prominence=0.23)[0]
        peaks = set(peaks[(peaks >= 180) & (peaks < 360)] - 180)
        new = {}
        for gap, a, b in sorted(
            (abs((a - b + 90) % 180 - 90), a, b) for a in active for b in peaks
        ):
            if gap <= 10 and a in active and b in peaks:
                new[b] = active.pop(a)
                new[b].append((i, b))
                peaks.remove(b)
        for b in peaks:
            new[b] = [(i, b)]
            tracks.append(new[b])
        active = new
    lengths, scatter = [], []
    for track in tracks:
        if len(track) < 5:
            continue
        indices, theta = np.array(track).T
        r = radii[indices]
        t = np.unwrap(angle[theta])
        lengths.append(np.hypot(np.diff(r), r[1:] * np.diff(t)).sum())
        pitch = np.degrees(np.arctan2(np.log(r[3:] / r[:-3]), abs(t[3:] - t[:-3])))
        scatter.append(np.std(pitch))
    out.update(
        segment50=np.median(lengths) if lengths else None,
        segment90=np.percentile(lengths, 90) if lengths else None,
        pitch_sd=np.median(scatter) if scatter else None,
        contrast=np.median(
            np.percentile(rings, 90, axis=1) / np.maximum(np.median(rings, 1), 1e-8)
        ),
    )
    return out


def cores(image, j):
    c, h = geometry(j)
    f = gaussian_filter(image.astype(float) - np.median(image), max(1.4, 0.08 * h))
    y, x = np.indices(f.shape) - c
    r = np.hypot(x, y) / h
    candidate = secondary(image, h)
    primary = f[r < 0.35].max()
    return dict(
        separation=abs(candidate[0]) if candidate else 0,
        envelope=np.sqrt(((f > 0.04 * primary) & (r < 4)).sum() / np.pi) / h,
    )


def report(d, out):
    rows = []
    for i, j in enumerate(json.load(open(d / "jobs.json"))):
        disc = j["axis_ratio"] >= 0.5 and not j["morphology"].startswith(("E", "I"))
        merger = j["id"].startswith("gz_mergers")
        if not (disc or merger):
            continue
        bar = votes(j, "t03")
        for label in ["ref", "before", "after"]:
            file = d / label / f"{i}-1.bin"
            image = (
                reference(d, i, j)[1]
                if label == "ref"
                else np.fromfile(file, "<f4").reshape(3, j["size"], j["size"])[1]
            )
            rows.append(
                dict(
                    name=j["name"],
                    seed=j["params"]["seed"],
                    frame=label,
                    bar=disc and bar is not None and bar[0] >= 0.5,
                    spiral=disc and "S0" not in j["morphology"],
                    merger=merger,
                    **profiles(image, j),
                    **cores(image, j),
                )
            )
    with open(out, "w") as f:
        w = csv.DictWriter(f, fieldnames=rows[0], lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    for key, group in [
        ("bar", "length_rd bend_deg end_ratio"),
        ("spiral", "segment50 segment90 pitch_sd contrast"),
        ("merger", "separation envelope"),
    ]:
        for name in group.split():
            if not any(r[key] for r in rows):
                continue
            print(name, end=" ")
            for label in ["ref", "before", "after"]:
                a = [
                    r[name]
                    for r in rows
                    if r[key] and r["frame"] == label and r[name] is not None
                ]
                if a:
                    print(len(a), np.round(np.percentile(a, [10, 50, 90]), 3), end=" ")
            # Keep incomplete detections in the marginal distributions.
            # Pair errors only where all three frames have a measurement.
            values = {}
            for row in rows:
                if row[key] and row[name] is not None:
                    values.setdefault(row["name"], []).append(row[name])
            triples = np.array([v for v in values.values() if len(v) == 3])
            if len(triples):
                errors = abs(triples[:, 1:] - triples[:, :1])
                print(
                    "paired",
                    len(triples),
                    "median absolute errors",
                    np.median(errors, axis=0).round(3),
                )
            else:
                print("no complete triplets")


if __name__ == "__main__":
    report(*map(Path, sys.argv[1:]))
