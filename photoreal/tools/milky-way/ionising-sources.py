"""Check WHAM and Finkbeiner in Rayleigh and estimate Q from source apertures.

Arguments: earth-view directory, LAMBDA H-alpha FITS. Uses sky.py dependencies.
Apertures are Galactic l,b (deg), outer radius (deg), distance (pc).
These fluxes include projected neighbours and foreground extinction. They
are checks on the order of magnitude, not intrinsic stellar luminosities.
"""
import sys
from pathlib import Path

import astropy.units as u
import astropy_healpix as hp
from astropy.io import fits
import numpy as np

root = Path(sys.argv[1]) / "hips"
for survey in ["wham_halpha", "halpha_finkbeiner"]:
    image = fits.getdata(root / f"gc60x40_car_{survey}.fits")
    # 2.4 arcmin CAR pixels, central 10 x 10 degrees.
    print(survey, "central mean (R)", np.nanmean(image[375:625, 625:875]))

sky = fits.getdata(sys.argv[2], 1)["TEMPERATURE"]
lon, lat = hp.healpix_to_lonlat(np.arange(sky.size), 512, order="nested")
x, y, z = np.cos(lat.value)*np.cos(lon.value), np.cos(lat.value)*np.sin(lon.value), np.sin(lat.value)
print("source, aperture mean (R), annulus median (R), apparent Q (1e49/s)")
for name, l, b, radius, d in [
    ("Sh 2-27", 5.8, 23.7, 5, 135),
    ("Gum", 258, -6.6, 22.7, 450),
    ("Sh 2-117", 85, -.5, 3, 800),
    ("Sh 2-264", 195, -12, 5, 400),
    ("Orion A", 209, -19, 2, 400),
    ("Orion-Eridanus", 190, -30, 20, 400),
]:
    # Equal-area HEALPix centres, local background at 1–1.5 radii.
    phi, theta = np.radians([l, b])
    cosine = (x*np.cos(phi) + y*np.sin(phi))*np.cos(theta) + z*np.sin(theta)
    inner = cosine > np.cos(np.radians(radius))
    background = np.median(sky[(~inner) & (cosine > np.cos(np.radians(1.5 * radius)))])
    # 1 R = 10^6/(4 pi) photons cm^-2 s^-1 sr^-1, 0.45 Ha photons
    # per Case B recombination at 10,000 K. The two factors of 4 pi cancel.
    area = hp.nside_to_pixel_area(512).to_value(u.sr)
    q = np.sum(sky[inner] - background, dtype=float) * area * 1e6 * (d * 3.085677581e18)**2 / .45
    print(name, *(f"{x:.3g}" for x in (sky[inner].mean(), background, q / 1e49)))
