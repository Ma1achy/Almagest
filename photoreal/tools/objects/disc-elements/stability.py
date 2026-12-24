"""Where a disc flips between neutral and ionised: the cause of outbursts. Full vertical structure with our own opacity.
EXACT within the model: hydrostatic balance, local heating 3/2 alpha Omega P, radiative diffusion.
APPROXIMATE: convection as a cap on the temperature slope, grey surface, no molecules or grains (they matter for the
cold branch), so the critical temperatures are good to ~20%."""
import numpy as np
from numba import njit
import feeds as F, plasma as P

GM = 6.6743e-8 * 1.98841e33; LT0, DLT, NT, LP0, DLP, NP = 3.3, .025, 101, -4., .25, 57


def tables(name):
    """log Rosseland opacity, and nuclei+electrons per nucleon, on (log T, log P_gas)."""
    x = F.mass_fractions(name); tab = P.OpacityTable(x, e=np.geomspace(.03, 2500, 420), lt=(LT0, LT0 + DLT * (NT - 1), NT), lp=(LP0, LP0 + DLP * (NP - 1), NP)); lp = tab.lp; k = np.zeros((NT, NP))
    for i, l in enumerate(tab.lt):
        w = P.dbdt(tab.e, 10**l); kap = np.exp(tab.ab[i]) + np.exp(tab.sc[i])[:, None]; k[i] = np.log(np.trapezoid(w, tab.e) / np.trapezoid(w / kap, tab.e, axis=1))
    T, Q = np.meshgrid(tab.lt, lp, indexing='ij'); y = np.exp(tab.sc) / P.SIGT / 6.02214e23; return k, (F.per_gram(x) / 6.02214e23).sum() + y


@njit(cache=True)
def _at(a, lt, lp):
    x = min(max((lt - LT0) / DLT, 0.), NT - 1.001); y = min(max((lp - LP0) / DLP, 0.), NP - 1.001); i, j = int(x), int(y); x -= i; y -= j
    return (a[i, j] * (1 - x) + a[i + 1, j] * x) * (1 - y) + (a[i, j + 1] * (1 - x) + a[i + 1, j + 1] * x) * y


@njit(cache=True)
def column(te, z0, om, alpha, kt, yt, grad):
    """Integrate down from the photosphere at height z0. Returns flux left at the midplane / surface flux, column of one half, midplane T."""
    s = 5.670374e-5; F0 = s * te**4; t = te; p = 1.
    for _ in range(40): p = .5 * p + .5 * (om * om * z0 * 2 / 3 / np.exp(_at(kt, np.log10(t), np.log10(p))))
    z, f, m = z0, F0, p / (om * om * z0)
    for _ in range(4000):
        k = np.exp(_at(kt, np.log10(t), np.log10(p))); rho = p / (8.314463e7 * t * _at(yt, np.log10(t), np.log10(p))); g = om * om * z
        hp = p / (rho * g + 1e-300); dz = min(.03 * hp, .01 * z0, z); dp = rho * g * dz
        rad = 3 * k * rho * max(f, 0.) / (16 * s * t**3) * dz; t += min(rad, grad * t * dp / p); p += dp; f -= 1.5 * alpha * om * p * dz; m += rho * dz; z -= dz
        if f < 0 or z <= 1e-9 * z0: break
    return (f / F0 if z <= 1e-9 * z0 else -z / z0), m, t


def curve(name, r=1e10, m=1., alpha=.1, te=np.geomspace(2800, 30000, 90), grad=.3):
    """All equilibria at each surface temperature: arrays Teff, surface density (both halves), midplane T."""
    k, y = tables(name); om = np.sqrt(GM * m / r**3); out = []
    for T in te:
        zs = np.geomspace(3e-3, .3, 110) * r; v = np.array([column(T, z, om, alpha, k, y, grad)[0] for z in zs])
        for i in np.nonzero((v[:-1] > 0) != (v[1:] > 0))[0]:
            a, b = zs[i], zs[i + 1]; s0 = v[i] > 0
            for _ in range(40):
                c = (a + b) / 2
                if (column(T, c, om, alpha, k, y, grad)[0] > 0) == s0: a = c
                else: b = c
            q = column(T, a, om, alpha, k, y, grad); out.append((T, 2 * q[1], q[2]))
    return np.array(out).T


def critical(name, **kw):
    """(cold limit, hot limit) of surface temperature, and the ratio of the surface densities there: the ends of the
    longest stretch where the column FALLS while the surface gets hotter."""
    te, s, tc = curve(name, **kw); k = np.argsort(tc); te, s = te[k], s[k]; best = (0., 0, 0); hi = 0
    for j in range(1, len(s)):
        if s[j] > s[hi]:
            seg = s[hi:j]; lo = hi + int(np.argmin(seg)); best = max(best, (np.log(s[hi] / s[lo]), hi, lo)); hi = j
    # the last maximum may never be passed again on a short curve
    lo = hi + int(np.argmin(s[hi:])); best = max(best, (np.log(s[hi] / s[lo]), hi, lo)); return te[best[1]], te[best[2]], np.exp(best[0])


# Published hot-state limit, K, alpha 0.1, 1e10 cm, 1 solar mass: helium 13100 (SECONDHAND), solar 6900 (PRIOR).
PUBLISHED_HOT = {'he_wd': 13100., 'solar': 6900.}
if __name__ == '__main__':
    import sys
    for n in sys.argv[1:] or F.FEEDS: print(n, *np.round(critical(n), 2), flush=True)
