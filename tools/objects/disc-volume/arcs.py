"""How long the arcs are, seen face on: rings of the disc's column density, their likeness to themselves turned by an angle, and the lengths of single dark
and bright lanes. python arcs.py ['json of changes to HERO' ...]. Simulations: density 3 H long, 0.38 H wide, 1 H tall at H/r = 0.07, so 12 degrees and 8 to 1
(to 1/e^2; Beckwith, Armitage & Simon 2011); lumps lie 9 to 17 degrees off the orbit (see the review)."""
import json, math, sys
import numpy as np
from numba import njit, prange
import link, shots as S, model as M, march as X, feed as FD

NL, NP = 384, 2048


@njit(parallel=True, cache=True)
def columns(l0, l1, t, R, lr0, dlr, F, E, PT):
    o_ = np.zeros((NL, NP))
    for i in prange(NL):
        W = np.empty((4, 4)); o = np.empty(10); lr = l0 + (l1 - l0) * (i + .5) / NL; H = math.exp(X.row(R, lr, lr0, dlr, 1))
        for j in range(NP):
            for k in range(9): o_[i, j] += math.exp(X.density(lr, 2 * math.pi * j / NP, (k - 4) * .45 * H, t, R, lr0, dlr, F, 0., W, o, E, PT, *X.NOMAP)[0])
    return o_


def measure(d, times=6):
    E, PT = np.zeros(FD.NE), np.zeros((1, 6)); l0, l1 = math.log(1.3 * d.ri), math.log(.8 * d.rout); A = 0; runs = []; W = 0
    for k in range(times):
        c = np.log(columns(l0, l1, 1e5 + 7e3 * k, d.R, d.lr0, d.lr[1] - d.lr[0], d.F, E, PT)); c -= c.mean(1, keepdims=True); f = np.fft.fft2(c, (2 * NL, NP)); a = np.fft.ifft2(abs(f)**2).real; A = A + a
        for q in c[::16]:                                                       # single lanes: how far round before the ring crosses its mean by a third of its spread
            s = np.where(q > .33 * q.std(), 1, np.where(q < -.33 * q.std(), -1, 0)); e = np.flatnonzero(np.diff(s, append=s[0])); n = np.diff(np.append(e, e[0] + NP)) if len(e) else np.array([NP]); v = s[(e + 1) % NP] if len(e) else s[:1]; runs += list(n[v != 0] * 360 / NP)
    A = np.fft.fftshift(A); y0, x0 = NL, NP // 2; w = 1 - abs(np.arange(2 * NL) - NL) / NL; A = A[NL // 2:-(NL // 2)] / w[NL // 2:-(NL // 2), None]; y0 -= NL // 2; A /= A[y0, x0]; dy = (l1 - l0) / NL; dx = 2 * math.pi / NP
    from scipy.ndimage import map_coordinates
    s = np.geomspace(1e-3, 3., 500); best = max(((next((s[i] for i in np.flatnonzero(map_coordinates(A, [y0 + s * math.sin(g) / dy, x0 + s * math.cos(g) / dx], order=1, mode='nearest') < math.exp(-2))), 3.), g) for g in np.radians(np.arange(-40, 40.5, .5)))); L, g = best
    wide = next((s[i] for i in np.flatnonzero(map_coordinates(A, [y0 + s / dy, np.full(len(s), float(x0))], order=1, mode='nearest') < math.exp(-2))), 3.); r = np.array(runs)
    return dict(length=math.degrees(L), tilt=abs(math.degrees(g)), ratio=L / wide, lanes=np.percentile(r, [10, 50, 90]).round(1).tolist(), full=float((r > 180).mean()), weight=float(r[r > 90].sum() / r.sum()))


if __name__ == '__main__':
    for a in sys.argv[1:] or ['{}']:
        m = measure(M.Disc(**{**S.HERO, **json.loads(a)}, balance=False)); print(a, f"| half length to 1/e2 {m['length']:.0f} deg, tilt {m['tilt']:.1f} deg, {m['ratio']:.0f} times longer than wide | lanes 10/50/90%: {m['lanes']} deg, share of the ring in lanes over 90 deg {m['weight']:.2f}", flush=True)
