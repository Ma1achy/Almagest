"""Native-grid r-band morphology. All angles in radians, distances in pixels."""

import warnings
from pathlib import Path

import numpy as np
from astropy.io import fits
from astropy.stats import sigma_clipped_stats
from photutils.segmentation import deblend_sources, detect_sources
from scipy.ndimage import gaussian_filter, map_coordinates

FIELDS = [
    "xc_asymmetry",
    "yc_asymmetry",
    "orientation_asymmetry",
    "ellipticity_asymmetry",
    "rpetro_circ",
    "rpetro_ellip",
    "rhalf_circ",
    "rhalf_ellip",
    "r20",
    "r80",
    "flux_circ",
    "sn_per_pixel",
    "asymmetry",
    "shape_asymmetry",
    "outer_asymmetry",
    "rms_asymmetry2",
    "concentration",
    "smoothness",
    "gini",
    "m20",
    "multimode",
    "intensity",
    "deviation",
    "sersic_n",
    "sersic_rhalf",
    "sersic_ellip",
    "sersic_theta",
    "sersic_amplitude",
    "sersic_chi2_dof",
    "flag",
    "flag_sersic",
]
RADII = np.arange(3, 16) / 10
JOINT = [
    "asymmetry",
    "shape_asymmetry",
    "concentration",
    "smoothness",
    "gini",
    "m20",
    "A1_outer",
]
METRICS = (
    JOINT
    + [
        "outer_asymmetry",
        "rms_asymmetry2",
        "rms_asymmetry",
        "multimode",
        "intensity",
        "deviation",
        "sersic_n",
        "sersic_rhalf",
        "sersic_ellip",
        "rpetro_circ",
        "rpetro_ellip",
        "sn_per_pixel",
        "mag_r",
        "sky_sigma",
        "A2_outer",
        "A3_outer",
        "A4_outer",
        "pitch_rms",
    ]
    + [f"A{m}_{r:.1f}" for m in range(1, 5) for r in RADII]
)


def fourier(image, mask, x, y, q, pa, rp, sky):
    if not (0.3 <= q <= 1 and rp > 0):
        return {}
    phi = np.arange(128) * 2 * np.pi / 128
    # Integrate strips of width 0.1 Rp. Least squares avoids filling masked sectors with zero.
    basis = np.arange(1, 5)[:, None] * phi
    design = np.vstack((np.ones_like(phi), np.cos(basis), np.sin(basis))).T
    c, s = np.cos(pa), np.sin(pa)
    result = {}
    inner = []
    outer = []
    pitch = []
    for r in RADII:
        a = rp * (r + np.linspace(-0.04, 0.04, 5)[:, None])
        u, v = a * np.cos(phi), q * a * np.sin(phi)
        coords = [y + s * u + c * v, x + c * u - s * v]
        good = map_coordinates(mask.astype(float), coords, order=1, cval=1) == 0
        valid = good.all(axis=0)
        if valid.mean() < 0.8:
            continue
        flux = map_coordinates(image, coords, order=1).mean(axis=0)
        coeff, _, rank, _ = np.linalg.lstsq(design[valid], flux[valid], rcond=None)
        n = min(128 * valid.mean(), 0.2 * np.pi * q * rp**2 * r * valid.mean())
        err = sky / np.sqrt(max(n, 1))
        if rank != 9 or coeff[0] <= 3 * err:
            continue
        modes = coeff[1:5] + 1j * coeff[5:]
        amp = np.abs(modes) / coeff[0]
        for m, value in enumerate(amp, 1):
            result[f"A{m}_{r:.1f}"] = value
            # Disc-plane phase from the major axis, recorded whatever its significance.
            result[f"ph{m}_{r:.1f}"] = np.angle(modes[m - 1])
        result[f"Aerr_{r:.1f}"] = err / coeff[0]
        if r >= 0.8:
            outer.append(amp)
        else:
            inner.append(amp)
        if abs(modes[1]) > max(3 * np.sqrt(2) * err, 0.02 * coeff[0]):
            phase = np.angle(modes[1])
            result[f"phase2_{r:.1f}"] = phase
            pitch.append((np.log(r), phase))
    if len(outer) >= 3:
        for m, value in enumerate(np.mean(outer, axis=0), 1):
            result[f"A{m}_outer"] = value
    if len(inner) >= 3:
        for m, value in enumerate(np.mean(inner, axis=0), 1):
            result[f"A{m}_inner"] = value
    if len(pitch) >= 5:
        log_r, phase = np.array(pitch).T
        phase = np.unwrap(phase)
        residual = phase - np.polyval(np.polyfit(log_r, phase, 1), log_r)
        result["pitch_rms"] = np.sqrt(np.mean(residual**2))
    return result


