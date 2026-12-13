"""Independent colour and mass check with pPXF spectra_emiles_9.0.npz."""

import hashlib
from pathlib import Path
import sys

import numpy as np

FILTERS = Path(__file__).resolve().parents[2] / "data/instruments/filters"


def check(path):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != "6a1b1a70db4d95f67afe0adbe254f111eb2b50412b9f311714c54ffba18c6f0e":
        raise ValueError("Expected pPXF E-MILES 9.0")
    with np.load(path) as model:
        wave = model["lam"]  # Angstrom
        solar = model["metals"].tolist().index(0)
        spectra = model["templates"][:, :, solar]
        # Lsun/Angstrom to AB flux relative to 3631 Jy at ten parsecs.
        fnu = spectra * (wave[:, None] ** 2 * 3.828e33 / 2.997925e18)
        fnu /= 4 * np.pi * (3.085678e19 ** 2) * 3.631e-20

        def band(name):
            x, response = np.loadtxt(
                FILTERS / (name + ".csv"), delimiter=",", skiprows=1
            ).T
            # Photon quadrature, including the variable template sampling.
            w = np.interp(wave, x, response, left=0, right=0) * np.gradient(wave) / wave
            return w @ fnu / w.sum()

        g, r, z = (band("CTIO__DECam." + b) for b in "grz")
        lr = band("SLOAN__SDSS.r") / 10 ** (-.4 * 4.65)
        return np.column_stack([
            model["ages"], -2.5 * np.log10(g / r), -2.5 * np.log10(r / z),
            model["masses"][:, solar] / lr,
        ])


if __name__ == "__main__":
    rows = check(Path(sys.argv[1]))
    np.savetxt(sys.stdout, rows[rows[:, 0] >= 1], fmt="%.3f", header="Gyr g-r r-z M/L_r")
