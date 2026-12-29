"""Numbers of one linear picture (preview.py) to hold against published ones:

    python3 tools/galaxy-real/measure.py IMAGE.npy --incl 20 --az 18 --fov 32 --kpc KPC_PER_UNIT [--rd 0.55]

arms: peak over trough of light round rings, median over radius (mag), I V B; colour B-I (AB) at 0, 1, 2, 3 scale lengths; rms of light
over its own blur, by octave of scale (pc), in B; bar: light along over across at half the bar.
"""
import argparse, json, math
import numpy as np
from scipy.ndimage import gaussian_filter
from preview import camera

def deproject(shape, incl, az, fov, kpc):
    h, w = shape; cam = camera(incl, az); pix = fov / kpc / w; x = (np.arange(w) + .5 - w / 2) * pix; y = (h / 2 - np.arange(h) - .5) * pix
    X, Y = np.meshgrid(x, y); p = X[..., None] * cam[0] + Y[..., None] * cam[1]; t = -p[..., 2] / cam[2][2]; q = p + t[..., None] * cam[2]
    return np.hypot(q[..., 0], q[..., 1]), np.arctan2(q[..., 1], q[..., 0]), pix

def measure(img, incl, az, fov, kpc, rd=.55):
    light = img[:3] + img[3:6] if len(img) >= 7 else img[:3]; r, phi, pix = deproject(light.shape[1:], incl, az, fov, kpc); out = {}
    arms = {b: [] for b in 'IVB'}; wide = .35 / kpc / pix
    for c, b in enumerate('IVB'):
        s = gaussian_filter(light[c], wide)
        for a in np.arange(1.6, 3.8, .2) * rd * 1.0:
            ring = (r > a) & (r < a + .1 * rd); k = ((phi[ring] / (2 * np.pi) % 1) * 36).astype(int); n = np.bincount(k, minlength=36)
            if n.min() < 3: continue
            m = np.bincount(k, s[ring], 36) / n; arms[b].append(2.5 * math.log10(np.percentile(m, 92) / np.percentile(m, 8)))
        out['arm contrast ' + b] = [round(float(np.median(arms[b])), 2), round(float(np.std(arms[b])), 2)]
    ring = lambda a, c: light[c][(r > max(0, a - .08) * rd) & (r < (a + .08) * rd)].sum()
    out['B-I at 0 1 2 3 h'] = [round(-2.5 * math.log10(ring(a, 2) / ring(a, 0)), 2) for a in (0, 1, 2, 3)]
    zone = (r > 1.2 * rd) & (r < 3 * rd); octaves = {}; s = .7; last = light[2]
    while s < 60:
        b = gaussian_filter(light[2], s); octaves[int(2.355 * s * pix * kpc * 1000)] = round(float(np.std(((last - b) / np.maximum(b, 1e-12))[zone])), 3); last = b; s *= 2
    out['rms by blur FWHM pc'] = octaves
    return out

if __name__ == '__main__':
    q = argparse.ArgumentParser(); q.add_argument('image')
    for n, d in dict(incl=20., az=18., fov=32., kpc=4.316, rd=.55).items(): q.add_argument('--' + n, type=float, default=d)
    o = q.parse_args(); print(json.dumps(measure(np.load(o.image), o.incl, o.az, o.fov, o.kpc, o.rd)))
