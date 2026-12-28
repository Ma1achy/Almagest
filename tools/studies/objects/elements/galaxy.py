"""Gas and stars of a disc galaxy by place and birth time, from inflow, outflow and four delayed sources.

dMg/dt = inflow - (1 - r + eta) S;  dMx/dt = sum_k y_kx S_k(t) - (1 - r + eta) S x + inflow x0, with S = Mg / tau and
S_k the star formation smeared by source k's delay. Rings are independent; stars then spread in radius. The masses made,
held and lost are all booked, so each element's budget closes (tests). Analytic for prompt elements (Weinberg+2017).
"""
import numpy as np
from table import EL, IDX, SOLAR, MASS
from yields import SHARE, SUN, METAL, SOURCES
DT = .025; T = np.arange(DT / 2, 13.5, DT); R = np.linspace(.5, 20, 40); RET = .40
BIG_BANG = np.zeros(len(EL)); BIG_BANG[0], BIG_BANG[1] = .753, .247
class Disc:
    """r_sun: radius that ends solar; slope: d[O/H]/dR of the gas, dex/kpc; tau: gas use time, Gyr."""
    def __init__(s, oh0=.225, slope=-.037, breaks=((0, 3.5, .35), (14., 30, .3)), rd=2.6, tau0=2.0, rise=.12, yo=.013, age0=1.0, oh_scale=1.):
        # Slope 0.35 of its value inside the bar's reach and 0.3 beyond the break (Milky Way: Cepheids and clusters, PRIOR).
        g = np.full(R.size, slope)
        for a, b, f in breaks: g[(R >= a) & (R < b)] *= f
        s.oh = oh0 + np.concatenate([[0], np.cumsum(.5 * (g[1:] + g[:-1]) * np.diff(R))])      # [O/H] now, by ring
        s.tau = tau0 * (1 + rise * R); s.tsfh = np.clip(1.0 + .62 * R, 5., 14.)
        S = (T[None] / 1.) * np.exp(-T[None] / s.tsfh[:, None]) / 1.; S[:, :] *= np.exp(-R / rd)[:, None] / (S.sum(1) * DT)[:, None]   # rise and fall
        s.S = S; s.Mg = S * s.tau[:, None]; nR, nT = S.shape
        lag = T; k_ia = np.where(lag > .10, (lag / 1.) ** -1.1, 0); k_agb = np.where(lag > .15, lag ** -.6 * np.exp(-lag / 6), 0); k_r = np.where(lag > .03, lag ** -1.2, 0); k_cc = np.zeros_like(lag); k_cc[0] = 1
        s.Sk = np.array([np.apply_along_axis(lambda v: np.convolve(v, k / k.sum())[:nT], 1, S) for k in (k_cc, k_ia, k_agb, k_r)])
        # Yields per unit of star formation: solar mass fractions x share x a constant that lands the Sun's ring at solar.
        y = np.array([[SUN[IDX[e]] * SHARE[e][k] if e in SHARE else 0 for e in EL] for k in range(4)]); s.y = y * yo / SUN[IDX["O"]]
        s.x = np.zeros((nR, nT, len(EL))); s.eta = np.zeros(nR); s.boost = np.ones(4); s._fit()
        s.wrap()
    def _run(s, eta, y, full=False):
        """eta: outflow over star formation, by ring."""
        nR, nT = s.S.shape; m = np.zeros((nR, len(EL))); out = np.zeros_like(m); stars = np.zeros_like(m); infall = np.zeros_like(m); made = np.zeros_like(m); xs = np.zeros((nR, nT, len(EL)))
        g0 = np.zeros(nR); w = (1 - RET + eta)[:, None]; o = IDX["O"]; n = IDX["N"]
        for i in range(nT):
            S = s.S[:, i:i + 1]; g = s.Mg[:, i]; inf = np.maximum(g - g0 + (w[:, 0] * S[:, 0]) * DT, 0)[:, None]
            src = np.einsum("kr,ke->re", s.Sk[:, :, i], y)
            zo = m[:, o] / np.maximum(g0, 1e-12) / SUN[o]
            src[:, n] += s.Sk[2, :, i] * y[2, n] * (np.clip(zo, 0, 3) - 1) * .75                 # most nitrogen is secondary: it needs carbon and oxygen at birth
            # Helium: 1.4 for each unit of new metals; hydrogen pays for everything made.
            z = src[:, METAL].sum(1); src[:, 1] = 1.4 * z; src[:, 0] = -(z + src[:, 1])
            add = src * DT + inf * BIG_BANG; use = w * S * DT / np.maximum(g, 1e-12)[:, None]
            m_new = (m + add) / (1 + use); lost = m_new * use
            stars += lost * (1 - RET) / w; out += lost * eta[:, None] / w; made += src * DT; infall += inf * BIG_BANG; m = m_new; g0 = m.sum(1); xs[:, i] = m / np.maximum(g0, 1e-12)[:, None]
        return (xs, dict(gas=m, stars=stars, outflow=out, inflow=infall, made=made)) if full else xs[:, -1]
    def _fit(s):
        o = IDX["O"]; lo, hi = np.full(R.size, -.55), np.full(R.size, 40.); y = s.y.copy(); ys = s.y
        for _ in range(3):
            lo[:], hi[:] = -.55, 40.
            for _ in range(22):
                mid = .5 * (lo + hi); v = np.log10(s._run(mid, y)[:, o] / SUN[o]); up = v > s.oh; lo[up] = mid[up]; hi[~up] = mid[~up]
            eta = .5 * (lo + hi); x = s._run(eta, y, True)[0]; r8 = np.argmin(abs(R - 8.2)); t = np.argmin(abs(T - (13.5 - 4.6)))
            # Sources other than core collapse are scaled so that the Sun's birthplace and time have solar ratios.
            q = x[r8 - 2, t] / x[r8 - 2, t, o] * SUN[o] / np.maximum(SUN, 1e-30)
            for k, e in ((1, "Fe"), (2, "Ba"), (3, "Eu")):
                f = SHARE[e][k]; have = q[IDX[e]]; other = 1 - f; now = max(have - other, .05); y[k] *= f / now
        s.y, s.eta = y, eta; s.x, s.books = s._run(eta, y, True)
    def wrap(s):
        """Stars spread in radius with age: sigma = 3.6 kpc (age / 8 Gyr)^0.5 (Frankel+2018 kind of law, PRIOR)."""
        s.age = 13.5 - T; sig = 3.6 * np.sqrt(s.age / 8); d = R[:, None, None] - R[None, :, None]
        k = np.exp(-.5 * (d / np.maximum(sig, .35)[None, None]) ** 2); k /= k.sum(0, keepdims=True)     # [now, birth, t]
        s.where = k * (s.S * R[:, None])[None]                                                          # stars now at R by birth ring and time
    def feh(s, e="Fe"): return np.log10(np.maximum(s.x[..., IDX[e]] / s.x[..., 0], 1e-12) / (SUN[IDX[e]] / SUN[0]))
    def gas(s, r, t=None, rng=None, mix_pc=None):
        """Mass fractions of gas at radius r (kpc), epoch t (Gyr since the start; now by default)."""
        i = -1 if t is None else np.argmin(abs(T - t)); return np.array([np.interp(r, R, s.x[:, i, k]) for k in range(len(EL))]).T
    def height(s, age): return .10 + .30 * (np.clip(age, 0, 10) / 8) ** .8 + .55 / (1 + np.exp(-(age - 9.) / .5))
