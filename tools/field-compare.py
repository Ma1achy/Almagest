"""Compare field-render.ts linear images with X10 segmented/fields arrays.
Usage: python3 tools/field-compare.py REFERENCE_FIELDS OUTPUT [RAW_DIR]
"""

from pathlib import Path
from field_sky import blank_sky, rms, stretch, subtract_sky
import sys, json, tempfile
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter
from scipy.special import gammaincinv
from scipy.spatial.distance import pdist
from PIL import Image, ImageDraw, ImageFont

root, out = map(Path, sys.argv[1:3])
raw = Path(sys.argv[3] if len(sys.argv) > 3 else tempfile.gettempdir())
rng = np.random.default_rng(410)
pitch = 0.03


def background(img, a, pixels, blank):
    # Aperture variance includes covariance and residual confusion.
    y, x = np.mgrid[-6:7, -6:7]
    aperture = np.hypot(x, y) <= 0.175 / pitch
    tiles = np.lib.stride_tricks.sliding_window_view(img, (13, 13), axis=(0, 1))[
        ::7, ::7
    ]
    sums = tiles[..., aperture].sum(axis=3)[blank[6:-6:7, 6:-6:7]]
    print(
        "aperture pixels",
        aperture.sum(),
        "std",
        (sums.std(0, dtype=float) * 1e6).round(2),
    )
    for size in (900, len(img)):
        start = (len(img) - size) // 2
        cut = np.s_[start : start + size, start : start + size]
        mask = blank[cut]
        print("background", size, mask.sum())
        for tag, frame in [("raw", img), ("blur", a), ("display", pixels)]:
            x = frame[cut][mask].astype(float)
            if tag != "display":
                x *= 1e6
            std = x.std(0)
            print(
                tag,
                "mean",
                x.mean(0).round(3),
                "std",
                std.round(3),
                "ratio",
                (std / std[1]).round(3),
                "rms",
                np.sqrt((x * x).mean(0)).round(3),
            )
        lum = x @ [0.2126, 0.7152, 0.0722]
        print(
            "black",
            np.percentile(lum, [5, 16, 25, 50, 84]).round(3),
            "zero",
            np.mean(lum == 0).round(4),
        )
        chroma = x.max(1) - x.min(1)
        print(
            "chroma",
            np.percentile(chroma, [16, 50, 84, 95]),
            "red excess",
            np.percentile(x[:, 0] - x[:, 1:].mean(1), [16, 50, 84, 95]),
            "red dominant",
            np.mean(x[:, 0] > x[:, 1:].max(1)).round(4),
        )


