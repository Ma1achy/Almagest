"""Ten objects of one kind side by side: python3 seeds.py young|double|tail|plume 'PATH%d.npz' OUT.png"""
import sys
import numpy as np
from PIL import Image
import develop as D, radio, scenes, yso
from march import render, flat

W, H, COLS = 800, {'young': 260, 'double': 440, 'plume': 440, 'tail': 440}, 2


def one(kind, path, i):
    h = H[kind]; g = np.random.default_rng(i * 17 + 3)
    if kind == 'young':
        a = yso.load(path); L = scenes.lines(a['light']); nz, ny, nx = L.shape[1:]; r = np.sqrt(((np.arange(ny) + .5) / ny * 2 - 1)[None, :]**2 + ((np.arange(nz) + .5) / nz * 2 - 1)[:, None]**2); w = np.clip((1 - r) / .4, 0, 1)[..., None]; v = np.concatenate([L * a['dx'] * w * w * (3 - 2 * w), np.zeros((1,) + L.shape[1:], np.float32)]).transpose(1, 2, 3, 0).astype(np.float32); t = g.uniform(-.5, .5); view = [t, 1, g.uniform(-.2, .2)]; ext = (0, 0, 0)
    else:
        S = radio.load(path); S = S if kind == 'tail' else radio.join(S, S)
        t = np.radians(g.uniform(50, 88)); f = g.uniform(0, 6.28); view = [.17, .3, .94] if kind == 'tail' else [np.cos(t), np.sin(t) * np.cos(f), np.sin(t) * np.sin(f)]; v = np.concatenate([radio.light(S, view, 1.2, beam=.8 if kind == 'plume' else .97), np.zeros(S['p'].shape + (1,), np.float32)], -1); nz, ny, nx = v.shape[:3]; ext = (0, 0, 0)
    a = g.uniform(-.35, .35); f = np.asarray(view) / np.linalg.norm(view); r = np.array([1., 0, 0]) - f[0] * f; r /= np.linalg.norm(r); up = np.cross(r, f) * np.cos(a) + r * np.sin(a); cam, half = flat([nx / 2, ny / 2, nz / 2], view, up, nx * (1. if kind == 'tail' else np.sqrt(1 - f[0]**2) * 1.02)); im = render(v, ext, cam, W, h, 1, .7, True, half)
    if kind == 'young': c = im[..., :1] * D.HA + im[..., 1:2] * D.S2 + im[..., 2:3] * D.O3; return D.glare(c * 1.3 / np.percentile(c.max(-1), 99.), reach=200) + yso.field(W, h, i)
    c = radio.colour(im); q = (nx / 2, h / 2); bg = D.sky(W, h, .9, i + 40, stars=900, faint=24, bright=13, gal=50000); bg = bg / np.percentile(bg.max(-1), 99.7) * .3
    if kind != 'tail': bg = bg + radio.host(W, h, (W / 2, h / 2), 22, .25)
    return D.glare(c * 1.1 / np.percentile(c.max(-1), 97. if kind == 'plume' else 97.8), core=1.5, wing=.08, reach=200) + bg


if __name__ == '__main__':
    kind, pat, out = sys.argv[1:4]; h = H[kind]; o = Image.new('RGB', (W * COLS + 6, (h + 6) * 5), '#101010')
    for i in range(10): o.paste(Image.fromarray((np.clip(D.film(one(kind, pat % (i + 1), i + 1)), 0, 1) * 255).astype(np.uint8)), ((i % COLS) * (W + 6), i // COLS * (h + 6)))
    o.save(out)
