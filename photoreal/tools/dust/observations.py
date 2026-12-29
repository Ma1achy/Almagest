"""Append calibrated observation pairs to the original review sheets."""

import sys
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter

out, refs = map(Path, sys.argv[1:3])
bg = "#101723"


def stretch(a):
    a = np.nan_to_num(a.astype(float))
    a = np.maximum(0, a - np.percentile(a, 1, axis=(1, 2), keepdims=True))
    a = np.arcsinh(
        a / np.percentile(a, 99.9, axis=(1, 2), keepdims=True) * 10
    ) / np.arcsinh(10)
    return Image.fromarray(np.uint8(255 * np.clip(a.transpose(1, 2, 0), 0, 1)))


def ref(key, bands):
    return stretch(np.load(refs / "data" / (key + ".npy"))[bands])


def frame(im, width, height, cx=0.5, cy=0.5):
    x, y = cx * im.width, cy * im.height
    return im.crop(
        tuple(
            map(round, [x - width / 2, y - height / 2, x + width / 2, y + height / 2])
        )
    )


# Preserve the published field of view on decode.
m = Image.open(out / "m51.jpg")
m.draft("RGB", (3000, 2000))
hst = Image.open(out / "4013.jpg").rotate(37.4, Image.Resampling.BICUBIC)
ps = ref("ngc4565_ps1", [2, 1, 0]).rotate(43, Image.Resampling.BICUBIC)
jw = ref("m51_jwst_nircam", [2, 1, 0])
mw = np.array(Image.open(out / "mw.jpg"))


def inside(w, h, angle):
    y, x = np.indices((h, w)) + 0.5
    f = h / 2 / np.tan(np.deg2rad(angle / 2))
    u = np.arctan((x - w / 2) / f) / (2 * np.pi) + 0.5
    v = np.arctan2(y - h / 2, np.hypot(x - w / 2, f)) / np.pi + 0.5
    return Image.fromarray(
        np.stack(
            [
                map_coordinates(c, [v * mw.shape[0], u * mw.shape[1]], order=1)
                for c in mw.transpose(2, 0, 1)
            ],
            axis=2,
        )
    )


def pair(im, width, name, cx=0.5, cy=0.5):
    return im, width / im.width, name, cx, cy


edge = pair(
    hst,
    1.73 * 60 * 17000 / 206265,
    "NGC 4013   HST / WFPC2 • NASA, ESA & Hubble Heritage",
    0.62,
    0.437,
)
needle = pair(
    ps, ps.width * 0.25 * 11900 / 206265, "NGC 4565   Pan-STARRS gri", 0.5, 0.55
)
whirl = pair(m, 9.56 * 60 * 8580 / 206265, "M51   HST / ACS", 0.39, 0.48)
arm = pair(m, 9.56 * 60 * 8580 / 206265, "M51   HST / ACS", 0.52, 0.55)
core = pair(jw, jw.width * 0.0312 * 8580 / 206265, "M51   JWST / NIRCam • MAST")
cells = ["offoff", "offon", "onon"]
data = {c: json.loads((out / c / "metrics.json").read_text()) for c in cells}
states = {
    a["id"]: a["state"]
    for w in [512, 1920]
    for a in json.loads((out / "offon" / f"report{w}.json").read_text())["results"]
}


def render(name, cell):
    path = out / cell / name / "display.png"
    if not path.exists():
        path = out / cell / (name + ".png")
    return Image.open(path).convert("RGB")


def widthof(name):
    st = states[name]
    cam = st["camera"]
    scale = cam["baseScale256"] * min(cam["width"], cam["height"]) / 256 * cam["zoom"]
    return (
        cam["width"]
        / scale
        * data["offon"]["catalogues"][str(st["params"]["seed"])]["kpcPerUnit"]
    )


groups = {
    "six": [
        ("spiral_faceon", whirl, 14),
        ("spiral_edgeon", needle, 4.6),
        ("s5_towards_centre", None, 0),
        ("survey_hst", whirl, 14),
        ("survey_jwst", core, 1.3),
        ("s3_arm_segment", arm, 3),
    ],
    "close": [("base_i" + str(i), edge, 6.5) for i in (84, 87, 88)],
    "arms": [
        ("spiral_faceon", whirl, 14),
        ("s3_arm_segment", arm, 3),
        ("spiral_faceon", core, 1.3),
    ],
    "s5": [("s5_towards_centre", None, 0)],
    "edge_gas": [("edge_gas", edge, 4.6), ("spiral_edgeon", needle, 4.6)],
}


def annotate(im, at, label, sz=18):
    ImageDraw.Draw(im).text(
        at,
        label,
        font=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", sz),
        fill="#e5efff",
    )


def crop(im, f):
    return frame(im, im.width * f, im.height * f)


