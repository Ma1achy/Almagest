"""Composite the marched light. python3 sheets.py RAW OUT"""
import sys, os
import numpy as np
from develop import *
from tables import LINES
RAW, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
KB = {"cassiopeia": 11, "old_cc": 12, "tycho": 13, "old_ia": 14}
def lines_rgb(a, which): return sum(a[..., k:k + 1] * rgb_of(np.mean(np.atleast_1d(um)))[None, None] for k, um in which)
def finish(im, seed, level=1.4, q=.985, star=1., fr=.10):
    e = expose(im, q, level); s = stars(im.shape[1], im.shape[0], seed) * star; return film(glare(im * e + s, fr), 1.)
def nebula(name, mode):
    """Same exposure and channel scaling before and after, set by the 'after' picture, so what differs is chemistry."""
    a, ref = (load(f"{RAW}/{n}.f32", len(LINES) + 1) for n in (name, name.split("-")[0] + "-after"))
    if mode == "visible": f = lambda a: lines_rgb(a, [(k, l[1]) for k, l in enumerate(LINES[:9])]); lev = 1.7
    elif mode == "narrow": f = lambda a: np.stack([a[..., 4] + a[..., 5], a[..., 3], a[..., 1]], -1); lev = 1.5
    else: f = lambda a: a[..., 9:10] * [.25, .45, 1.] + (a[..., 10:11] + a[..., 12:13]) * [.3, 1., .55] + a[..., 11:12] * [1., .45, .2]; lev = 1.5
    r = f(ref); n = np.quantile(r.reshape(-1, 3), .985, 0) if mode == "narrow" else 1.
    return film(glare(f(a) / n * expose(r / n, .985, lev) + stars(a.shape[1], a.shape[0], 5) * (.2 if mode == "infrared" else 1)), 1.)
def remnant(name, mode):
    a = load(f"{RAW}/{name}.f32", 17); N = lambda k, q=.985: a[..., k:k + 1] / max(np.quantile(a[..., k], q), 1e-30)
    if mode == "xray":      # energy as colour: low red, middle green, high blue. The rim is synchrotron light.
        w = np.array([[1., .28, .05], [1., .42, .05], [.85, .72, .05], [.18, 1., .22], [.08, .72, .75], [.05, .40, 1.], [1., .30, .12]]); im = a[..., :7] @ w; im = im / np.quantile(im.sum(-1), .985) * 1.3 + N(14) * [.035, .022, .02] + np.maximum(N(15) - .16, 0) * [.07, .13, .40]
        return finish(im, 7, 1.7, star=.25)
    if mode == "visible":   # knots: oxygen green-blue, sulphur and argon deep red; a thin hydrogen sheet at the front of a Ia
        im = N(7, .99) * rgb_of(.5007)[None, None] + N(8, .99) * rgb_of(.6725)[None, None] * 3.2
        if name in ("tycho", "old_ia"): im = N(16, .99) * rgb_of(.6563)[None, None]; return finish(im, 8, .55, .99, fr=.07)
        return finish(im, 8, 1.3, .99)
    im = N(9) * [1., .42, .12] + N(12) * [.10, .55, .60] + N(14) * [.10, .035, .05]; return finish(im, 9, 1.3, star=.2)     # new dust orange, silicon still coasting teal, swept dust dim red
ELS = [("O", 0, (.35, .75, 1.)), ("Ne", 1, (.4, 1., .9)), ("Mg", 2, (.6, 1., .4)), ("Si", 3, (.95, .9, .3)), ("S", 4, (1., .65, .2)), ("Ar + Ca", 5, (1., .45, .35)), ("Fe", 6, (1., .35, .6)), ("44Ti (coasting + shocked)", 10, (.75, .5, 1.))]
def element_map(name, k, c, title): a = load(f"{RAW}/{name}.f32", 17)[..., k:k + 1]; im = a / max(np.quantile(a, .985), 1e-30) * np.array(c); return label(film(glare(im, .06), 1.6), title)
def half(im):
    h, w = im.shape[0] // 2 * 2, im.shape[1] // 2 * 2; im = im[:h, :w]; return .25 * (im[::2, ::2] + im[1::2, ::2] + im[::2, 1::2] + im[1::2, 1::2])
names = {"cassiopeia": "Core collapse, 340 years", "old_cc": "Core collapse, 2500 years", "tycho": "Type Ia, 430 years", "old_ia": "Type Ia, 2200 years"}
def small(x): return half(x) if x.shape[0] > 1000 else x
def sheet(n):
    if n in names:
        row = []
        for m in ("xray", "visible", "infrared"): im = remnant(n, m); save(f"{OUT}/{n}-{m}.png", im); row.append(label(small(im), f"{names[n]}: {'X-ray' if m == 'xray' else m}"))
        save(f"{OUT}/{n}-elements.png", tile([[small(element_map(n, k, c, e)) for e, k, c in ELS[i:i + 4]] for i in (0, 4)])); return n, row
    for m in ("visible", "narrow", "infrared"): save(f"{OUT}/{n}-{m}.png", nebula(n + "-after", m))
    save(f"{OUT}/{n}-before-after.png", tile([[label(small(nebula(f"{n}-{b}", m)), f"{m}, {b}") for m in ("visible", "narrow", "infrared")] for b in ("before", "after")]))
    a = load(f"{RAW}/{n}-after.f32", len(LINES) + 1); pick = [(k, l) for k, l in enumerate(LINES) if k in (0, 1, 3, 4, 5, 6, 10, 13)]
    save(f"{OUT}/{n}-lines.png", tile([[label(small(film(glare(a[..., k:k + 1] / max(np.quantile(a[..., k], .985), 1e-30) * np.full(3, .9), .06), 1.5)), l[0]) for k, l in pick[i:i + 4]] for i in (0, 4)])); return n, None
if __name__ == "__main__":
    from multiprocessing import Pool
    with Pool(3) as p: rows = dict(p.imap(sheet, list(names) + ["carbon", "nitrogen"]))
    save(f"{OUT}/ages.png", tile([[rows[n][k] for n in names] for k in range(3)]))
