"""Numbers from the Python disc for tests/known.rs. python known.py > tests/known.txt (needs numpy, numba, scipy)."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
import link, model as M, march as X, swirl as SW, shots as S, feed as FD, rings as RG
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'gpu')); import export as E

d = M.Disc(**S.HERO); a = M.Disc(**{**S.HERO, 'a': .6, 'spread': 17.}, balance=False); C = np.maximum(M.channel('eye'), -198); W = np.empty((4, 4)); o = np.empty(10); g = np.random.default_rng(2); Z = np.zeros(FD.NE), np.zeros((1, 6))
def out(k, *v): print(k, *(repr(float(x)) for x in v))
for i in range(0, M.NR, 37): out('row', i, *d.R[i, :10]); out('spun', i, *a.R[i, :10])
out('law', *d.F[26:28]); out('ease', d.F[31])
for i in range(0, 2048, 61): out('eye', i, *C[i])
for i, r in enumerate(E.bands(d.F, 1e5, d.a).reshape(-1, 4)): out('clock', i, *r)
for i in range(60):
    lr, ph, z, t, ft = g.uniform(1.4, 3.4), g.uniform(-3, 9), g.uniform(-.05, .05), g.uniform(0, 1e6), g.uniform(0, .01); SW.fields(lr, ph, z, t, d.F, ft, W, o); out('field', lr, ph, z, t, ft, *o[:4])
    zz = z * math.exp(lr) * 1.5; rho = X.density(lr, ph, zz, t, d.R, d.lr0, d.lr[1] - d.lr[0], d.F, ft, W, o, *Z, *X.NOMAP)[0]; out('gas', lr, ph, zz, t, ft, math.exp(rho), o[3])
for r in (7., 12.): out('ring', r, RG.over_law(d, 6, (r,))[0])
