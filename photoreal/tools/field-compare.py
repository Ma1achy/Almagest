"""Compare field-render.ts linear images with X10 segmented/fields arrays.
Usage: python3 tools/field-compare.py REFERENCE_FIELDS OUTPUT [RAW_DIR]
"""

from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter
from scipy.special import gammaincinv
from scipy.spatial.distance import pdist
from PIL import Image, ImageDraw, ImageFont

root, out = map(Path, sys.argv[1:3])
raw = Path(sys.argv[3] if len(sys.argv) > 3 else "/tmp")
rng = np.random.default_rng(410)
pitch = 0.03


def mag(f):
    return 22.5 - 2.5 * np.log10(np.maximum(1.0e-10, f))


def rms(a):
    x = a[::5, ::5]
    return np.median(abs(x - np.median(x))) * 1.4826


def library(psf):
    # Circular Sersic templates, PSF-convolved in pixel space.
    y, x = np.mgrid[-30:31, -30:31]
    r = np.hypot(x, y)
    apertures = np.arange(2, 19, 2)
    masks = np.stack([r <= a for a in apertures])
    basis = []
    for n in [0.65, 1, 1.8, 3.8]:
        for re in np.geomspace(0.035, 0.7, 24):
            profile = np.exp(
                -gammaincinv(2 * n, 0.5) * (np.maximum(0.35, r) * pitch / re) ** (1 / n)
            )
            blur = gaussian_filter(profile, psf)
            f = (masks * blur).sum(axis=(1, 2))
            basis.append((n, re, f / f[-1]))
    return (
        masks[:, 12:-12, 12:-12],
        np.array([b[:2] for b in basis]),
        np.stack([b[2] for b in basis]),
    )


def measure(img, psf, name):
    masks, params, models = library(psf)
    det = gaussian_filter(img[:, :, 1], 2)
    peaks = (det == maximum_filter(det, 11)) & (det > 5 * rms(det))
    rows = []
    for y, x in np.argwhere(peaks):
        a = img[y - 18 : y + 19, x - 18 : x + 19]
        if a.shape != (37, 37, 3):
            continue
        a = a - np.median(a[~masks[-1]], axis=0)
        f = a[masks[-2]].sum(axis=0)
        m = mag(f[1])
        if m > 28.5 or f[0] <= 0:
            continue
        curve = (masks * a[:, :, 1]).sum(axis=(1, 2))
        k = np.argmin(
            np.sum(((curve / curve[-1] - models) / np.arange(1, 10)) ** 2, axis=1)
        )
        n, re = params[k]
        rows.append([x, y, m, m - mag(f[0]), re, n])
    a = np.array(rows)
    np.savetxt(
        out / (name + ".csv"),
        a,
        fmt="%.5f",
        delimiter=",",
        header="x,y,m,green-red,re_arcsec,n",
    )
    print(name, len(a))
    for lo in [21.5, 23.5, 24.5, 25.5, 26.5, 27.5]:
        b = a[(a[:, 2] >= lo) & (a[:, 2] < lo + (2 if lo == 21.5 else 1))]
        if len(b):
            print(
                lo,
                len(b),
                np.percentile(b[:, 3:5], [16, 50, 84], axis=0).T.round(3).tolist(),
            )
    bright = a[a[:, 2] < 26.5]
    print("n<26.5", np.unique(bright[:, 5], return_counts=True))
    # DD/RR-1 with analytic square-window edge correction.
    sides = (len(img) - 36) * pitch
    t = np.array([0.6, 1.5, 3, 6, 12]) / sides
    rr = np.diff(np.pi * t**2 - 8 * t**3 / 3 + t**4 / 2) * len(a) * (len(a) - 1) / 2
    print(
        "w", np.round(np.histogram(pdist(a[:, :2]) * pitch, t * sides)[0] / rr - 1, 3)
    )


for name, n, bands, scale, psf, credit in [
    (
        "xdf",
        2560,
        ["xdf_hst_F814W", "xdf_hst_F606W", "xdf_hst_F435W"],
        10 ** (0.4 * (22.5 - np.array([25.937, 26.489, 25.652]))),
        1.35,
        "HUDF / XDF   NASA, ESA, G. Illingworth, D. Magee and the XDF team, MAST at STScI",
    ),
    (
        "jades",
        1536,
        ["jades_f200w", "jades_f150w", "jades_f115w"],
        1.0e6 * (pitch / 206265) ** 2 / 3.631e-6,
        0.85,
        "JADES DR2   NASA, ESA, CSA, JADES collaboration, MAST at STScI",
    ),
]:
    data = np.stack([np.load(root / (b + ".npy")) for b in bands], axis=2).astype("f")
    data *= scale
    sim = (
        np.fromfile(raw / (name + ".raw"), dtype="f").reshape(n, n, 4)[:, :, :3].copy()
    )
    # Equalise depth at the detection filter scale, including drizzle correlations.
    for c in range(3):
        real = data[:, :, c]
        real -= np.median(real)
        model = sim[:, :, c]
        model[:] = gaussian_filter(model, psf)
        model -= np.median(model)
        noise = rng.standard_normal(real.shape, dtype="f")
        target = rms(gaussian_filter(real, 2))
        sky = gaussian_filter(model, 2)[::5, ::5]
        white = gaussian_filter(noise, 2)[::5, ::5]
        low, high = 0, 2 * target / np.std(white)
        for _ in range(12):
            amp = (low + high) / 2
            test = sky + amp * white
            if 1.4826 * np.median(abs(test - np.median(test))) < target:
                low = amp
            else:
                high = amp
        model += amp * noise
        print(bands[c], target, rms(gaussian_filter(model, 2)))
    sheet = Image.new("RGB", (1830, 1030), "#11151a")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 23)
    for i, img in enumerate([data, sim]):
        measure(img, psf, name + ["-survey", "-model"][i])
        a = gaussian_filter(img, (1, 1, 0))
        y = np.maximum(1e-10, a.mean(axis=2, keepdims=True))
        rgb = a / y * np.arcsinh(y / 0.000032) / 4.8
        start = (n - 900) // 2
        tile = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype("uint8")).crop(
            (start, start, start + 900, start + 900)
        )
        sheet.paste(tile, (10 + 910 * i, 62))
        draw.text(
            (12 + 910 * i, 18),
            [
                name.upper()
                + "   /   "
                + ", ".join(b.split("_")[-1].upper() for b in bands),
                "Rosse   /   F606W-selected population",
            ][i],
            font=font,
        )
    draw.text(
        (12, 980),
        credit + "     |     27 arcsec    ·    30 mas/px    ·    shared asinh stretch",
        font=font,
    )
    sheet.save(out / (name + ".png"))
