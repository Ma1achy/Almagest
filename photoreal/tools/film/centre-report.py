"""Report the centre audit for the December real_q labels in original order.
Arguments: real_q.json, sweep results, bracket results, PNG output directory.
"""
import sys, json, collections
from pathlib import Path
import numpy as np
from PIL import Image

from halo_source import lab, excess_lab, M

labels, p, bracket, out = map(Path, sys.argv[1:5])
out.mkdir(exist_ok=True)
rows = list(
    {
        (a["file"].replace("_", "-"), *a["centre"]): dict(a, file=a["file"].replace("_", "-"))
        for a in json.loads(labels.read_text())
    }.values()
)
groups = collections.defaultdict(list)
test = collections.defaultdict(list)
train = []
samples = []
for i, a in enumerate(rows):
    groups[a["type"]].append(i)
    if "55636574371" in a["file"]:
        train.append(i)
    else:
        test[a["file"]].append(i)
    samples.append(json.loads((p / f"{i}.json").read_text()))


def table(h):
    print("\n| " + " | ".join(h) + " |\n|" + "---|" * len(h))


def line(*a):
    print("| " + " | ".join(map(str, a)) + " |")


def arr(ids, s, field):
    return np.array([samples[i][s][field] for i in ids])


def hue(v):
    if not np.isfinite(v).all() or M[1] @ v < 0.001:
        return None
    return excess_lab(v)


def labavg(a):
    a = [v for v in a if v is not None]
    if not a:
        return "—"
    L, c, h = np.array(a).T
    return "/".join(
        str(round(x))
        for x in (
            np.median(L),
            np.median(c),
            np.angle(np.mean(np.exp(1j * np.deg2rad(h))), deg=True) % 360,
        )
    )


def hueavg(a):
    return labavg(map(hue, a)).split("/")[-1]


def hprof(a):
    return [hueavg(v) for v in a.transpose(1, 0, 2)]


def ab(v):
    L, c, h = lab(np.maximum(0, v))
    return np.array([L, c * np.cos(np.radians(h)), c * np.sin(np.radians(h))])


def score(ids, s):
    a, b = [arr(ids, k, "centre")[:, :11] for k in ["real", s]]
    err = b - a
    diff = np.array([ab(v) - ab(u) for u, v in zip(a.reshape(-1, 3), b.reshape(-1, 3))])
    return [
        abs(err[:, :, 0]).mean(),
        abs(err @ M[1]).mean(),
        np.linalg.norm(diff, axis=1).mean(),
        *err.mean((0, 1)),
    ]


print("## Fixed-gain ablations\n")
print(
    "Per-scene mean error in eleven centre bins out to 0.60 mm. Each photograph gets one vote. ΔE76 is on positive parts of linear excess at actual brightness. Signed biases use all three channels including negative differences. Intervals are 2.5th and 97.5th percentiles of 2,000 resamples of the held-out photographs. They do not capture systematic errors in scale or inferred dose."
)
table(["Split", "Last stage", "R MAE", "Y MAE", "ΔE76", "R bias", "G bias", "B bias", "Y MAE interval"])
for label, split in [("Fit", [train]), ("Held out", list(test.values()))]:
    for s in ["direct", "base", "plate", "chem", "scan", "compressed", "grain"]:
        stats = np.array([score(ids, s) for ids in split])
        ci = np.percentile(
            np.random.default_rng(714).choice(stats[:, 1], (2000, len(stats))).mean(1), [2.5, 97.5]
        )
        line(
            label + " " + str(len(split)),
            s,
            *["%.4f" % v for v in stats.mean(0)],
            "%.4f–%.4f" % tuple(ci) if len(split) > 1 else "—",
        )
print("\n### Held-out Y MAE by class and stage")
st = ["direct", "base", "plate", "chem", "scan", "compressed", "grain"]
table(["Source", "n", *st])
for name, ids in groups.items():
    ids = [i for i in ids if i not in train]
    line(name, len(ids), *["%.4f" % score(ids, s)[1] for s in st])
