"""Fetch the local reference data. Writes only to OUT_DIR, which must be outside the repository.

usage:
  python fetch.py well OUT_DIR    # The Well MHD_256 last density snapshot, 3 parameter sets (h5py, fsspec)
  python fetch.py sky OUT_DIR     # Planck PR2 GNILC dust opacity and the Finkbeiner 2003 H-alpha map

All sources are plain HTTP(S) downloads with no account and no terms to
accept. The Well MHD sets state no licence: keep them local, never commit
them or anything decimated from them (see sims.py).
"""
import os
import sys
import urllib.request

WELL = 'https://users.flatironinstitute.org/~polymathic/data/the_well/datasets/MHD_256/data/train/'
SKY = {
    'COM_CompMap_Dust-GNILC-Model-Opacity_2048_R2.01.fits':
        'https://irsa.ipac.caltech.edu/data/Planck/release_2/all-sky-maps/maps/component-maps/foregrounds/',
    'lambda_halpha_fwhm06_0512.fits': 'https://lambda.gsfc.nasa.gov/data/foregrounds/halpha/',
}


def outside_repo(path):
    here = os.path.realpath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
    if os.path.realpath(path).startswith(here + os.sep):
        sys.exit(f'{path} is inside the repository; use a scratch directory')


def well(out):
    import fsspec
    import h5py
    import numpy as np
    fs = fsspec.filesystem('http')
    for ma, ms in [('0.7', '7'), ('2', '7'), ('2', '2')]:
        name = f'MHD_Ma_{ma}_Ms_{ms}.hdf5'
        # Contiguous HDF5: one 256^3 density snapshot is one 64 MB range read.
        with fs.open(WELL + name, 'rb', cache_type='none') as f, h5py.File(f, 'r') as h:
            d = h['t0_fields/density']
            rho = d[0, d.shape[1] - 1]
        np.save(os.path.join(out, f'mhd256_Ma{ma}_Ms{ms}_tlast_rho.npy'), rho.astype(np.float32))
        print(name, flush=True)


def sky(out):
    for name, base in SKY.items():
        dest = os.path.join(out, name)
        if not os.path.exists(dest):
            urllib.request.urlretrieve(base + name, dest)
        print(name, os.path.getsize(dest), flush=True)


if __name__ == '__main__':
    kind, out = sys.argv[1], sys.argv[2]
    outside_repo(out)
    os.makedirs(out, exist_ok=True)
    {'well': well, 'sky': sky}[kind](out)