SCATTER = dict(sigma=.05, length_kpc=1.0)   # dex about the gradient and the size it is smooth over (Milky Way H II regions .07-.1 with errors; PRIOR)
KINDS = {  # other systems: mean [Fe/H], spread, [alpha/Fe], gradient dex/kpc. PRIOR
 "bulge": (.0, .4, .12, 0), "halo": (-1.4, .45, .30, 0), "globular cluster": (-1.3, .05, .33, 0), "thick disc": (-.55, .25, .27, 0), "elliptical": (.10, .2, .25, -.03), "dwarf": (-1.6, .35, .0, 0)}

def basis_vectors(): return np.array([[SUN[IDX[e]] * SHARE[e][k] if e in SHARE else 0 for e in EL] for k in range(4)])
def carry(x, keys=("O", "Fe", "Ba", "Eu")):
    """Source amounts of a mixture from as many of its elements as sources: x ~ amounts @ basis. Returns amounts, model x."""
    B = basis_vectors(); i = [IDX[k] for k in keys]; a = np.linalg.solve(B[:, i].T, np.atleast_2d(x)[:, i].T).T; return a, a @ B
if __name__ == "__main__":
    d = Disc(); r = np.argmin(abs(R - 8.2)); print("eta", d.eta[::4].round(2)); f, m = d.feh(), d.feh("O")
    for t in (.3, 1, 2, 4, 8.9, 13.4): i = np.argmin(abs(T - t)); print(t, "Fe %.2f O/Fe %.2f N/O %.2f Ba/Fe %.2f Eu/Fe %.2f C/O %.2f" % (f[r, i], m[r, i] - f[r, i], d.feh("N")[r, i] - m[r, i], d.feh("Ba")[r, i] - f[r, i], d.feh("Eu")[r, i] - f[r, i], d.feh("C")[r, i] - m[r, i]))
    print("O/H now", m[::4, -1].round(2), "Fe", f[::4, -1].round(2)); b = d.books; lhs = b["made"] + b["inflow"]; rhs = b["gas"] + b["stars"] + b["outflow"]; print("closure", np.abs(lhs - rhs).max() / lhs.max())
    y = d.gas(np.array([4., 8, 12])); print("X Y Z", y[:, 0], y[:, 1], y[:, 2:].sum(1))
