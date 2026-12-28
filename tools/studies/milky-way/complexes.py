"""Fit cloud substructure from Edenhofer 2024 (doi:10.5281/zenodo.10658339).

Run in photoreal with mean_and_std_healpix.fits and a directory containing
the missing byte ranges named eden<offset> (including eden3246399360).
Use --plane after the two paths for the fitted midplane coefficients.
Otherwise the output is dimensionless mixture parameters.
"""
import json
from pathlib import Path
import sys

import healpy as hp
import numpy as np

source, chunks = map(Path, sys.argv[1:3])
edges = np.fromfile(chunks/'eden3246399360', '>f4', 517, offset=11520)
assert np.all(np.diff(edges) > 0)


def sample(shell, pixel):
    offset = 5760 + 4*(shell*12*256**2+pixel)
    first = source.stat().st_size
    files = np.where(offset < first, 0, first + ((offset-first)//10000000)*10000000)
    out = np.empty(len(offset))
    for start in np.unique(files):
        take = files == start
        data = np.memmap(source if not start else chunks/f'eden{start}', '>f4', mode='r')
        out[take] = data[(offset[take]-start)//4]
    return out


def fit(c):
    l, b, pa = np.radians([c['l'], c['b'], c['paDeg']])
    ray = np.array([np.cos(b)*np.cos(l), np.cos(b)*np.sin(l), np.sin(b)])
    east = np.array([-np.sin(l), np.cos(l), 0])
    north = np.cross(ray, east)
    axes = np.array([north*np.cos(pa)+east*np.sin(pa), east*np.cos(pa)-north*np.sin(pa), ray])
    major, minor = c['dPc']*np.tan(np.radians([c['majDeg'], c['minDeg']]))/np.sqrt(8*np.log(2))
    # Fit in the catalogue ellipsoid. The Gaussian window assigns material
    # to this complex rather than unrelated clouds on the same sightline.
    # Equal-volume Cartesian quadrature in parent coordinates.
    x = np.mgrid[-3.875:4:.25, -3.875:4:.25, -3.875:4:.25].reshape(3, -1).T
    xyz = (x * [major, minor, minor]) @ axes + c['dPc']*ray
    shell = np.searchsorted(edges, np.linalg.norm(xyz, axis=1))-1
    valid = (shell >= 0) & (shell < len(edges)-1)
    x = x[valid]
    w = sample(shell[valid], hp.vec2pix(256, *xyz[valid].T, nest=True)) * np.exp(-.5*np.sum(x*x, axis=1))
    w /= w.sum()
    # Weighted EM starting in sky quadrants. If the minor sigma
    # spans fewer than two HEALPix samples split only the long axis.
    mu = np.array([[a, b, 0.] for a in (-.5, .5) for b in (-.5, .5)])
    if minor < 2 * c['dPc'] * hp.nside2resol(256):
        mu = np.array([[-.5, 0., 0.], [.5, 0., 0.]])
    var, mass = np.ones_like(mu), np.full(len(mu), 1/len(mu))
    # Never infer a feature narrower than one radial or angular sample.
    floor = (c['dPc'] * np.array([hp.nside2resol(256)]*2 + [np.median(np.diff(np.log(edges)))])
             / [major, minor, minor])**2
    for _ in range(32):
        p = np.array([m*np.exp(-.5*np.sum((x-u)**2/v, axis=1))/np.sqrt(v.prod())
                      for m, u, v in zip(mass, mu, var)])
        p *= w / p.sum(axis=0)
        mass = p.sum(axis=1)
        mu = (p @ x)/mass[:, None]
        var = np.maximum(floor, (p @ (x*x))/mass[:, None]-mu**2)
    return np.round(np.column_stack([mass, mu, np.sqrt(var)]), 6).tolist()


if "--plane" not in sys.argv:
    clouds = json.loads(Path('src/makers/cosmos/galaxy/physics/data/gas/local-ism.json').read_text())['clouds']
    print('{\n' + ',\n'.join('  ' + json.dumps(c['name']) + ': ' + json.dumps(fit(c), allow_nan=False)
                             for c in clouds) + '\n}')
    sys.exit()

# Local disc corrugation from ≤ 1.1 kpc, fitting dust height as a function
# of Cartesian in-plane position (positive x away from Galactic centre).
# The 10 pc Cartesian cells oversample the narrowest 100 pc map resolution.
xy = np.arange(-1100, 1101, 10)
x, y = np.meshgrid(xy, xy)
mask = np.hypot(x,y) <= 1100
x, y = x[mask], y[mask]
col = np.zeros(len(x))
mom = np.zeros(len(x))
for z in np.arange(-295, 300, 10):
    r = np.sqrt(x*x + y*y + z*z)
    i = np.searchsorted(edges, r)-1
    sky = hp.vec2pix(256, -x, y, np.full_like(x, z), nest=True)
    d = sample(np.maximum(i,0), sky)
    d[i<0] = 0
    col += d
    mom += d*(z+20.8)
z = mom / col
for limit in (300, 500, 800, 1100):
    take = np.hypot(x,y)<limit
    a = np.stack([np.ones_like(x), x, y],1)[take]
    w = np.sqrt(col[take])
    coef = np.linalg.lstsq(a*w[:,None], z[take]*w, rcond=None)[0]
    print(limit,coef,np.degrees(np.arctan(np.linalg.norm(coef[1:]))),file=sys.stderr)
# Compare on withheld 100 pc patches.
hold = (np.floor_divide(x,100)+3*np.floor_divide(y,100))%5 == 0
for n in range(1, 10):
    a = np.stack([(x/1100)**i * (y/1100)**j for i in range(n+1) for j in range(n+1-i)],1)
    w = np.sqrt(col)
    def solve(m):
        return np.linalg.lstsq(a[m]*w[m,None],z[m]*w[m],rcond=None)[0]
    rmse = np.sqrt(np.average((a[hold] @ solve(~hold) - z[hold])**2, weights=col[hold]))
    print(n,rmse,solve(slice(None))[0],file=sys.stderr)
    if n == 9:
        print(json.dumps(np.round(solve(slice(None)),4).tolist()))
