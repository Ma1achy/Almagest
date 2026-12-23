"""Where a sample lands, in pixels from where it should, for five ways to hold a ray. Truth: mpmath with 60 digits.

    python3 precision.py [OUT.json]

Schemes (GPU numbers are f32, CPU numbers f64, as in the engine):
  galaxy    eye and sample as f32 galaxy coordinates (before nested frames)
  camera    origin at the camera; direction = f32(axis + offset); sample = direction * t (nested frames today)
  target64  origin on the axis at the target's depth, held in f64; sample = offset * D + direction * s; the axis is an f64 unit vector
  locked    the same, but the axis is DEFINED by the target: the camera holds the target's address and a small offset in units of the view
"""
import json, sys
import numpy as np
import mpmath as mp
mp.mp.dps = 60
f32, f64 = np.float32, np.float64
PC = 3.0856775814913673e16
TARGETS = {'Moon': 3.844e8, 'Mars': 7.8e10, 'star, 10 pc': 10 * PC, 'nebula, 410 pc': 410 * PC, 'Galactic centre': 8200 * PC, 'M31': 7.8e5 * PC, 'galaxy, 1 Gpc': 1e9 * PC}
FOVS = [np.pi / 2, 1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-10, 1e-12, 1e-14, 1e-16]
W = 3024
SCHEMES = ('galaxy', 'camera', 'target64', 'locked')


def frame(rng):
    """A true axis with two normals, in 60 digits."""
    a = [mp.mpf(float(x)) for x in rng.normal(size=3)]; n = mp.sqrt(sum(x * x for x in a)); a = [x / n for x in a]
    h = [mp.mpf(0), mp.mpf(0), mp.mpf(1)] if abs(a[2]) < .8 else [mp.mpf(1), mp.mpf(0), mp.mpf(0)]
    r = [a[1] * h[2] - a[2] * h[1], a[2] * h[0] - a[0] * h[2], a[0] * h[1] - a[1] * h[0]]; n = mp.sqrt(sum(x * x for x in r)); r = [x / n for x in r]
    return a, r, [r[1] * a[2] - r[2] * a[1], r[2] * a[0] - r[0] * a[2], r[0] * a[1] - r[1] * a[0]]


def trial(rng, D, fov, depth=0., eye_kpc=8.):
    """Error in pixels of each scheme for one pixel and one sample `depth` picture widths behind the target's middle."""
    A, R, U = frame(rng); pix = 2 * mp.tan(mp.mpf(fov) / 2) / W; x, y = rng.uniform(-W / 2, W / 2), rng.uniform(-W / 3, W / 3); ox, oy = mp.mpf(float(x)) * pix, mp.mpf(float(y)) * pix
    d = mp.mpf(D); s = mp.mpf(depth) * W * pix * d; t = d + s; e = [mp.mpf(float(q)) * eye_kpc * 1000 * PC for q in np.array([.8, .6, .01])]
    truth = [A[i] + ox * R[i] + oy * U[i] for i in range(3)]; rel = [q * t for q in truth]                       # from the eye, metres
    A64, R64, U64 = (np.array([f64(q) for q in v]) for v in (A, R, U)); o64 = f64(ox), f64(oy)
    def px(p, base):                                                                                             # p: f32 offset from `base`; compare across the ray
        v = [mp.mpf(float(p[i])) + base[i] - rel[i] for i in range(3)]; return float(mp.sqrt(sum(v[i] * R[i] for i in range(3)) ** 2 + sum(v[i] * U[i] for i in range(3)) ** 2) / (pix * t))
    dir32 = (A64.astype(f32) + f32(o64[0]) * R64.astype(f32) + f32(o64[1]) * U64.astype(f32)).astype(f32)
    unit = float(4730 * PC)                                                                                      # the scene's unit, so exponents are the engine's
    out = {}
    g = (np.array([f64(q) for q in e]) / unit).astype(f32); out['galaxy'] = px(f64((g + dir32 * f32(float(t) / unit)).astype(f32)) * unit, [-q for q in e])
    out['camera'] = px(f64((dir32 * f32(float(t) / unit)).astype(f32)) * unit, [0, 0, 0])
    lat = ((f32(o64[0] * D / unit) * R64.astype(f32) + f32(o64[1] * D / unit) * U64.astype(f32)) + dir32 * f32(float(s) / unit)).astype(f32)
    out['target64'] = px(f64(lat) * unit, [mp.mpf(float(q)) * d for q in A64])
    out['locked'] = px(f64(lat) * unit, [q * d for q in A])
    return out


def table(n=24, depth=1.):
    rng = np.random.default_rng(5); out = {}
    for name, D in TARGETS.items():
        for fov in FOVS:
            r = [trial(rng, D, fov, depth * rng.uniform(-1, 1)) for _ in range(n)]
            out[f'{name}|{fov:.3g}'] = {k: float(np.max([q[k] for q in r])) for k in SCHEMES}
    return out


def stretch(n=40):
    """How far from its origin a stretch stays good: error against depth in picture widths."""
    rng = np.random.default_rng(6); return {str(k): max(trial(rng, 10 * PC, 1e-9, k * rng.choice([-1, 1]))['locked'] for _ in range(n)) for k in (0, 1, 10, 100, 1000, 1e4, 1e5, 1e6)}


if __name__ == '__main__':
    t, s = table(), stretch()
    if len(sys.argv) > 1: json.dump({'table': t, 'stretch': s, 'width': W}, open(sys.argv[1], 'w'), indent=1)
    for sch in SCHEMES:
        print('\n' + sch); print(f'{"field of view, rad":>18}' + ''.join(f'{f:>10.2g}' for f in FOVS))
        for name in TARGETS: print(f'{name:>18}' + ''.join(f'{t[f"{name}|{f:.3g}"][sch]:>10.2g}' for f in FOVS))
    print('\nlocked, error against depth from the origin in picture widths:', {k: float(f'{v:.2g}') for k, v in s.items()})