print(
    "\n## From the source centre\n\nAll unique labels, including the fit photograph. Distances in mm. Y and red are signed linear sRGB excesses. Hue uses circular means over defined excesses, with Y ≥ 0.001 as a reporting floor. Grain and scene structure can dominate weak or low-chroma bins."
)
for axis, metric in [
    ("centre", "Hue °"),
    ("centre", "Y"),
    ("centre", "Red"),
    ("edge", "Hue °"),
    ("edge", "Y"),
    ("edge", "Red"),
]:
    print("\n### " + metric + " from " + ("centre" if axis == "centre" else "clipped edge"))
    table(
        [
            "Source",
            "n",
            "Frame",
            ".0125",
            ".0375",
            ".0625",
            ".0875",
            ".125",
            ".175",
            ".225",
            ".275",
            ".35",
            ".45",
            ".55",
        ]
    )
    for name, ids in groups.items():
        for s in ["real", "grain"]:
            a = arr(ids, s, axis)[:, :11]
            val = (
                hprof(a)
                if metric == "Hue °"
                else ["%.3f" % x for x in np.nanmedian(a @ M[1] if metric == "Y" else a[:, :, 0], 0)]
            )
            line(name, len(ids), s, *val)
print(
    "\n## CIELAB by distance from clipped edge\n\nRaw L*/C*/h° uses mean ring colour. Excess C*/h° uses background subtraction, scales to Y 0.18 and clamps negative RGB only for colour. Medians for lightness and chroma, circular means for hue. The comparison uses each image’s own 245 mask and the same centre-based background on both sides."
)
table(["Class", "Frame", "Raw .10", "Raw .25", "Raw .50", "Excess .10", "Excess .25", "Excess .50"])
ee = []
for name, ids in groups.items():
    for s in ["real", "grain"]:
        a = arr(ids, s, "ring")
        b = arr(ids, s, "bg")
        line(
            name,
            s,
            *[labavg(map(lab, v + b)) for v in a.transpose(1, 0, 2)],
            *["/".join(labavg(map(hue, v)).split("/")[-2:]) for v in a.transpose(1, 0, 2)],
        )
    aa, bb = [np.nanmedian(arr(ids, s, "edge")[:, 4:11, 0], 0) for s in ["real", "grain"]]
    ee.extend([abs(aa - bb).mean()] * len(ids))
print(
    "\nClass-size weighted seven-bin radial red MAE %.4f. Historical MC was 0.1602. The exposure, contour, background and sample selection changed, so this difference cannot be attributed to transport alone."
    % np.mean(ee)
)
print(
    "\n## Common bright-source bracket and individual comparisons\n\nEach PNG is a 3 mm square per half, 250 × 250 samples at 12 µm, enlarged 3×. Left is the scan. Right is the +8 EV test with grain, the same bracket for all five. Additional rows cover both other traffic lights. The isolated rendering has no reconstructed scene outside the emitting silhouette."
)
table(
    [
        "PNG or label",
        "Scan and centre",
        "Frame",
        "Edge .10 C/h",
        "Edge .25 C/h",
        "Edge .50 C/h",
        "Y .25",
        "Red .25",
    ]
)
for i, slug in [
    (12, "sodium"),
    (2, "white-point"),
    (9, "green-traffic"),
    (14, "moon"),
    (37, "neon"),
    (10, ""),
    (27, ""),
]:
    file = next(bracket.glob(f'{i}-*{("501-" if i in [9,10,27] else "")}8.json'))
    if slug:
        Image.open(file.with_suffix(".png")).resize((1500, 750), Image.Resampling.LANCZOS).save(
            out / (slug + ".png")
        )
    for s, info in [("scan", samples[i]["real"]), ("+8", json.loads(file.read_text()))]:
        a = np.array(info["ring"])
        line(
            slug or "green",
            rows[i]["file"] + " " + str(rows[i]["centre"]),
            s,
            *["/".join(labavg([hue(v)]).split("/")[-2:]) for v in a],
            "%.3f" % (a[1] @ M[1]),
            "%.3f" % a[1, 0],
        )
print(
    "\n### Brightness and lamp controls on one fixed green silhouette\n\nAbsolute centre annuli, C*/h° on excess. A pharmacy LED and a synthetic cyan LED are spectral alternatives only."
)
table(["Spectrum", "EV", ".125", ".225", ".35", ".55", "Core area px"])
for n in ["lica_LED_traffic_green_501", "lica_LED_green_520_pharmacy", "led_cyan_InGaN_505dom_synth"]:
    for ev in [3, 6, 8, 10, 12, 14]:
        a = json.loads((bracket / f"9-{n}-{ev}.json").read_text())
        line(
            n,
            ev,
            *["/".join(labavg([hue(np.array(a["centre"][j]))]).split("/")[-2:]) for j in [4, 6, 8, 10]],
            a["area"],
        )
