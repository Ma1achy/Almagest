"""Reference S on The Well MHD_256 density snapshots (local only, never committed).

usage: python sims.py DATA_DIR [MHD64_STATS_JSON]

DATA_DIR holds mhd256_Ma*_Ms*_tlast_rho.npy (fetched by range reads, see
fetch.py). Writes ism-reference/mhd256.json: summary numbers only.
The Well MHD_64/256 cards state no licence, so the cubes, projections and
anything decimated from them stay on the local volume.
"""
import glob
import hashlib
import json
import os
import sys
from datetime import date

import numpy as np

import ism_stats as S

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', 'src', 'photometric', 'physics', 'data', 'ism-reference')


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 24), b''):
            h.update(block)
    return h.hexdigest()


def box(fn):
    rho = np.load(fn).astype(np.float64)
    neg = float((rho <= 0).mean())
    rho /= rho.mean()
    name = os.path.basename(fn)
    ms = float(name.split('_Ms')[1].split('_')[0])
    ma = float(name.split('_Ma')[1].split('_')[0])
    pdf = S.pdf_stats(rho)
    out = dict(file=name, sha256=sha256(fn), Ms=ms, MA=ma, neg_frac=neg,
               volume=dict(b=float(rho.std() / ms), **pdf), axes=[])
    for ax in range(3):
        N = rho.mean(axis=ax)
        # The mean field of the MHD_64 boxes lies along axis 0 (Bmean_axis);
        # assumed for MHD_256. Projections along 1 and 2 put it on image rows.
        ref = 90.0 if ax > 0 else 0.0
        v = S.s_vector(N, ref_deg=ref, apodise=False)
        v['S1.sigma_lnN'] = v['S1.sigma_s']
        xi = v.pop('S6.xi')
        v['S6.xi_B'] = xi if ax > 0 else None
        out['axes'].append(dict(los_axis=ax, **v))
    keys = [k for k in out['axes'][0] if k != 'los_axis']
    agg = {}
    for k in keys:
        vals = np.array([a[k] for a in out['axes'] if a.get(k) is not None], np.float64)
        vals = vals[np.isfinite(vals)]
        if vals.size:
            agg[k] = dict(mean=float(vals.mean()), sd=float(vals.std(ddof=1)) if vals.size > 1 else None, n=int(vals.size))
    out['column'] = agg
    return out


def main():
    data = sys.argv[1]
    boxes = [box(fn) for fn in sorted(glob.glob(os.path.join(data, 'mhd256_*_rho.npy')))]
    extra = {}
    if len(sys.argv) > 2:
        # Anisotropy and HRO from the 64^3 set where densities stay positive.
        rows = json.load(open(sys.argv[2]))
        for r in rows:
            key = f"Ms{r['Ms']}_MA{r['Ma']}"
            e = extra.setdefault(key, dict(Ms=r['Ms'], MA=r['Ma'], SF_perp_over_par=[], HRO_xi_lowN=[], HRO_xi_highN=[]))
            if r['Ms'] <= 0.7:
                e['SF_perp_over_par'].append(r['SF_perp_over_par'])
            e['HRO_xi_lowN'].append(r['HRO_xi_lowN'])
            e['HRO_xi_highN'].append(r['HRO_xi_highN'])
    out = dict(
        provenance=dict(
            dataset='The Well MHD_256 (Burkhart+2020 CATS-derived isothermal MHD; arXiv:2412.00568, 2010.11227)',
            source='https://users.flatironinstitute.org/~polymathic/data/the_well/datasets/MHD_256/data/train/ (HTTP range reads)',
            snapshot='trajectory 0, last time step, density only',
            licence='No licence stated on the dataset card: only these summary numbers are committed; no cube or decimated field is.',
            computed=str(date.today()), code='tools/ism-distill/sims.py with ism_stats.py',
            caveats=['one snapshot per parameter set', '256^3 under-resolves high-Mach variance',
                     'column runs through one box (one driving scale)',
                     'mean field taken along axis 0 from the MHD_64 boxes; not checked for MHD_256',
                     'pixel-unit statistics (S3.peak_lag, S6.mean_segment_px, S8.median_r_px) are per 256 px box'],
            mhd64='SF_perp_over_par and HRO from MHD_64 t=99, two trajectories (design agent, mhd64_stats.json); SF only at Ms <= 0.7 where the low-pass densities stay positive'),
        boxes=boxes, mhd64=extra)
    os.makedirs(REF, exist_ok=True)
    with open(os.path.join(REF, 'mhd256.json'), 'w') as f:
        json.dump(S.to_jsonable(out), f, indent=1)
        f.write('\n')


if __name__ == '__main__':
    main()
