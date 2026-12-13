"""Compare two capture.mjs directories on the same Legacy spiral subsample.

Use the listed gallery indices in order in jobs.json for prepare.py and both
captures. Pass the directory with prepare.py and exposures.py outputs first,
then the before and after capture directories. No per-frame display gains.
"""

from pathlib import Path
import csv
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

from replay import background, digest, frozen, match, observe, picture, source

INDICES = [9, 107, 84, 99, 56, 66, 88, 89, 18, 38, 15, 28]


# Paired exclusion for absolute outer r-z only. See cross_sky.py.
NORTH_Z_BIAS = {107, 84, 99, 66, 88, 89, 38}


def deproject(f, j):
    # Frozen jobs already convert the catalogue PA to the detector frame.
    # A moment-based PA can instead lock onto the bar in face-on fields.
    n = j["size"]
    h = 0.55 * j["params"]["kpcPerUnit"] / j["kpc_px"]
    y, x = np.indices((n, n)) - (n - 1) / 2
    z, r, g = gaussian_filter(f, (0, 0.055 * h, 0.055 * h))
    pa = np.deg2rad(j["pa"])
    uv = (x + 1j * y) * np.exp(-1j * pa)
    return (uv.real + 1j * uv.imag / j["axis_ratio"]) / h, z, r, g


def profile(f, j):
    plane, z, r, g = deproject(f, j)
    radius = abs(plane)
    mu, contrasts, colours, outer = [], [], [], []
    for t in np.arange(0.5, 3.6, 0.125):
        ann = abs(radius - t) < 0.0625
        mu.append(22.5 - 2.5 * np.log10(max(1e-9, np.median(r[ann]) / j["scale"] ** 2)))
        if t >= 1.5:
            lo, hi = np.percentile(r[ann], [25, 75])
            # Same r-selected quartiles for all bands. Exclude sky-dominated bins.
            a, b = [
                np.array([np.median(c[m]) for c in (g, r, z)])
                for m in (ann & (r >= hi), ann & (r <= lo))
            ]
            if np.all(b > 0) and np.all(a > 0):
                if t >= 2.25:  # beyond the 1.18 scene-unit barred preset
                    outer.append(a / b)
                if t <= 3:
                    contrasts.append(a / b)
                    colours.append(-2.5 * np.log10([a[0] / a[1], b[0] / b[1]]))
    # Opposite sectors cancel an ideal bisymmetric bar. The median
    # limits contamination by unrelated sources in the outer disc.
    disk = (radius >= 1.5) & (radius < 3.5)
    opposite = r[::-1, ::-1]
    asymmetry = np.median(abs(r[disk] - opposite[disk])) / max(1e-9, np.median(r[disk]))
    bright = r >= np.percentile(r, 99)
    return [
        *mu[::4],
        *np.median(contrasts, axis=0),
        *np.median(colours, axis=0),
        np.median((z - g)[bright] / (z + r + g)[bright]),
        *np.median(outer, axis=0),
        asymmetry,
    ]


def photometry(f, j):
    """Observed colours and aperture magnitudes. Region names are proxies."""
    plane, z, r, g = deproject(f, j)
    radius = abs(plane)
    regions = {"centre": radius < 0.5}
    if j["preset"] == "barred":
        # Infer the projected bar axis independently in each image.
        inner = (radius > 0.6) & (radius < 1.6)
        phase = np.exp(2j * np.angle(plane))
        angle = np.angle(np.sum(r[inner] * phase[inner]))
        aligned = (phase * np.exp(-1j * angle)).real
        regions["bar"] = inner & (aligned > 0.5)
        regions["cross"] = inner & (aligned < -0.5)
    for t in np.arange(0.5, 3.6, 0.5):
        ann = abs(radius - t) < 0.125
        regions[f"h{t}"] = ann
        if 1.5 <= t <= 3:
            lo, hi = np.percentile(r[ann], [25, 75])
            regions[f"bright{t}"] = ann & (r >= hi)
            regions[f"faint{t}"] = ann & (r <= lo)
    for name, mask in regions.items():
        # Median surface flux times area reduces foreground contamination.
        flux = np.array([np.median(c[mask]) for c in (g, r, z)]) * mask.sum()
        if np.all(flux > 0):
            mg, mr, mz = 22.5 - 2.5 * np.log10(flux)
            yield name, mr, mg - mr, mr - mz


