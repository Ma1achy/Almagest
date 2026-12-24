"""Matched sky statistics on MW_SHEET_DIR outputs (no image corrections).

Arguments: eso0932a.jpg, directory of GNILC FITS byte ranges planck<offset>,
Edenhofer mean_and_std_healpix.fits, then one or more MW_SHEET_DIR paths. Uses ESO-CENTRING.md rotation.
"""
from pathlib import Path
import sys

from astropy.io import fits
import healpy as hp
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

eso = np.asarray(Image.open(sys.argv[1]).convert('RGB'))
chunks = Path(sys.argv[2])
with fits.open(chunks/'planck0') as fitsfile:
    assert fitsfile[1].header['ORDERING'] == 'RING'
    offset = fitsfile[1].fileinfo()['datLoc']
planck = np.empty(12*2048**2, dtype=np.float32)
for i in range(0, 402664320, 10000000):
    data = (chunks/f'planck{i}').read_bytes()
    start, end = max(0, (i-offset)//8), min(len(planck), (i+len(data)-offset)//8)
    planck[start:end] = np.frombuffer(data, '>f4', 2*(end-start), max(0, offset-i))[::2]

# Integrate the original NESTED shells with no angular interpolation.
# The local file stops partway through MEAN. Continue at its byte
# boundary, keeping at most one 3 MiB shell and one range in memory.
edges = np.fromfile(chunks/'eden3246399360', '>f4', 517, offset=11520)
eden = np.zeros(12*256**2)
with open(sys.argv[3], 'rb') as source:
    source.seek(5760)
    remaining = b''
    start = Path(sys.argv[3]).stat().st_size
    for dr in np.diff(edges):
        n = 4 * len(eden)
        data = source.read(n)
        if len(data) < n:
            if len(remaining) < n-len(data):
                block = (chunks/f'eden{start}').read_bytes()
                remaining += block
                start += len(block)
            need = n-len(data)
            data += remaining[:need]
            remaining = remaining[need:]
        eden += np.frombuffer(data, '>f4') * dr

rotation = np.array([[.997999, -.055636, .030029], [.056195, .998256, -.018112],
                     [-.028969, .019763, .999385]])
t = np.tan(np.radians(20))/80
y, x = np.mgrid[79.5:-80:-1, 38.5:-39:-1]*t
b = np.degrees(np.arctan(y[:, 0]))


def measure(av, rgb):
    profile = np.sort(av, axis=1)[:, av.shape[1]//2]
    width = np.ptp(b[profile >= profile.max()/2])
    region = av[abs(b) < 5]
    # Half-power shoulders of the median profile, linear display RGB.
    edge = (profile >= .25*profile.max()) & (profile < .75*profile.max())
    c = rgb[edge]/255.
    linear = np.where(c < .04045, c/12.92, ((c+.055)/1.055)**2.4)
    colour = linear[..., 2].mean()/linear[..., 0].mean()
    return [width, *np.percentile(region, [10, 50, 90, 99]), np.std(np.log10(region)), slope(av), colour]


def slope(av):
    a = av[abs(b) < 10]
    window = np.outer(np.hanning(len(a)), np.hanning(a.shape[1]))
    power = abs(np.fft.fft2((a-np.average(a, weights=window))*window))**2
    k = np.rint(np.hypot(np.fft.fftfreq(len(a))[:, None], np.fft.fftfreq(a.shape[1]))*len(a))
    bins = np.arange(3, 19)
    return -np.polyfit(np.log(bins), np.log([power[k == i].mean() for i in bins]), 1)[0]



print('lon source FWHM A10 A50 A90 A99 log10_std beta edge_B/R')
for l in [0, 30, 90, 180, 270, 330]:
    lon = np.radians(l)+np.arctan(x)
    lat = np.arctan2(y, np.sqrt(1+x*x))
    vec = np.stack([np.cos(lon)*np.cos(lat), np.sin(lon)*np.cos(lat), np.sin(lat)])
    av = 3.1*1.49e4*planck[hp.vec2pix(2048, *vec)]
    u, v, w = np.einsum('ij,ihw->jhw', rotation, vec)
    coords = [1500-3000/np.pi*np.arcsin(w), 3000-3000/np.pi*np.arctan2(v, u)]
    rgb = np.stack([map_coordinates(c, coords, order=1, mode='grid-wrap') for c in eso.transpose(2,0,1)], -1)
    def report(label, a, c):
        print(l, label, *(f'{z:.4g}' for z in measure(a, c)))
    print(l, 'Edenhofer_beta', round(slope(eden[hp.vec2pix(256, *vec, nest=True)]), 4))
    report('Planck/ESO', av, rgb)
    for path in map(Path, sys.argv[4:]):
        tau = np.fromfile(path/f'tau_{l}_0.f32', 'f4').reshape(160, 240)
        display = Image.open(path/f'display_{l}_0.png').convert('RGB')
        display = display.resize((240, 160), Image.Resampling.BOX)
        report(path.name, 1.086*tau[:, 81:159], np.asarray(display)[:, 81:159])

# Calibrate the vertical coordinate scale on the same angular grid and
# latitude mask as the directional check, with a one-pixel Gaussian beam.

f = 160/np.tan(np.radians(34))
y, x = np.mgrid[-159.5:160, -239.5:240]/f
b = np.arctan2(y, np.hypot(x, 1))
mask = (abs(b) > np.radians(3)) & (abs(b) < np.radians(30)) & (abs(x) < np.tan(np.radians(30)))
ratios = []
for l in [0, 180, 90, 270]:
    a = np.radians(l)+np.arctan(x)
    v = [np.cos(a)*np.cos(b), np.sin(a)*np.cos(b), np.sin(b)]
    for name, field in [('Planck', planck[hp.vec2pix(2048, *v)]), ('Eden', eden[hp.vec2pix(256, *v, nest=True)])]:
        g = gaussian_filter(np.log(np.maximum(field, 1e-10)), 1)
        gy, gx = np.gradient(g-gaussian_filter(g, 6))
        ratios.append((gx[mask]**2).sum()/(gy[mask]**2).sum())
        print('gradient', name, l, ratios[-1])
print('mean gradient ratio', np.mean(ratios))
