"""Linear light to a picture, as a camera does: glare with wide wings, exposure, a film-like curve. No survey stretch."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'jets-nuclei'))
from look import sky, label, grid, font, _bb  # star field, captions


def conv(im, k):
    """Convolve with a kernel of any size, reflected borders."""
    h, w = im.shape[:2]; m = min(k.shape[0] // 2, h - 1, w - 1); c = k.shape[0] // 2; k = k[c - m:c + m + 1, c - m:c + m + 1]; q = np.pad(im, ((m, m), (m, m), (0, 0)), 'reflect'); H, W = q.shape[:2]; K = np.zeros((H, W), np.float32); K[:2 * m + 1, :2 * m + 1] = k; F = np.fft.rfft2(np.roll(K, (-m, -m), (0, 1)))
    return np.stack([np.fft.irfft2(np.fft.rfft2(q[..., c]) * F, (H, W))[m:m + h, m:m + w] for c in range(im.shape[2])], -1).clip(0).astype(np.float32)


def glare(im, core=1.3, wing=.10, r0=3., slope=2.4, reach=500):
    """Core of `core` pixels full width with share 1-wing, and wings falling as r^-slope with share `wing`. Unit sum: no light is made."""
    n = 2 * reach + 1; y, x = np.indices((n, n)) - reach; r2 = (x * x + y * y).astype(np.float32); g = np.exp(-r2 / (2 * (core / 2.355)**2)); a = (1 + r2 / r0**2)**(-slope / 2) * np.clip(1 - np.sqrt(r2) / reach, 0, 1); return conv(im, ((1 - wing) * g / g.sum() + wing * a / a.sum()).astype(np.float32))


# camera's view of a lit colour: narrow lines are more saturated than film can hold, so mix a little across layers before the curve
MIX = np.array([[.90, .08, .02], [.07, .86, .07], [.02, .08, .90]], np.float32)


def film(x, white=6.):
    """x = 1 is a bright mid tone. Shoulder rolls to white at about `white` stops of overexposure; each layer has its own curve, so
    strong light bleaches by itself while the fall-off keeps its colour."""
    x = np.maximum(x @ MIX.T, 0); y = 1 - np.exp(-x * (1 + x * .15) / (1 + .12 * x)); y = np.clip(y, 0, 1); return np.where(y < .0031308, 12.92 * y, 1.055 * y**(1 / 2.4) - .055)


def save(rgb, path, seed=0):
    Image.fromarray(np.clip(film(rgb) * 255 + np.random.default_rng(seed).random(rgb.shape[:2])[..., None], 0, 255).astype(np.uint8)).save(path)


# line colours for the eye, linear sRGB of a unit of energy, desaturated to fit the screen (PRIOR; from the CIE curves)
HA = np.array([1., .035, .16]) * 1.   # 656 nm with H-beta at a third and H-gamma: pinkish red
S2 = np.array([1., .09, .02])         # 672 nm with [O I] 630 nm: orange-red
O3 = np.array([.10, 1., .62])         # 496 and 501 nm
EXT = np.array([.80, .77, .77, .78, 1.12, 1.33])  # extinction at Ha, [S II], [O III]->green later, then R G B, over V
EXT[2] = 1.10
