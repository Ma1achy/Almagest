"""Phase 0 scientific checks. Small-field diagnostics cannot certify a survey."""

from pathlib import Path
import json
import sys

import numpy as np
from scipy import ndimage as nd
from PIL import Image
from diagnostics import compare, ee, recover, source_mask, statistics
from detector import stack, sample
from standard import photometry
from match import mad

LIMITS = dict(
    ee=0.02, colour=0.02, flux=0.01, completeness=0.05, lag=0.03, tail=0.002, power=0.10
)


def inject(d):
    # Put a unit source at native pixel (34,34) in every CCD. The
    # exposure PSFs are centred at pixel 31, with measured wings.
    sources = []
    for (x, y), psf in zip(d["xy"], d["psf"]):
        cx, cy = x[34, 34], y[34, 34]
        iy, ix = np.indices(d["flux"].shape[1:])
        p = nd.map_coordinates(psf, [iy - cy + 31, ix - cx + 31])
        sources.append(p / p.sum())
    scale = 100.0  # nMgy (AB 17.5)
    recovered = stack(d, d["flux"] + scale * np.array(sources)) - stack(d, d["flux"])
    return recovered / scale


def stamp(a):
    u = (a - np.median(a)) / mad(a)
    return Image.fromarray(np.uint8(255 * np.clip(0.5 + 0.18 * np.arcsinh(u), 0, 1)))


def visits(folder, b):
    d = dict(np.load(folder / f"{b}.npz"))
    original = stack(d, d["flux"])
    # Some viewer subimages have trimmed columns with a stale CRPIX.
    # Register only truncated cutouts against the shared coadd noise
    # fingerprint. Require a unique peak in each independent half.
    registration = {}
    for e, a, xy, w in zip(d["exp"], d["flux"], d["xy"], d["weight"]):
        width = np.count_nonzero(w.any(axis=0))
        if width >= 80:
            continue
        estimates = []
        for chunk in (slice(6, 32), slice(36, 62)):
            ref = d["native"][chunk, 6:-6]
            scores = []
            for dx in range(-5, 6):
                coords = xy[:, chunk, 6:-6].copy()
                coords[0] += dx
                trial = sample(a, coords)
                scores.append(np.corrcoef(ref.flat, trial.flat)[0, 1])
            estimates.append(
                int(np.argmax(scores)) - 5
                if max(scores) > 0.2 and scores.count(max(scores)) == 1
                else None
            )
        if estimates[0] is not None and estimates[0] == estimates[1]:
            xy[0] += estimates[0]
            registration[str(e)] = estimates[0]
    native = stack(d, d["flux"])
    viewer = sample(native, d["output"])
    psf = inject(d)
    ref = d["reference_psf"].astype(float)
    result = dict(
        before_registration=compare(d["native"], original),
        registration_dx=registration,
        exposures=d["exp"].tolist(),
        seconds=d["seconds"].tolist(),
        sky_ab=float(
            np.median(
                22.5
                - 2.5 * np.log10(d["sky_adu_sec"] * d["seconds"] / d["adu"] / 0.262**2)
            )
        ),
        predicted_to_measured_rms=np.median(
            np.sqrt(d["sky_adu_sec"] * d["seconds"] * d["gain"] + 7.5**2)
            / (d["adu"] * d["gain"] * d["sig1"])
        ),
        median_zp=float(
            np.median(22.5 + 2.5 * np.log10(d["adu"] * d["gain"] / d["seconds"]))
        ),
        native=compare(d["native"], native),
        viewer=compare(d["real"], viewer),
        masked=compare(d["native"], native, source_mask(d["native"])),
        single=[
            statistics(f[:64, :64], w[:64, :64] > 0)
            for f, w in zip(d["flux"], d["weight"])
        ],
        recovery=recover(d["native"], native, ref),
        flux=abs(psf.sum() - 1),
        ee=max(abs(ee(psf) - ee(ref))),
        ee_curves=[ee(ref).tolist(), ee(psf).tolist()],
    )
    return result, [
        d["flux"][0, 6:74, 6:74],
        d["native"],
        native,
        native - d["native"],
        psf,
    ]


def deep(folder, name):
    a = np.load(folder / f"{name}.npy")
    if not np.isfinite(a).all():
        raise ValueError("Incomplete space footprint")
    # Independent footprint halves. Use the same normalized test sources
    # on each half. No Legacy detector or filters for these controls.
    x, y = a[:512, :512], a[512:, 512:]
    grid = np.hypot(*np.mgrid[-8:9, -8:9])
    psf = np.exp(-0.5 * (grid / 1.2) ** 2)
    return dict(
        raw=compare(x, y),
        masked=compare(x, y, source_mask(x) & source_mask(y)),
        local=recover(x, y, psf, local=True),
        pilot=recover(x[:128, :128], y[:128, :128], psf),
        recovery=recover(x, y, psf),
        extended=recover(x, y, nd.gaussian_filter(psf, 2)),
    )


def evaluate(folder):
    standard = photometry(folder)
    solar = photometry(folder, "p330e")
    errors = [
        np.ptp([s["decam." + b]["grid_error_mag"] for b in "grz"])
        for s in (standard, solar)
    ]
    report = dict(gd71=standard, p330e=solar, limits=LIMITS, colour=max(errors))
    plate = Image.new("L", (5 * 204, 3 * 204))
    for i, b in enumerate("grz"):
        row, images = visits(folder, b)
        if abs(standard["decam." + b]["zp"] - row["median_zp"]) > 1.0e-5:
            raise ValueError(f"Detector calibration drift in {b}")
        report[b] = row
        for col, a in enumerate(images):
            if col == 4:
                img = Image.fromarray(
                    np.uint8(
                        255
                        * np.arcsinh(500 * a.clip(min=0) / a.max())
                        / np.arcsinh(500)
                    )
                )
            else:
                img = stamp(a)
            plate.paste(
                img.resize((204, 204), Image.Resampling.NEAREST), (204 * col, 204 * i)
            )
    plate.save(folder / "visits.png")
    for name in ("hst", "jwst"):
        report[name] = deep(folder, name)
    values = dict(colour=report["colour"])
    for key in ("lag", "tail", "power"):
        values[key] = max(
            report[b][kind][key] for kind in ("native", "viewer") for b in "grz"
        )
    for key in ("ee", "flux"):
        values[key] = max(report[b][key] for b in "grz")
    values["completeness"] = max(report[b]["recovery"]["completeness"] for b in "grz")
    report["max_errors"] = values
    report["misses"] = [k for k, v in values.items() if v > LIMITS[k]]
    (folder / "gates.json").write_text(json.dumps(report, indent=2, allow_nan=False))
    print(values, report["misses"])
    return report


if __name__ == "__main__":
    raise SystemExit(int(bool(evaluate(Path(sys.argv[1]))["misses"])))
