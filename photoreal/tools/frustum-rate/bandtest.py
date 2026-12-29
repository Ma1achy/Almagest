"""bandtest.py <capture> <frame> <x,y,w,h> [kind]: the same dust seen through more transparent bands (extinction scaled) and by its own glow (far infrared: light = column).
Stand-in for real band captures: light inside a segment keeps the optical self-absorption."""
import sys, numpy as np, study as S
v, k = sys.argv[1], int(sys.argv[2]); S.CROP = [int(a) for a in sys.argv[3].split(',')]; kind = sys.argv[4] if len(sys.argv) > 4 else 'exact'
m = S.meta(v); k0 = np.array(m['camera'][k]['kext'][:3], 'f4'); ref, st = S.load(v, k, kind), S.load(v, k, 'steps'); lv = lambda x, w: 255 * np.clip(.4 * x / w, 0, 1) ** (1 / 2.2)
for name, s, glow in (('optical', 1., 0), ('K 0.11', .11, 0), ('mid-IR 0.03', .03, 0), ('UV 2.6', 2.6, 0), ('far-IR glow', 1e-3, 1)):
    g = ref.copy()
    if glow: g[..., :3] = g[..., 3:4]
    kx = k0 * s; full = S.compose(g, kx)[0]; w = np.median(full); X = lv(S.upsample(full), w)
    for n, c in {'1:2 4.8:4': [(1, 2), (4.8, 4)], '1:2': [(1, 2)], '2.9:2 10.5:4': [(2.9, 2), (10.5, 4)], '2.9:2': [(2.9, 2)], '4.8:2': [(4.8, 2)], '8:2': [(8, 2)]}.items():
        a = lv(S.upsample(S.graded(g, kx, m['radii'], c, S.CROP[:2], order=3)[0]), w); print(f"{name:12s} {n:14s} work {S.work(st, m['radii'], c):.2f} {S.show(S.score(a, X))} texture {np.round(S.bands(a, X), 2)}", flush=True)
