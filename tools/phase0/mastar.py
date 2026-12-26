"""Bake MaStar red continua on the existing FSPS optical colour grid.

Maraston et al., doi:10.5281/zenodo.14807332 (CC BY 4.0), cleaned HDUs.
See public/mastar.txt for attribution and modifications.
"""

import hashlib
import json
from pathlib import Path
import sys

from astropy.io import fits
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SED = ROOT / "src"


def build(path):
    if hashlib.md5(path.read_bytes()).hexdigest() != "b13b4b3c9de7fe5c2bd36a3881dd522b":
        raise ValueError("Expected MaStar_SSP_v2.7.fits.gz")
    with fits.open(path) as h:
        grid = h[1].data.squeeze()
        wave = h[4].data[0]
        fnu = h[5].data.squeeze() * wave**2  # common factors cancel

    def band(b):
        x, t = np.loadtxt(ROOT / f"data/instruments/filters/SLOAN__SDSS.{b}.csv",
                          delimiter=",", skiprows=1).T
        # Photon response, uniform in log wavelength.
        w = np.interp(wave, x, t, left=0, right=0)
        return fnu @ w / w.sum()

    r = band("r")
    blue = band("g") / r
    fnu /= r[:, :, None]
    sed = json.loads((SED / "generated/default_sed_v2.json").read_text())
    target = np.array(sed["bands"]["sdss.g"]["star_cont_by_z"][0])
    bins = np.log(sed["scrubber"]["wavelength_um"])
    half = (bins[1] - bins[0]) / 2
    logw = np.log(wave / 1e4)
    use = np.where((bins > np.log(.70)) & (bins + half < logw[-1]))[0]
    red = np.stack([fnu[:, :, abs(logw - bins[i]) < half].mean(-1) for i in use], -1)

    # Keep the isochrone age fixed and find the abundance mixture
    # matching the blue continuum. Where the library cannot bracket g/r
    # continue along the age sequence at the limiting abundance. This
    # avoids imposing a metal-rich colour floor on the bluest outskirts.
    # Only the spectral shape is transferred.
    ages = 9 + np.log10(grid[:, 0, 0])
    # Join at the first bin above 700 nm near
    # the red edge of SDSS r. Keep its FSPS flux exactly. This avoids
    # carrying a discontinuity from the continuum slope into i and z.
    anchor = np.array(sed["scrubber"]["star_cont"])[:, :, use[0]]
    rows = []
    for colours, anchors in zip(target, anchor):
        row = []
        for age, colour, scale in zip(sed["grids"]["log10_age_yr"], colours, anchors):
            if age < 9:
                continue
            hi = np.searchsorted(ages, age)
            u = (age - ages[hi-1]) / (ages[hi] - ages[hi-1])
            g = (1-u) * blue[hi-1] + u * blue[hi]
            spectra = (1-u) * red[hi-1] + u * red[hi]
            order = np.argsort(g)
            if colour > g.max() or colour < g.min():
                j = g.argmax() if colour > g.max() else g.argmin()
                g, spectra = blue[:, j], red[:, j]
                order = np.argsort(g)
            shape = np.array([np.interp(colour, g[order], y[order]) for y in spectra.T])
            row.append((shape * (scale / shape[0])).round(6).tolist())
        rows.append(row)
    return dict(firstBin=int(use[0]), firstAge=sed["grids"]["log10_age_yr"].index(9.1),
                flux=rows)


if __name__ == "__main__":
    (SED / "generated/mastar.json").write_text(json.dumps(build(Path(sys.argv[1]))) + "\n")