def power(a):
    # Hann-windowed periodograms of quiet 32px tiles. Reject objects
    # using the low-frequency variance, before measuring small scales.
    tiles = (
        a.reshape(len(a) // 32, 32, -1, 32).transpose(0, 2, 1, 3).reshape(-1, 32, 32)
    )
    tiles = tiles - tiles.mean((1, 2), keepdims=True)
    window = np.outer(np.hanning(32), np.hanning(32))
    ps = abs(np.fft.rfft2(tiles * window)) ** 2 / (window**2).sum()
    r = np.hypot(np.fft.fftfreq(32)[:, None], np.fft.rfftfreq(32))
    score = ps[:, r < 0.125].mean(1)
    mean = ps[score < np.median(score)].mean(0)
    return np.array([mean[(r >= i / 16) & (r < (i + 1) / 16)].mean() for i in range(8)])


def mag(f):
    return 22.5 - 2.5 * np.log10(np.maximum(1.0e-10, f))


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
    u, v = np.mgrid[-18:19, -18:19]
    window = np.exp(-(u * u + v * v) / 128)
    moments = np.stack([u * u, u * v, v * v]) * window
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
        # Fixed-window apparent q, including PSF and neighbouring light.
        xx, xy, yy = (moments * a[:, :, 1]).sum((1, 2))
        minor, major = np.linalg.eigvalsh([[xx, xy], [xy, yy]])
        q = np.sqrt(minor / major) if minor > 0 else np.nan
        blue = mag(f[2]) - m if f[2] > 0 else np.nan
        rows.append([x, y, m, m - mag(f[0]), re, n, q, blue])
    a = np.array(rows)
    np.savetxt(
        out / (name + ".csv"),
        a,
        fmt="%.5f",
        delimiter=",",
        header="x,y,m,green-red,re_arcsec,n,q,blue-green",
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
    print("extended bright", (bright[:, 4] >= 0.3).sum())
    print("n<26.5", np.unique(bright[:, 5], return_counts=True))
    print("q bright", np.nanpercentile(bright[:, 6], [16, 50, 84]).round(3))
    valid = bright[np.isfinite(bright[:, 7])]
    print(
        "colour-colour bright",
        len(valid),
        np.percentile(valid[:, [7, 3]], [16, 50, 84], axis=0).round(3),
        "corr",
        round(np.corrcoef(valid[:, 7], valid[:, 3])[0, 1], 3),
    )
    from scipy.spatial import cKDTree

    pairs = cKDTree(a[:, :2] * pitch)
    print(
        "fraction with neighbour 0.6-1.5 arcsec",
        np.mean(
            [
                len(i) > len(j)
                for i, j in zip(
                    pairs.query_ball_tree(pairs, 1.5), pairs.query_ball_tree(pairs, 0.6)
                )
            ]
        ),
    )
    # DD/RR-1 with analytic square-window edge correction.
    sides = (len(img) - 36) * pitch
    t = np.array([0.6, 1.5, 3, 6, 12]) / sides
    rr = (
        np.diff(np.pi * t**2 - 8 * t**3 / 3 + t**4 / 2)
        * len(a)
        * (len(a) - 1)
        / 2
    )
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
        print("survey median", np.median(real))
        real -= np.median(real)
        model = sim[:, :, c]
        model[:] = gaussian_filter(model, psf)
        noise = rng.standard_normal(real.shape, dtype="f")
        # Effective drop footprint after stacking dithered exposures.
        # ACS XDF used a point kernel (pixfrac zero, Illingworth §3.2.2).
        if name == "jades":
            noise = gaussian_filter(noise, 0.52)

        # Infer local inverse variance from robust first differences.
        # Scale a fresh realization, never copy sky pixels or phases.
        def scatter(a):
            t = a.reshape(n // 128, 128, -1, 128)
            return np.median(abs(np.diff(t, axis=3)), axis=(1, 3))

        sigma = scatter(real) / scatter(noise)
        model += noise * np.repeat(np.repeat(sigma, 128, axis=0), 128, axis=1)
        # Fit the remaining large-scale sky variance independently.
        noise = gaussian_filter(rng.standard_normal(real.shape, dtype="f"), 6)
        target = rms(gaussian_filter(real, 2))
        sky = gaussian_filter(model, 2)[::5, ::5]
        smooth_noise = gaussian_filter(noise, 2)[::5, ::5]
        low, high = 0, 2 * target / np.std(smooth_noise)
        for _ in range(12):
            amp = (low + high) / 2
            test = sky + amp * smooth_noise
            if 1.4826 * np.median(abs(test - np.median(test))) < target:
                low = amp
            else:
                high = amp
        model += amp * noise
        # Apply the same global sky estimate to both completed mosaics.
        model -= np.median(model)
        print(bands[c], target, rms(gaussian_filter(model, 2)))
        for tag, image in [("survey", real), ("model", model)]:
            print(tag, "PSD (1e-10 nMgy^2)", (power(image) * 1e10).round(3))
    # The bundled fit is generated by field-population.py. Prefer a fresh
    # calibration for this run when the survey tiles have been reprocessed.
    calibration = out / "sky.json"
    if not calibration.exists():
        calibration = Path(__file__).with_name("field-sky.json")
    offsets = json.loads(calibration.read_text())
    family, filters = (
        ("ACS", [814, 606, 435]) if name == "xdf" else ("NIRCam", [200, 150, 115])
    )
    subtract_sky(sim, blank_sky(sim), [offsets[f"{family}-{b}"] for b in filters])
    sheet = Image.new("RGB", (1830, 1030), "#11151a")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 23)
    for i, img in enumerate([data, sim]):
        measure(img, psf, name + ["-survey", "-model"][i])
        blank = blank_sky(img)
        a, pixels = stretch(img)
        start = (n - 900) // 2
        background(img, a, pixels, blank)
        tile = Image.fromarray(pixels).crop((start, start, start + 900, start + 900))
        sheet.paste(tile, (10 + 910 * i, 62))
        draw.text(
            (12 + 910 * i, 18),
            [
                name.upper()
                + "   /   "
                + ", ".join(b.split("_")[-1].upper() for b in bands),
                "Almagest /   F606W + F150W union",
            ][i],
            font=font,
        )
    draw.text(
        (12, 980),
        credit + "     |     27 arcsec    ·    30 mas/px    ·    shared asinh stretch",
        font=font,
    )
    sheet.save(out / (name + ".png"))
