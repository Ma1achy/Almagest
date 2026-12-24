"""Earth-view reference S from all-sky dust and Hα maps (local copies only).

usage: python skymaps.py DUST_FITS HALPHA_FITS [OUT_NPY_DIR]

DUST_FITS: Planck PR2 GNILC dust opacity, COM_CompMap_Dust-GNILC-Model-Opacity_2048_R2.01.fits
  (IRSA mirror, https://irsa.ipac.caltech.edu/data/Planck/release_2/all-sky-maps/maps/component-maps/foregrounds/).
HALPHA_FITS: Finkbeiner 2003 composite, lambda_halpha_fwhm06_0512.fits
  (NASA LAMBDA, https://lambda.gsfc.nasa.gov/data/foregrounds/halpha/).
Both are public downloads with no account. Neither map nor any window
cut from it is committed; ism-reference/sky-earth.json holds summary
numbers only. Needs healpy and astropy.
"""
import hashlib
import json
import os
import sys
from datetime import date

import healpy as hp
import numpy as np

import ism_stats as S
import windows as W

EBV_PER_TAU353 = 1.49e4  # Planck 2013 XI (arXiv:1312.1300) §7, Table E.1, for the R1.20 tau353 map
RV = 3.1
HA_FLOOR_R = 0.3  # Rayleigh; WHAM sensitivity is about 0.1 R


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 24), b''):
            h.update(block)
    return h.hexdigest()


def sample(m, w, sub=3):
    """Box-average of bilinear HEALPix samples on a sub x sub grid per pixel."""
    d = W.directions(w, sub)
    v = hp.get_interp_val(m, *hp.vec2ang(d.reshape(-1, 3))).reshape(d.shape[:2])
    return v.reshape(w['height'], sub, w['width'], sub).mean(axis=(1, 3))


def main():
    dust_path, ha_path = sys.argv[1], sys.argv[2]
    out_dir = sys.argv[3] if len(sys.argv) > 3 else None
    tau = hp.read_map(dust_path, field=0, nest=False)
    if (tau <= -1e30).any():
        tau[tau <= -1e30] = hp.UNSEEN
    ha = hp.read_map(ha_path, field=0, nest=False)
    tau_v_per_tau353 = EBV_PER_TAU353 * RV / 1.0857
    dust, line, corr = [], [], []
    for w in W.windows():
        t = sample(tau, w) * tau_v_per_tau353
        h = sample(ha, w)
        if out_dir:
            np.save(os.path.join(out_dir, f"sky_{w['name']}_tauV.npy"), t.astype(np.float32))
            np.save(os.path.join(out_dir, f"sky_{w['name']}_ha.npy"), h.astype(np.float32))
        dust.append(W.window_stats(t, w, floor=1e-4))
        line.append(W.window_stats(h, w, floor=HA_FLOOR_R))
        sig = W.beam_sigma_px()
        corr.append(dict(window=w['name'], **S.scale_correlation(np.maximum(t, 1e-4), np.maximum(h, HA_FLOOR_R),
                                                                 scales=(sig, 2, 4, 8, 16))))
        print(w['name'], round(dust[-1]['median'], 3), round(line[-1]['median'], 2), flush=True)
    out = dict(
        provenance=dict(
            dust=dict(file=os.path.basename(dust_path), sha256=sha256(dust_path),
                      source='Planck PR2 GNILC dust opacity (Planck int. XLVIII, arXiv:1605.09387), IRSA mirror https://irsa.ipac.caltech.edu/data/Planck/release_2/all-sky-maps/maps/component-maps/foregrounds/',
                      conversion=f'tau_V = 1.49e4 * 3.1 / 1.0857 * tau353 (E(B-V)/tau353 from Planck 2013 XI, arXiv:1312.1300, calibrated on the R1.20 map, not GNILC; R_V = 3.1). Shape statistics do not depend on it.',
                      caveat='GNILC smoothing varies from 5 arcmin in the plane to tens of arcmin in diffuse sky, so small-scale slopes at |b| > 10 are beam-limited'),
            halpha=dict(file=os.path.basename(ha_path), sha256=sha256(ha_path),
                        source='Finkbeiner 2003 full-sky H-alpha composite (WHAM, VTSS, SHASSA; arXiv:astro-ph/0301558), NASA LAMBDA https://lambda.gsfc.nasa.gov/data/foregrounds/halpha/',
                        units='Rayleigh', floor=f'{HA_FLOOR_R} R floor before logs (no error column in this release); clipped_frac per window',
                        caveat='6 arcmin beam where VTSS/SHASSA cover, about 1 degree where only WHAM does'),
            windows='ism-reference/earth-windows.json; 3 x 3 bilinear sub-samples per 7.5 arcmin pixel',
            computed=str(date.today()), code='tools/ism-distill/skymaps.py with windows.py and ism_stats.py',
            licence='Summary numbers computed here; the maps stay outside the repository.'),
        dust_tauV=dust, halpha=line, dust_halpha_correlation=corr)
    with open(os.path.join(W.REF, 'sky-earth.json'), 'w') as f:
        json.dump(S.to_jsonable(out), f, indent=1)
        f.write('\n')


if __name__ == '__main__':
    main()
