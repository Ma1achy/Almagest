"""Print radial tables and save seven matched pairs. Arguments are real_q.json,
cinestill-800t directory, baseline and current fit-halation outputs, pair directory.
"""
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image
from halo_source import STEPS, excess_lab

labels, scans, baseline, current, out = map(Path, sys.argv[1:])
out.mkdir(exist_ok=True)
names = dict(sodium_hps="sodium", other_white_point="white-point", traffic_green="green-traffic",
             traffic_red="red-traffic", moon="moon", neon_other="neon", bulb_tungsten="tungsten")


def groups(folder):
    rows = json.loads(labels.read_text()) + json.loads((folder / "measurements.json").read_text())
    lookup = {(row["file"], *row["centre"]): row for row in rows}
    for label, pairs in json.loads((folder / "pairs.json").read_text()).items():
        unique = {}
        for a, xy, _, b, uv, _ in pairs:
            key = (a.replace("_", "-"), *xy)
            unique[key] = (lookup[a, *xy], lookup[b, *uv])
        yield label, list(unique.values())


def crop(directory, row):
    with Image.open(directory / row["file"].replace("_", "-") if directory == scans
                    else directory / row["file"]) as im:
        im = im.convert("RGB")
        im.thumbnail((3000, 3000))
        x, y = row["centre"]
        r = round(1.08 / row["px_mm"])
        tile = im.crop((x-r, y-r, x+r, y+r))
        return tile.resize((180, 180), Image.Resampling.LANCZOS)


def median(values):
    a = np.array(values, float)
    return f"{np.nanmedian(a):.4f}" if np.isfinite(a).any() else "—"


def stats(rows):
    for ring in zip(*(r["profile"] for r in rows)):
        rgb = np.array([r[1:] for r in ring if r[1] is not None])
        if not len(rgb):
            yield ["—"] * 4
            continue
        angles = [v[2] for ex in rgb if (v := excess_lab(ex)) is not None]
        hue = np.angle(np.mean(np.exp(1j*np.radians(angles))), deg=True) % 360 if angles else None
        yield [median(rgb[:, 0]), median(rgb @ [.2126, .7152, .0722]),
               "—" if hue is None else f"{hue:.1f}", median([g/r for r, g, b in rgb if r > .0001])]


old = dict(groups(baseline))
print("""## Labelled 800T scans and WebGPU

Each cell gives **scan / HEAD / MC3**. Radii are outer bin edges in mm from the
any-channel 245 contour. ΔR and ΔY are median linear sRGB excess above a
1.2–1.6 mm local surround. Hue is the circular mean CIELAB angle of positive
luminance excess normalised to Y = 0.18. G/R is the median per-source ratio
where ΔR exceeds 0.0001. Dashes indicate missing data. Hue near neutral and
ratios with weak red are unstable. The all-channel controls use a different
mask, hue definition and background. Five duplicate filename aliases removed.

Matching uses the MC2 log core radius and L* at 0.1 mm on the common
0.25×, 0.5×, 1× size grid and −6 to +6 EV in steps of three. Each render
version is matched independently. These are conditional comparisons.
The representative pair uses the scan nearest its class median core radius.
Each side covers 2.16 mm at 12 µm sampling before 3× enlargement.
""")
for label, pairs in groups(current):
    real, ours = zip(*pairs)
    previous = [b for a, b in old.get(label, [])]
    print(f"### {label} (n = {len(real)})\n")
    if label in names:
        m = np.median([a["core_mm"] for a in real])
        a, b = min(pairs, key=lambda pair: abs(pair[0]["core_mm"]-m))
        pair = Image.new("RGB", (360, 180))
        pair.paste(crop(scans, a))
        pair.paste(crop(current, b), (180, 0))
        pair.resize((1080, 540), Image.Resampling.LANCZOS).save(out / (names[label]+".png"))
        print(f"Pair uses {a['file']} at {a['centre']} and {b['file']}.\n")
    print("| mm | ΔR | ΔY | hue ° | G/R |\n|---:|---:|---:|---:|---:|")
    before = stats(previous) if previous else [["—"]*4]*len(STEPS)
    for r, a, b, c in zip(STEPS, stats(real), before, stats(ours)):
        print(f"| {r:g} | " + " | ".join(" / ".join(x) for x in zip(a, b, c)) + " |")
    print()
