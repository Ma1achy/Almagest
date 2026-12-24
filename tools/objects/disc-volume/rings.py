"""Where a stored pattern loses light: ring by ring in the frame of the gas, over all angles, no bending, no shift, own heat only (sigma T^4).
python rings.py. Light is over the smooth law's. Columns of table: light; then, over the noise: mean source x mean density against their mean product,
mean of exp(4 heat), and the variance and likeness of the fields at the height where the disc turns opaque."""
import math, sys
import numpy as np
from numba import njit, prange
import link, shots as S, model as M, march as X, swirl as SW


GX, GW = np.polynomial.legendre.leggauss(4); GM = (GX + 1) / 2; GW = GW * GM


@njit(parallel=True, cache=True)
def ring(lr, npn, dq, t, R, lr0, dlr, F, foot, MP, MK, E, PT):
    """[azimuth]: light out, depth, sum rho S, sum S, sum rho, count; fields at q = 1."""
    out = np.zeros((npn, 10)); H = math.exp(X.row(R, lr, lr0, dlr, 1)); T4 = math.exp(4 * X.row(R, lr, lr0, dlr, 0)); sT = X.row(R, lr, lr0, dlr, 4); hn = X.row(R, lr, lr0, dlr, 6); tm = math.exp(X.row(R, lr, lr0, dlr, 2)); Q0 = X.row(R, lr, lr0, dlr, 8); bal = (.4 * Q0 + .6 * X.row(R, lr, lr0, dlr, 9)) / .8 + X.row(R, lr, lr0, dlr, 7) * Q0
    for j in prange(npn):
        W = np.empty((4, 4)); o = np.empty(10); tau = 0.0; q = 6.0; I = 0.0; half = 0.0; ph = 2 * math.pi * j / npn
        while q > -6 and tau < 12:                       # through both halves: thin gas shows its far face too
            if q > 0: half = tau
            q -= dq; rho = math.exp(X.density(lr, ph, (q + .5 * dq) * H, t, R, lr0, dlr, F, foot, W, o, E, PT, MP, MK)[0]); d = rho * dq * H; n = SW.heat(o)
            s = math.exp(4 * (sT * n - hn + hn * o[9])); src = s * (X.grey(min(o[3], tm, 6.), tm, .6) + X.row(R, lr, lr0, dlr, 7) * .8 / .7) / bal      # u = 0.6
            for g in range(4): m = GM[g]; I += GW[g] * math.exp(-tau / m) * (1 - math.exp(-d / m)) * src * .7 / .8      # light leaving over all angles, each column taken as a layer
            tau += d
            if .3 < tau < 3: out[j, 2] += rho * s; out[j, 3] += s; out[j, 4] += rho; out[j, 5] += 1
        X.density(lr, ph, H, t, R, lr0, dlr, F, foot, W, o, E, PT, MP, MK); out[j, 0] = I; out[j, 1] = half; out[j, 6] = o[0]; out[j, 7] = o[1]; out[j, 8] = o[2]; out[j, 9] = o[9]
    return out


def over_law(d, times=8, radii=(4, 5, 7, 10, 15, 20, 30), npn=256, dq=.03):
    """Light of each ring over the smooth law, mean of many moments."""
    E, PT = np.zeros(26), np.zeros((1, 6)); dlr = d.lr[1] - d.lr[0]; return np.array([np.mean([ring(math.log(r), npn, dq, 1e5 + 3777. * k * math.sqrt(r), d.R, d.lr0, dlr, d.F, .002, *X.NOMAP, E, PT)[:, 0].mean() for k in range(times)]) for r in radii])


def main():
    print('light over the law, mean of 8 moments, r = 4 5 7 10 15 20 30:', over_law(M.Disc(**S.HERO)).round(2), flush=True)
    sc = X.Scene(M.Disc(**S.HERO), nr=32, npn=64, nq=16, light=False); d = sc.d; ways = [('noise', None), ('noise, steps 5x', None), ('9 heights, 4 + 4 octaves', dict(nz=9, nr=512, npn=512, fine=4)), ('9 heights, 8 octaves', dict(nz=9, nr=1024, npn=1024, fine=99)), ('33 heights, 8 octaves', dict(nz=33, nr=1024, npn=1024, fine=99))]
    keep = {}
    for name, w in ways:
        if w: sc.store(**w)
        MP, MK = sc.map if w else X.NOMAP; F = sc.F2 if w else sc.F
        for r in (4, 5, 7, 10, 15, 20, 30, 45):
            lr = math.log(r); q = np.concatenate([ring(lr + e, 1024, .15 if '5x' in name else .03, sc.t, d.R, d.lr0, sc.dlr, F, .002, MP, MK, sc.E, sc.PT) for e in (-.04, 0., .04)]); keep[name, r] = q; a = keep['noise', r]; m = q.mean(0); sT = X.row(d.R, lr, d.lr0, sc.dlr, 4); hn = X.row(d.R, lr, d.lr0, sc.dlr, 6)
            n = lambda q: .55 * q[:, 8] - .45 * q[:, 6] + .7 * q[:, 7]; ex = lambda q: np.exp(4 * (sT * n(q) - hn * (1 - q[:, 9]))).mean()
            print(f"{name:26s} r {r:3d} light {m[0]:.3f} over noise {m[0] / a[:, 0].mean():.3f} | S rho / S x rho {m[2] * m[5] / (m[3] * m[4]):.3f} | exp(4 heat) {ex(q):.3f} | var o0 o1 o2", q[:, 6:9].var(0).round(2), 'mean', q[:, 6:9].mean(0).round(2), 'lost', m[9].round(3), 'n var', n(q).var().round(2), 'like noise', [round(float(np.corrcoef(q[:, k], a[:, k])[0, 1]), 2) for k in (6, 7, 8)], flush=True)


if __name__ == '__main__': main()
