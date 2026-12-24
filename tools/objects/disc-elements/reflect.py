"""X-rays falling on the disc: the reflected spectrum and the iron K line, by Monte Carlo.

EXACT within the model: Klein-Nishina scattering off electrons at rest, photoelectric absorption by element,
fluorescence of iron with escape through the same slab. APPROXIMATE: neutral (cold) gas, one constant-density slab,
K alpha + K beta lumped as below, edge heights from the published solar cross-section fit."""
import math
import numpy as np
from numba import njit
import feeds as F

# Morrison & McCammon (1983) solar photoelectric fit: sigma = (c0 + c1 E + c2 E^2)/E^3 x 1e-24 cm2 per H, E in keV (PRIOR).
MM = np.array([[.03, .1, 17.3, 608.1, -2150.], [.1, .284, 34.6, 267.9, -476.1], [.284, .4, 78.1, 18.8, 4.3], [.4, .532, 71.4, 66.8, -51.4],
               [.532, .707, 95.5, 145.8, -61.1], [.707, .867, 308.9, -380.6, 294.], [.867, 1.303, 120.6, 169.3, -47.7], [1.303, 1.84, 141.3, 146.8, -31.5],
               [1.84, 2.471, 202.7, 104.7, -17.], [2.471, 3.21, 342.7, 18.7, 0.], [3.21, 4.038, 352.2, 18.7, 0.], [4.038, 7.111, 433.9, -2.4, .75],
               [7.111, 8.331, 629., 30.9, 0.], [8.331, 10., 701.2, 25.2, 0.]])
# K edge (keV), cross section just above it (Mb), of neutral atoms; L edge of Fe (0.707 keV). PRIOR, checked against MM.
KE = {'C': (.284, .95), 'N': (.400, .67), 'O': (.532, .53), 'Ne': (.867, .36), 'Na': (1.072, .28), 'Mg': (1.303, .23), 'Si': (1.840, .155), 'S': (2.471, .115), 'Ca': (4.038, .067), 'Fe': (7.111, .0335)}
YIELD, KBETA = .34, .12  # iron K fluorescence yield per K hole; share of it in K beta (7.06 keV). PRIOR
MUE = F.Z / F.A  # electrons per nucleon


def morrison(e):
    e = np.asarray(e, float); i = np.clip(np.searchsorted(MM[:, 1], e), 0, len(MM) - 1); r = MM[i]; return (r[..., 2] + r[..., 3] * e + r[..., 4] * e * e) / e**3 * 1e-24


def kshell(e, ed, s):
    """K-shell cross section: s at the edge, slope 2.3 just above it and 2.9 far above (tabulated O and Fe values, PRIOR)."""
    y = np.maximum(e / ed, 1.); return np.where(e >= ed, s * 1.38 * y**-2.9 * (1 - .275 / y**2), 0.)


def photo(e, x):
    """Photoelectric cross section per gram by element [elements, e], neutral gas."""
    e = np.asarray(e, float); n = F.per_gram(x); out = np.zeros((len(F.EL), e.size))
    out[0] = n[0] * 6.3e-18 * (.0136 / e)**3 * 1.25 * (.0136 / e)**.12
    out[1] = n[1] * 7.42e-18 * 1.0 * (.0246 / e)**2.0 / (1 + (e / .15)**1.25)  # helium: E^-2 near threshold, E^-3.3 in X-rays
    for i, el in enumerate(F.EL[2:], 2):
        ed, s = KE[el]; s *= 1e-18; k = kshell(e, ed, s)
        low = s / JUMP * (ed / e)**2.85 if el != 'Fe' else np.where(e >= .707, 8.4e-19 * e**-2.6, .45e-18 * (.707 / e)**2.)
        out[i] = n[i] * (k + (low if el == 'Fe' or F.Z[i] > 10 else low * .35))
    return out


JUMP = 11.  # ratio of the K-shell part to everything outside it, for mid-weight atoms


