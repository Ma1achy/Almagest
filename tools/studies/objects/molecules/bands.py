"""Filters: the weight of a line in a band, the same rule as physics/gas/lines.ts lineFilterWeight."""
import json, os
import numpy as np
_B = json.load(open(os.path.join(os.path.dirname(__file__), "../../../src/core/physics/light/filters/filter-curves.json")))["bands"]
CURVES = {k: (np.array(v["um"]), np.array(v["t"]), v) for k, v in _B.items()}

def weight(band, um, z=0., v_kms=0.):
    """Line flux per unit ln(wavelength) to the band's mean f_nu; `um` may be an array of rest wavelengths."""
    x, t, c = CURVES[band]; um = np.asarray(um, float) * (1 + z) * (1 + v_kms / 299792.458)
    T = np.interp(um, x, t, left=0, right=0)
    return T / (um * c["nuNorm"]) if c["response"] == "energy" else T / c["lnNorm"]

def matrix(bands, um, z=0., v_kms=0.):
    """[band, line]: multiply by line power (erg) for the band's mean f_nu times a constant."""
    return np.array([weight(b, um, z, v_kms) * np.asarray(um) for b in bands])
def _box(a, b):
    x = np.array([a, a * 1.0003, b * .9997, b]); t = np.array([0., 1, 1, 0]); return (x, t, dict(response="photon", lnNorm=float(np.log(b / a)), nuNorm=float(1 / a - 1 / b)))
# Three narrow filters of the usual emission-line pictures (boxes: OURS).
CURVES.update({"nb.oiii": _box(.4985, .5035), "nb.ha": _box(.6535, .6595), "nb.sii": _box(.6680, .6780), "nb.hb": _box(.4820, .4900), "h2.line": _box(2.1195, 2.1240)})
SETS = {"narrow": ("nb.sii", "nb.ha", "nb.oiii"), "sdss": ("sdss.i", "sdss.r", "sdss.g"), "nircam": ("jwst.nircam.f444w", "jwst.nircam.f212n", "jwst.nircam.f187n"),
        "miri": ("jwst.miri.f1800w", "jwst.miri.f1280w", "jwst.miri.f770w")}
