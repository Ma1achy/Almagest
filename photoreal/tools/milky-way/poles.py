"""MW dust heights from Edenhofer et al. 2024, doi:10.5281/zenodo.10658339.

Pass mean_and_std_healpix.fits. For a truncated local copy, also pass
the remainder of MEAN and the FITS tail containing RADIAL PIXEL BOUNDARIES.
All files are opened read-only. No conversion from Zhang E to A_V is
needed for the location of the maximum or the normalized second moment.
"""
import sys
from pathlib import Path

import astropy_healpix as hp
from astropy.io import fits
import numpy as np

source = Path(sys.argv[1])
n = 12 * 256**2
if len(sys.argv) == 2:
    with fits.open(source) as hdus:
        bounds = hdus['RADIAL PIXEL BOUNDARIES'].data.field(0)
        offset = hdus['MEAN'].fileinfo()['datLoc']
else:
    # Extension header followed by one float32 column, 517 radial edges.
    tail = Path(sys.argv[3]).read_bytes()
    offset = 5760
    bounds = np.frombuffer(tail, '>f4', 517, tail.index(b'XTENSION') + 2880)
r = (bounds[1:] + bounds[:-1]) / 2
assert len(r) == 516 and np.all(np.diff(bounds) > 0)


def shells():
    # At most one HEALPix shell in memory, including across a split file.
    with source.open('rb') as f:
        f.seek(offset)
        with (Path(sys.argv[2]) if len(sys.argv) > 2 else source).open('rb') as remainder:
            for _ in r:
                buf = f.read(n*4)
                if len(buf) < n*4 and len(sys.argv) > 2:
                    buf += remainder.read(n*4-len(buf))
                if len(buf) != n*4:
                    raise ValueError('Incomplete MEAN extension')
                yield np.frombuffer(buf, '>f4')


lon, lat = hp.healpix_to_lonlat(np.arange(n), 256, order='nested')
x = np.cos(lat.value)*np.cos(lon.value)
y = np.cos(lat.value)*np.sin(lon.value)
z = np.sin(lat.value)
polar = {sign: (abs(x) < np.tan(np.deg2rad(5))*sign*z) & (abs(y) < np.tan(np.deg2rad(10))*sign*z)
         for sign in [1, -1]}
profiles = {sign: [] for sign in polar}

# Compare to local diffuse dust within an 800 pc cylinder, |z| < 600 pc.
# Take one ray per nested nside=64 parent, volume-weighted by d² Δd.
total = second = 0.
for d, dr, row in zip(r, np.diff(bounds), shells()):
    for sign, mask in polar.items():
        profiles[sign].append(np.median(row[mask]))
    height = d*z[::16] + 20.8
    inside = (d*np.cos(lat.value[::16]) < 800) & (abs(height) < 600)
    mass = row[::16] * dr * d*d * inside
    total += mass.sum(dtype=np.float64)
    second += (mass * height**2).sum()
print(f'Local rms about the Galactic plane {np.sqrt(second/total):.1f} pc')

# Smooth the angular median by one shell thickness (35 pc, Zucker+2022).
# Search for the nearby peak in each 20 by 10 degree polar aperture.
for sign, values in profiles.items():
    median = np.array(values)
    peak = max(range(90, 400), key=lambda d: np.mean(median[abs(r-d) < 17.5]))
    print(f'b={sign*90:+d} peak near {peak} pc')
