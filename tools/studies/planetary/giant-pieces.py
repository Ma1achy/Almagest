#!/usr/bin/env python3
"""A piece of weather after its waves were rounded beside the same without loss, both lit and seen as the old maker does (near.py of cloud/planet-giants).
giant-pieces.py DIR OLD WEATHER WIDTH name [name ...]     DIR: what giant-pieces.ts wrote; OLD, WEATHER: folders of planet-giants and planet-atmospheres. The rounded one is as the engine reads it: without the grain of the haze in clearings. Writes DIR/name.png: whole, rounded, ten times their difference."""
import json, sys
import numpy as np
d, w, names = sys.argv[1], int(sys.argv[4]), sys.argv[5:]; sys.path[:0] = [sys.argv[2], sys.argv[3]]
import near as N, giants as G
from light import film, glare, save
DEPTHS, DYES, ICE = np.log(np.array([1.2, 4, 12, 36]) / 1.2) / np.log(30), [0, .5, 1.3, 2.8, 5.5], None
for name in names:
    m = json.load(open(f'{d}/{name}.json')); kind, _, _, _, off, eye, look, fov = N.SHOTS[name]; c, e, n = np.array(m['axes']).reshape(3, 3); R, km = m['radiusKm'], m['km']; ny, nx = m['ny'], m['nx']; X, Y = np.meshgrid((np.arange(nx) + .5) * km - nx * km / 2, ny * km / 2 - (np.arange(ny) + .5) * km); r = np.hypot(X, Y) + 1e-9
    P = np.cos(r / R)[..., None] * c + (np.sin(r / R) / r)[..., None] * (X[..., None] * e + Y[..., None] * n); at = [np.degrees(np.arctan2(c[1], c[0])), np.degrees(np.arcsin(c[2]))]; sun = N.unit(at[0] + off[0], off[1]) if name == 'spot' else N.unit(*off); mu0 = P @ sun; E, Q = sun @ e, sun @ n; ll = np.sqrt(np.maximum(1 - mu0**2, 1e-6)); out = []
    for f in ('.old.u8', '.u8'):
        b = np.fromfile(f'{d}/{name}{f}', np.uint8).reshape(-1, ny, nx).astype(np.float32) / 255; h = m['low'] + b[2] * (m['high'] - m['low']); q = lambda x: x.astype(np.float32)
        sh = N.shadows(h, km, E / ll, -Q / ll, mu0 / ll); gy, gx = np.gradient(h, km); lit = np.where(mu0 > 0, np.clip(1 - (gx * E - gy * Q) / np.maximum(mu0, .04), .1, 2.2), 1) * (.16 + .84 * sh); clear = b[3] if m['planes'] > 3 else 0 * b[0]
        p = dict(c=q(np.interp(b[0] * m['cloud'], np.arange(4), DEPTHS)), d=q(np.interp(b[1] * m['dye'], np.arange(5), DYES)), h=q(h), lit=q(lit), open=q(clear), n2=q((b[4] - .8) / .2 if len(b) > 4 else 0 * b[0]), axes=(c, e, n), km=km, R=R, kind=kind, sun=sun)
        I = N.view(p, eye, look, fov, w, w if eye[0] == 0 else w * 3 // 5, 1, up=(0, 1, 0) if eye[0] == 0 else None); out.append(film(glare(I), G.exposure(kind) * (1.5 if eye[0] == 0 else 1.1)))
    a, b = out; t = np.abs(a - b) * 255; print(name, f'screen values apart: mean {t.mean():.2f}, 99 of 100 under {np.percentile(t, 99):.1f}, greatest {t.max():.0f}', flush=True); save(f'{d}/{name}.png', np.concatenate([a, b, np.clip(.5 + 10 * (b - a), 0, 1)], 1))