def read(path):
    path = Path(path)
    if path.suffix == ".f32":
        data = np.fromfile(path, dtype="<f4").reshape(3, 256, 256)
    elif path.suffix == ".npy":
        data = np.load(path, allow_pickle=False)
    else:
        data = fits.getdata(path)
    if data.shape == (3, 256, 256):
        data = data[1]
    if data.shape != (256, 256):
        raise ValueError(
            "expected native 256 square r or three planar bands with r in the middle"
        )
    return data.astype(float)


def subtract(image):
    y, x = np.indices(image.shape)
    _, bg, sky = sigma_clipped_stats(
        image[np.hypot(x - 127.5, y - 127.5) > 107], mask_value=0
    )
    if not np.isfinite(bg + sky) or sky <= 0:
        raise ValueError("invalid observed sky")
    return image - bg, sky


def central(image, sky):
    smooth = gaussian_filter(image, 1.3)
    seg = detect_sources(smooth, 1.5 * sky / (np.sqrt(4 * np.pi) * 1.3), 20)
    if seg is None:
        raise ValueError("no detection")
    seg = deblend_sources(smooth, seg, 20, contrast=0.05).data
    y, x = np.nonzero(seg)
    dist = np.hypot(x - 127.5, y - 127.5)
    if dist.min() > 5:
        raise ValueError("no central source")
    i = dist.argmin()
    return seg, seg[y[i], x[i]]


def measure(image, seg, label, sky, fwhm):
    import statmorph

    y, x = np.mgrid[-10:11, -10:11]
    psf = np.exp(-0.5 * (x * x + y * y) / (fwhm / 0.396 / 2.355) ** 2)
    obj = statmorph.SourceMorphology(image, seg, label, gain=900.0, psf=psf / psf.sum())
    row = {key: getattr(obj, key) for key in FIELDS}
    row = {k: v if np.isfinite(v) and v != -99 else np.nan for k, v in row.items()}
    row["sky_sigma"] = sky
    if row["flux_circ"] > 0:
        row["mag_r"] = 22.5 - 2.5 * np.log10(row["flux_circ"])
    if row["rms_asymmetry2"] >= 0:
        row["rms_asymmetry"] = np.sqrt(row["rms_asymmetry2"])
    if row["flag_sersic"] >= 2:
        for k in row:
            if k.startswith("sersic_"):
                row[k] = np.nan
    if row["flag"] < 2 or (sky == 0 and row["flag"] == 2):
        row.update(
            fourier(
                image,
                (seg != 0) & (seg != label),
                obj.xc_asymmetry,
                obj.yc_asymmetry,
                1 - obj.ellipticity_asymmetry,
                obj.orientation_asymmetry,
                obj.rpetro_ellip,
                sky,
            )
        )
    return row


def process(item):
    rows = []
    seg = None
    for layer in ("observed", "clean"):
        if not item.get(layer):
            continue
        row = dict(item, layer=layer, path=item[layer])
        with warnings.catch_warnings(record=True) as issues:
            try:
                image = read(row["path"])
                if not np.isfinite(image).all():
                    raise ValueError("nonfinite pixels")
                if layer == "observed":
                    image, sky = subtract(image)
                    seg, label = central(image, sky)
                else:
                    # Keep the observed footprint and neighbour mask for the pair.
                    if seg is None:
                        raise ValueError("missing observed segmentation")
                    sky = 0.0
                row.update(measure(image, seg, label, sky, item["fwhm"]))
            except (
                ValueError,
                RuntimeError,
                ArithmeticError,
                IndexError,
                OSError,
                np.linalg.LinAlgError,
            ) as error:
                row.update(flag=4, error=str(error))
            row["warnings"] = " | ".join(dict.fromkeys(str(w.message) for w in issues))
        rows.append(row)
    return rows