@njit(cache=True, fastmath=True)
def _run(n, seed, gam, e0, e1, loge, kabs, kfek, ksc, mu_in, nmu, neb, le0, dle):
    """Photons enter at the top; returns escaping weights [kind, mu bin, energy bin]: 0 scattered, 1 K alpha, 2 K beta."""
    np.random.seed(seed); out = np.zeros((3, nmu, neb)); lin = np.zeros(neb); ne = loge.size; dl = loge[1] - loge[0]
    for _ in range(n):
        # energies drawn uniformly in log E, weighted to the power law photon number E^-gam
        le = e0 + (e1 - e0) * np.random.random(); e = math.exp(le); w = math.exp(-(gam - 1) * le)
        mu = -math.sqrt(np.random.random()) if mu_in <= 0 else -mu_in  # isotropic source above: flux-weighted angles
        ux, z = 0., 0.; kind = 0; k = int((le - le0) / dle)
        if 0 <= k < neb: lin[k] += w
        for step in range(400):
            f = (math.log(e) - loge[0]) / dl; i = min(max(int(f), 0), ne - 2); f = min(max(f - i, 0.), 1.)
            ka = kabs[i] * (1 - f) + kabs[i + 1] * f; a = e / 511.
            kn = .75 * ((1 + a) / a**3 * (2 * a * (1 + a) / (1 + 2 * a) - math.log(1 + 2 * a)) + math.log(1 + 2 * a) / (2 * a) - (1 + 3 * a) / (1 + 2 * a)**2) if a > .02 else 1 - 2 * a + 5.2 * a * a
            ks = ksc * kn; kt = ka + ks; z += mu * (-math.log(np.random.random() + 1e-300)) / kt  # z = -column depth
            if z > 0:
                k = int((math.log(e) - le0) / dle); m = min(int(mu * nmu), nmu - 1)
                if 0 <= k < neb: out[kind, m, k] += w
                break
            if z < -60.: break
            if np.random.random() * kt > ks:  # absorbed; iron K holes shine back
                if e < 7.111: break
                fe = kfek[i] * (1 - f) + kfek[i + 1] * f
                if np.random.random() * ka > fe * YIELD: break
                if np.random.random() < KBETA: kind = 2; e = 7.06
                else: kind = 1; e = 6.40
                mu = 2 * np.random.random() - 1; continue
            # Klein-Nishina angle by rejection
            while True:
                c = 2 * np.random.random() - 1; r = 1 / (1 + a * (1 - c))
                if np.random.random() * 2 < r * r * (r + 1 / r - 1 + c * c): break
            ph = 2 * math.pi * np.random.random(); mu = mu * c + math.sqrt(max((1 - mu * mu) * (1 - c * c), 0.)) * math.cos(ph)
            mu = min(max(mu, -.999999), .999999); e *= r
            if e < .05: break
    return out, lin


def reflect(x, gam=2., n=2_000_000, seed=1, nmu=5, bins=140, lo=.3, hi=300., cut=1000., mu_in=0., strip=False):
    """Reflected photon spectrum of a power law. Returns bin centres (keV), reflected [mu, bin] and incident [bin] photon
    numbers per bin (reflected is per unit incident photon, in the mu bin), and the iron line photons [mu]. `strip`: light
    elements carry no electrons bound (He and lighter fully ionised), a crude warm surface."""
    loge = np.linspace(np.log(.05), np.log(1000), 1500); e = np.exp(loge); ph = photo(e, x)
    if strip: ph[:2] = 0
    ed, s = KE['Fe']; kfe = F.per_gram(x)[-1] * np.where(e >= ed, s * 1e-18 * (ed / e)**2.85, 0)
    ksc = 6.6524587e-25 * 6.02214e23 * (np.asarray(x) * MUE).sum(); le0 = np.log(lo); dle = (np.log(hi) - le0) / bins
    o, lin = _run(n, seed, gam, np.log(lo), np.log(min(cut, 1000.)), loge, ph.sum(0), kfe, ksc, mu_in, nmu, bins, le0, dle)
    c = np.exp(le0 + (np.arange(bins) + .5) * dle); return dict(e=c, dle=dle, out=o, inc=lin, line=o[1].sum(1) + 0, beta=o[2].sum(1), nmu=nmu)


def equivalent_width(r, mu=None):
    """Iron K alpha equivalent width in eV against the direct power law seen by the observer.
    Observer direct light: the source is isotropic, so half its photons hit the disc and the other half, 2 pi sr, escape."""
    i = np.argmin(abs(r['e'] - 6.4)); per_kev = r['inc'][i] / (r['e'][i] * r['dle'])  # incident photons per keV = photons into 2 pi upwards too
    m = r['nmu'] - 1 if mu is None else min(int(mu * r['nmu']), r['nmu'] - 1); core = r['out'][1, m]
    line = core.sum() * r['nmu']  # photons per unit mu -> as if spread over 2 pi sr
    return 1e3 * line / per_kev


# Abundances the published fit was made with (Anders & Ebihara 1982, PRIOR), log N, H = 12.
MM_LOGN = dict(H=12, He=11, C=8.65, N=7.96, O=8.87, Ne=8.14, Na=6.32, Mg=7.60, Si=7.57, S=7.28, Ca=6.35, Fe=7.52)


def mm_mix(): x = F.A * 10.**np.array([MM_LOGN[e] for e in F.EL]); return x / x.sum()


if __name__ == '__main__':
    e = np.array([.3, .5, .6, .8, 1, 2, 3, 5, 7, 7.2, 9]); x = mm_mix(); p = photo(e, x).sum(0) / F.per_gram(x)[0]; print(np.round(p / morrison(e), 2))
    for n in F.FEEDS:
        r = reflect(F.mass_fractions(n), 1.9); print(n, 'EW face-on %.0f eV' % equivalent_width(r), 'edge-on %.0f' % equivalent_width(r, mu=.1))
