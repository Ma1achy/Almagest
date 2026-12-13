"""Earth-view windows (ism-reference/earth-windows.json): geometry and per-window statistics.

The same camera spec drives the HEALPix reprojection (skymaps.py) and the
renderer pose (tests/ism-poses.ts), so a window covers the same sky in both.
"""
import json
import os

import numpy as np

import ism_stats as S

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', 'src', 'photometric', 'physics', 'data', 'ism-reference')
SPEC = json.load(open(os.path.join(REF, 'earth-windows.json')))
FWHM_ARCMIN = 6.0  # Finkbeiner 2003 composite beam; renders are smoothed to it
MAX_CLIPPED = 0.25  # windows with more pixels below the floor carry no log statistics


def windows():
    for band in SPEC['bands']:
        for sign in SPEC['signs']:
            for l in SPEC['longitudes']:
                lo, hi = band['bDeg']
                yield dict(name=f"l{l:03d}_{'n' if sign > 0 else 's'}_{band['name']}", l=l, sign=sign,
                           band=band['name'], b_centre=sign * (lo + hi) / 2, fov_y=hi - lo,
                           width=SPEC['width'], height=band['height'])


def basis(l_deg, b_deg):
    """Forward, right (increasing l) and down unit vectors in the Galactic frame."""
    l, b = np.radians(l_deg), np.radians(b_deg)
    fwd = np.array([np.cos(b) * np.cos(l), np.cos(b) * np.sin(l), np.sin(b)])
    right = np.cross([0.0, 0.0, 1.0], fwd)
    right /= np.linalg.norm(right)
    down = np.cross(right, fwd)
    return fwd, right, down


def directions(w, sub=1):
    """Unit vectors (H*sub, W*sub, 3) at sub-pixel centres."""
    H, W = w['height'] * sub, w['width'] * sub
    f = 0.5 * H / np.tan(np.radians(w['fov_y']) / 2)
    X = (np.arange(W) + 0.5 - W / 2) / f
    Y = (np.arange(H) + 0.5 - H / 2) / f
    fwd, right, down = basis(w['l'], w['b_centre'])
    d = fwd[None, None] + X[None, :, None] * right[None, None] + Y[:, None, None] * down[None, None]
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def row_latitudes(w):
    d = directions(w)
    return np.degrees(np.arcsin(d[:, w['width'] // 2, 2]))


def beam_sigma_px():
    return FWHM_ARCMIN / 2.3548 / SPEC['pixelArcmin']


def positive(a, floor):
    a = np.asarray(a, np.float64)
    return np.maximum(a, floor), float((a < floor).mean())


def window_stats(img, w, floor):
    """Raw and latitude-detrended S, plus the latitude profile, for one window."""
    a, clipped = positive(img, floor)
    b = row_latitudes(w)
    med = np.median(a, axis=1)
    if clipped > MAX_CLIPPED or not np.ptp(np.log(a)) > 1e-3:
        # Mostly below the floor, or flat: log statistics would describe the floor.
        return dict(window=w['name'], l=w['l'], band=w['band'], sign=w['sign'], median=float(np.median(a)),
                    clipped_frac=clipped, S=None, S_detrended=None, profile=None)
    raw = S.s_vector(a, ref_deg=0.0)
    det = S.s_vector(S.detrend_rows(a), ref_deg=0.0)
    prof = dict(b=b.tolist(), median=med.tolist(),
                cosecant=S.cosecant(a, b),
                log_slope_per_deg=float(np.polyfit(np.abs(b), np.log(med), 1)[0]))
    return dict(window=w['name'], l=w['l'], band=w['band'], sign=w['sign'], median=float(np.median(a)),
                clipped_frac=clipped, S=raw, S_detrended=det, profile=prof)