def compare(group, rows):
    original = Image.open(out / (group + ".png")).convert("RGB")
    w = original.width // 4
    h = int(w * 9 / 16) if group == "close" else w
    # Follow full frames with equal-width physical crops, so missing
    # sky at the edges of the observations cannot mimic dark regions.
    dy = h + 48
    result = Image.new(
        "RGB", (original.width, original.height + len(rows) * dy + 98), bg
    )
    result.paste(original)
    # Use the previous gas run in column one, including cameras
    # without a registered golden anchor.
    names = {
        "close": ["base_i84", "base_i87", "base_i88"],
        "arms": ["gz2_spiral", "spiral_faceon"],
        "six": [a[0] for a in rows],
        "s5": ["s5_towards_centre"],
        "edge_gas": ["edge_gas"],
    }
    prior = "onon" if group == "close" else "offon"
    for j, key in enumerate(names[group]):
        old = render(key, Path("..") / prior)
        yy = j * (h + 38)
        ImageDraw.Draw(result).rectangle((0, yy, w - 1, yy + 37), fill=bg)
        annotate(result, (10, yy + 8), f"R1   /   {prior}   /   {key}", 17)
        result.paste(old, (0, yy + 38))
    annotate(
        result,
        (14, original.height + 8),
        "Matched fields   /   physical widths in projection • independent exposures and passbands",
        22,
    )
    for j, (name, obs, span) in enumerate(rows):
        y = original.height + 48 + dy * j
        if obs:
            im, dx, title, cx, cy = obs
            span = min(span, widthof(name))
            real = frame(im, span / dx, span * h / w / dx, cx, cy)
            size = f"{span:.2f} kpc"
        else:
            angle = states[name]["camera"]["fovYDeg"]
            title = "Milky Way    ESO/S. Brunier"
            size = f"{angle:g}°"
            real = inside(w, h, angle)
        for i, cell in enumerate(cells):
            sim = render("s5_physical" if not obs and i == 0 else name, cell)
            if obs:
                seed = str(states[name]["params"]["seed"])
                dx = (
                    data[cell]["catalogues"][seed]["kpcPerUnit"]
                    / data["offon"]["catalogues"][seed]["kpcPerUnit"]
                )
                sim = crop(sim, min(1, span / widthof(name) / dx))
            annotate(
                result, (w * i + 8, y + 7), f"{cell}   /   {name}   /   {size}", 17
            )
            result.paste(sim.resize((w, h), Image.Resampling.LANCZOS), (i * w, y + 40))
        annotate(result, (w * 3 + 8, y + 7), title + "   /   " + size, 16)
        result.paste(real.resize((w, h), Image.Resampling.LANCZOS), (3 * w, y + 40))
    credits = (
        "M51 ACS • NASA, ESA, S. Beckwith (STScI) and The Hubble Heritage Team (STScI/AURA)     |     "
        if group in ["six", "arms"]
        else ""
    )
    annotate(
        result,
        (12, result.height - 35),
        credits + "Scale matched only, no photometric equivalence",
        16,
    )
    result.save(out / (group + ".png"))
    result.thumbnail((1160, 1600))
    result.save(out / (group + "-preview.jpg"), quality=92)


for group, rows in groups.items():
    compare(group, rows)
base = Image.open(out / "gas.png").convert("RGB")
h = base.height
img = Image.new("RGB", (base.width, h + 960), bg)
img.paste(base)
annotate(
    img,
    (20, h + 10),
    "Dust columns   /   11.6 kpc wide • convolved to the 18″ SPIRE beam at M51 (0.75 kpc)",
    21,
)
a = np.load(refs / "data/m51_z0mgs_dust.npy")[0, 29:91, 29:91]
obs = 10**a
values = json.loads((out / "structure.json").read_text())
for j, cell in enumerate(["offon", "onon", "M51"]):
    if j == 2:
        g = obs
        label = "M51  •  z0MGS / Herschel"
    else:
        plane = np.fromfile(out / cell / "spiral_faceon.f32", "<f4").reshape(512, 512)
        step = widthof("spiral_faceon") / 512
        step *= (
            data[cell]["catalogues"]["628"]["kpcPerUnit"]
            / data["offon"]["catalogues"]["628"]["kpcPerUnit"]
        )
        g = map_coordinates(
            gaussian_filter(plane, 18 * 8580 / 206265 / (2.355 * step)),
            255.5 + (np.indices((62, 62)) - 30.5) * 4.5 * 8580 / 206265 / step,
            order=1,
        )
        label = cell + "  •  628"
    scaled = np.clip((np.log10(g / np.median(g)) + 1) / 2, 0, 1)
    x = j * 504 + 20
    img.paste(
        Image.fromarray(np.uint8(scaled * 255)).resize(
            (460, 460), Image.Resampling.BILINEAR
        ),
        (x, h + 85),
    )
    annotate(img, (x, h + 52), label, 19)
    row = values["M51" if j == 2 else "R2" + cell]["matched"]
    shape = list(row["shape"].values())[0]
    annotate(
        img,
        (x, h + 559),
        f"σ ln N   {row['sigmaLn']:.3f}      Power slope   {row['slope']:.2f}",
        18,
    )
    annotate(
        img,
        (x, h + 590),
        f"Filaments   {shape['filament']:.1%}      Blobs   {shape['blob']:.1%}",
        18,
    )
    draw = ImageDraw.Draw(img)
    for k in [0, 1]:
        left = x + 225 * k
        if k == 0:
            xx = np.array(row["edges"][:-1])
            yy = np.array(row["pdf"])
            pts = [
                (left + 102 + 60 * u, h + 857 - 120 * v)
                for u, v in zip(xx, yy)
                if abs(u) < 1.65
            ]
        else:
            yy = np.array(row["power"][1:16])
            pts = [
                (left + 5 + 156 * np.log10(u), h + 655 - 26 * np.log10(v / max(yy)))
                for u, v in enumerate(yy, 1)
            ]
        draw.line(
            [(left, h + 647), (left, h + 857), (left + 204, h + 857)],
            fill="#53677c",
            width=2,
        )
        draw.line(pts, fill=["#90d9f7", "#ffb35c"][k], width=3)
        annotate(
            img,
            (left, h + 866),
            ["PDF  /  ln(N / ring mean)", "log P  /  log k"][k],
            15,
        )
annotate(
    img,
    (20, h + 915),
    "Map stretch   0.1–10 × image median    |    Same sampling and PSF approximation • dust surface density versus optical depth",
    17,
)
img.save(out / "gas.png")
img.thumbnail((850, 1600))
img.save(out / "gas-preview.jpg", quality=93)
