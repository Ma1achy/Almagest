"""Resample Galactic references on the MW spec's tangent plane (no renders)."""
from pathlib import Path
import sys

import astropy.units as u
import astropy_healpix as hp
from astropy.io import fits
import numpy as np

# Arguments: earth-view directory, PR2 GNILC tau353 FITS, LAMBDA H-alpha FITS.
root = Path(sys.argv[1]) / 'hips'
tau = fits.getdata(sys.argv[2], 1)['TAU353']
halpha = fits.getdata(sys.argv[3], 1)['TEMPERATURE']
sfd = fits.getdata(root / 'gc60x40_car_sfd98_ebv.fits')
gaia = [fits.getdata(root / 'gaia_dr3_flux_linear' / f'allsky_car_3600x1800_gaiadr3_flux_{b}.fits')
        for b in ['G', 'Bp', 'Rp']]

t = np.tan(np.deg2rad(20)) / 80
n = round(np.tan(np.deg2rad(10)) / t)
y, x = np.mgrid[-79.5:80, .5-n:n] * t
lat = np.rad2deg(np.arctan(y))
core = abs(lat) < 5
box = core & (abs(np.arctan(x)) < np.deg2rad(5))
print('l,b G/G0 BP/RP Ha/Ha0 FWHM logStd dark medianAv matchedPlanck matchedSFD')
for l, b in [(l, 0) for l in [0, 30, 90, 180, 270, 330]] + [(0, b) for b in [5, -5, 20, -20, 90, -90]]:
    a = np.deg2rad(b)
    lon = np.deg2rad(l) + np.arctan2(x, np.cos(a) - y*np.sin(a))
    dec = np.arcsin((np.sin(a) + y*np.cos(a)) / np.sqrt(1 + x*x + y*y))
    av = tau[hp.lonlat_to_healpix(lon*u.rad, dec*u.rad, 2048, order='ring')] * 1.49e4 * 3.1
    ha = halpha[hp.lonlat_to_healpix(lon*u.rad, dec*u.rad, 512, order='nested')][box].mean()
    i = np.rint(1799.5 - np.rad2deg(lon)*10).astype(int) % 3600
    j = np.rint(899.5 + np.rad2deg(dec)*10).astype(int)
    g, bp, rp = [img[j, i][box].mean() for img in gaia]
    if l == b == 0:
        g0, ha0 = g, ha
    # Gaia DR3 documentation §5.4.1, AB zero points in electrons/s.
    colour = bp/rp * 10**(-.4 * (25.354 - 25.104))
    profile = np.sort(av, axis=1)[:, n]
    width = np.ptp(lat[:, 0][profile >= .5 * profile.max()])
    # SFD cutout covers only part of some footprints. Compare matched pixels.
    i = np.rint(749 - ((np.rad2deg(lon)+180)%360-180)/.04).astype(int)
    j = np.rint(499 + np.rad2deg(dec)/.04).astype(int)
    ok = core & (i >= 0) & (i < 1500) & (j >= 0) & (j < 1000)
    matched = [np.median(av[ok]), 3.1*np.median(sfd[j[ok], i[ok]])] if ok.any() else []
    values = [g/g0, colour, ha/ha0, width, np.std(np.log10(np.maximum(av[core], .001))),
              np.mean(av[core] > 1), np.sort(av[core])[core.sum()//2], *matched]
    print(f'{l},{b}', *(f'{v:.4g}' for v in values))