def colour(f):
    _, r, g = gaussian_filter(f, (0, 2, 2))
    c = np.clip(-2.5 * np.log10(g.clip(1e-8) / r.clip(1e-8)), 0, 1)
    rgb = np.stack([c, 0.5 + 0.4 * (1 - abs(2 * c - 1)), 1 - c], axis=-1)
    sky = r[:8]
    rgb[r < 5 * 1.4826 * np.median(abs(sky - np.median(sky)))] = 0
    return Image.fromarray((255 * rgb).astype("uint8"))


def compare(folder, before, after):
    visits = [dict(np.load(folder / f"{b}.npz")) for b in "zrg"]
    jobs = frozen("gallery")
    sheets = [Image.new("RGB", (1050, len(INDICES) * 375)) for _ in range(2)]
    rows = []
    colours = []
    for i, idx in enumerate(INDICES):
        j = jobs[idx]
        real = np.load(folder / f"ref{i}.npy")
        assert digest(real) == j["sha256"]
        bg = background(folder, j)
        for mode in (0, 1):
            meta = j["captures"][mode]
            images = [real]
            for p in (before, after):
                images.append(
                    np.stack(
                        [
                            observe(
                                b,
                                visits[k],
                                meta["seconds"][k],
                                meta["stack"],
                                [meta["seed"], k],
                                j["scale"],
                            )
                            for k, b in enumerate(source(p, i, j, mode))
                        ]
                    )
                )
            frames = match(images, j, bg)
            for k, f in enumerate(frames):
                for name, mr, gr, rz in photometry(f, j):
                    if idx in NORTH_Z_BIAS and name in ("h3.0", "bright3.0", "faint3.0", "h3.5"):
                        rz = np.nan
                    colours.append((idx, mode, k, name, mr, gr, rz))
                rows.append([idx, mode, k, *profile(f, j)])
                if mode == 1:
                    for sheet, img in zip(sheets, [picture(f, j), colour(f)]):
                        x, y = k * 350, i * 375
                        sheet.paste(
                            img.resize((350, 350), Image.Resampling.LANCZOS),
                            (x, y + 25),
                        )
                        ImageDraw.Draw(sheet).text(
                            (x + 8, y + 5),
                            j["name"] + "   " + ["Legacy", "Before", "After"][k],
                            fill="white",
                        )
    with (after / "colours.csv").open("w", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["index", "mode", "column", "region", "r", "gr", "rz"])
        writer.writerows(colours)
    for sheet, name in zip(sheets, ["legacy", "gr"]):
        sheet.save(after / (name + ".png"))
    np.savetxt(
        after / "profiles.csv",
        rows,
        delimiter=",",
        fmt="%.5f",
        header="index,mode,column,mu0.5,mu1,mu1.5,mu2,mu2.5,mu3,mu3.5,g,r,z,arm_gr,inter_gr,bright_zg,outer_g,outer_r,outer_z,asymmetry_r",
    )
    data = np.array(rows).reshape(-1, 2, 3, len(rows[0]))[:, :, :, 3:]
    print(np.median(data, axis=0).round(3))
    radial_profiles(data, after)


def radial_profiles(data, after):
    # Salo et al. 2015 Table 7 (VizieR J/ApJS/219/4). The fitted exponential
    # components have different scale lengths. Use each system's outer h
    # and compare only slopes, never absolute optical and IR magnitudes.
    discs = {
        "NGC 1097": [(81.90, 20.813)],
        "NGC 4254": [(13.76, 18.837), (39.16, 19.520)],
    }
    x = np.arange(0.5, 3.6, 0.5)
    curves = {}
    for name, parts in discs.items():
        radius = x * parts[-1][0]
        light = sum(10 ** (-0.4 * mu) * np.exp(-radius / h) for h, mu in parts)
        curves[name] = -2.5 * np.log10(light / light[1])
    for col, name in enumerate(["Legacy", "Before", "After"]):
        mu = data[:, 1, col, :7]
        curves[name] = np.median(mu - mu[:, 1:2], axis=0)
    np.savetxt(
        after / "radial.csv",
        np.column_stack([x, *curves.values()]),
        delimiter=",",
        fmt="%.4f",
        header="R/h," + ",".join(curves),
    )


if __name__ == "__main__":
    compare(*map(Path, sys.argv[1:]))
