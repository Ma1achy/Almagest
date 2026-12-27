"""Independent native photon quadrature vs actual compiled SED weights."""

import json
from pathlib import Path
import numpy as np

APP = Path(__file__).resolve().parents[2]
PHOTO = APP / "src"


def photometry(folder, star="standard"):
    wave, flam = np.load(folder / f"{star}.npy")
    fnu = flam * wave**2 / 2.99792458e18
    grid = (
        np.array(
            json.loads((PHOTO / "generated/default_sed_v2.json").read_text())["scrubber"][
                "wavelength_um"
            ]
        )
        * 1e4
    )
    bands = {}
    for line in (PHOTO / "makers/galaxy/bands.gen.ts").read_text().splitlines():
        if '"svoFilterId"' in line and '"weights"' in line:
            b = json.loads(line.strip().rstrip(","))
            bands[b["id"]] = b
    result = {}
    for name in ("decam.g", "decam.r", "decam.z", "bass.g", "bass.r", "mzls.z"):
        b = bands[name]
        file = (
            APP
            / "data/instruments/filters"
            / (b["svoFilterId"].replace("/", "__") + ".csv")
        )
        w, t = np.loadtxt(file, delimiter=",", skiprows=1).T
        assert wave.min() < w.min() < w.max() < wave.max()
        integrate = getattr(np, "trapezoid", None) or np.trapz
        exact = integrate(np.interp(w, wave, fnu) * t / w, w) / integrate(t / w, w)
        weights = b["weights"]
        assert abs(sum(a for i, a in weights) - 1) < 1e-10
        approx = sum(a * np.interp(grid[i], wave, fnu) for i, a in weights)
        result[name] = dict(
            ab=-2.5 * np.log10(exact / 3.631e-20),
            grid_error_mag=-2.5 * np.log10(approx / exact),
            zp=b["zeroPoint"],
        )
    return result
