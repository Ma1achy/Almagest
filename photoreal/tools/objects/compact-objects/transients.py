"""Explosions and flares as closed functions of time. All APPROXIMATE one-zone or published-shape models;
the checks are energy budgets, limiting slopes and AT2017gfo-like numbers."""
import numpy as np
from units import *


# --- novae -----------------------------------------------------------------------------------
def nova_peak_mv(t2): return -7.92 - .81 * np.arctan((1.32 - np.log10(t2)) / .23)  # MMRD, scatter 0.6 mag (PRIOR)
def nova_speed(t2): return 10**(3.57 - .5 * np.log10(t2))  # km/s (PRIOR)


def nova_mv(t_d, t2):
    """V magnitude: rise in a day, free-free decline as t^-1.75, then t^-3.5 once the wind stops."""
    t = np.asarray(t_d, float); t0 = t2 / (10**(2 / (2.5 * 1.75)) - 1); tb = 8 * t2
    f = (1 + np.maximum(t, 0) / t0)**-1.75; fb = (1 + tb / t0)**-1.75; f = np.where(t > tb, fb * ((t + t0) / (tb + t0))**-3.5, f)
    return nova_peak_mv(t2) - 2.5 * np.log10(np.where(t < 0, np.exp(np.minimum(t, 0) / .4), f) + 1e-9)


def nova_radius(t_d, t2): return nova_speed(t2) * 1e5 * np.asarray(t_d) * DAY


# --- kilonova --------------------------------------------------------------------------------
def heating(t_d, eps0=2e10):
    """Radioactive power per gram, t^-1.3, with the thermalised share falling as the ejecta thin."""
    t = np.maximum(t_d, 1e-3); return eps0 * t**-1.3


def kilonova(t_d, parts=((.020, .27, .5), (.047, .15, 3.), (.011, .14, 10.)), n=1500, shells=40):
    """Bolometric luminosity, photosphere temperature and radius. parts: (mass Msun, speed/c, grey opacity cm2/g);
    the defaults are the usual three-part fit to AT2017gfo (PRIOR). Each part is cut into shells with
    m(>v) ~ v^-3 (Metzger-style); every shell keeps its own energy: dE/dt = mq - E/t - E/(t_diff + t_light)."""
    t = np.geomspace(3e-3, 60, n); s = t * DAY; L = np.zeros(n); num = np.zeros(n)
    for m, vm, k in parts:
        v = np.geomspace(1, 3, shells + 1) * vm / 1.35; above = m * MSUN * (v / v[0])**-3; above[-1] = 0; dm = -np.diff(above); vc = np.sqrt(v[1:] * v[:-1]) * C; ab = (above[1:] + above[:-1]) / 2
        E = np.zeros(shells); l = np.zeros(n); rp = np.zeros(n); a = .56 * (m / .01)**-.3 * (vm / .2)**.6  # heat share fades with this scale
        for i in range(1, n):
            dt = s[i] - s[i - 1]; r = vc * s[i]; td = 3 * k * ab / (4 * np.pi * 3 * r * C) + r / C
            q = dm * heating(t[i]) * .36 * (np.exp(-a * t[i]) + np.log1p(.34 * a**.74 * t[i]**.74 * 2) / (.34 * a**.74 * t[i]**.74 * 2))
            E = (E + q * dt) / (1 + dt / s[i] + dt / td); l[i] = (E / td).sum()
            tau = k * ab / (4 * np.pi * r * r); rp[i] = np.interp(2 / 3, tau[::-1], r[::-1], left=r[-1], right=r[0])
        L += l; num += l * rp
    r = num / np.maximum(L, 1e-300); r[0] = r[1]; T = np.maximum((L / (4 * np.pi * r * r * SIGMA))**.25, 2500.); r = np.sqrt(L / (4 * np.pi * SIGMA)) / T**2
    f = lambda y: np.exp(np.interp(np.log(t_d), np.log(t), np.log(np.maximum(y, 1e-300)))); return f(L), f(T), f(r)


# --- tidal disruption ------------------------------------------------------------------------
def hills_mass(m=1., r=1.): return 1.1e8 * r**1.5 * m**-.5  # non-spinning hole
def t_fallback(m6, m=1., r=1.): return 41 * m6**.5 * r**1.5 / m  # days


def tde(t_d, m6=1., eta=.1, m=1., f_early=.01):
    """Fallback rate (Msun/yr), bolometric light capped near Eddington, optical blackbody T and R.
    Time counts from disruption. The bound half of the star returns: the integral of mdot is m/2."""
    tf = t_fallback(m6, m); t = np.asarray(t_d, float); x = t / tf
    peak = m / 2 / (tf / 365.25) / (1.5 + .2)  # rise (1/5 of tf in area) plus tail 3/2
    md = np.where(x < 1, peak * np.exp(-np.maximum((1 - x), 0) / .2) * (x > 0), peak * np.maximum(x, 1)**(-5 / 3))
    L = eta * md * MSUN / YR * C**2; Le = EDD * m6 * 1e6; Lb = L / (1 + L / (2 * Le)); plateau = 3e41 * m6**.6 * (x > 1)
    T = np.full(t.shape, 2.2e4) * np.clip(x, 1, 5)**.15; Lo = .1 * Lb; R = np.sqrt(np.maximum(Lo, 1) / (4 * np.pi * SIGMA)) / T**2
    return md, Lb, T, R, Lo + plateau


# --- gamma-ray bursts ------------------------------------------------------------------------
def band(e, a=-1., b=-2.3, ep=300.):
    """Band spectrum N(E), smooth by construction, peak of E^2 N at ep (keV)."""
    e = np.asarray(e, float); e0 = ep / (2 + a); eb = (a - b) * e0
    return np.where(e < eb, (e / 100)**a * np.exp(-e / e0), ((eb / 100)**(a - b) * np.exp(b - a)) * (e / 100)**b)


def prompt(t, seed, t90=30.):
    """Sum of fast-rise slow-decay pulses drawn from the seed; any t, no history."""
    g = np.random.default_rng(seed); n = 3 + g.poisson(8); t0 = g.uniform(0, t90 * .8, n); w = t90 * .06 * np.exp(g.normal(0, .8, n)); a = np.exp(g.normal(0, .8, n))
    x = (np.asarray(t, float)[..., None] - t0) / w; return (a * np.where(x > 0, np.exp(2 - 1 / np.maximum(x, 1e-6) - x), 0)).sum(-1)


def afterglow(nu, t_d, e52=10., n=1., ee=.1, eb=.01, p=2.3, d28=1., theta_j=.1):
    """Forward-shock synchrotron flux in mJy on the jet axis, slow or fast cooling (Sari, Piran and Narayan 1998
    constants, PRIOR), steepening after the jet break where Gamma = 1/theta_j."""
    t = np.maximum(np.asarray(t_d, float), 1e-6); tj = .35 * (e52 / n)**(1 / 3) * (theta_j / .1)**(8 / 3); q = (t / tj)
    num = 5.7e14 * np.sqrt(eb) * ee**2 * np.sqrt(e52) * t**-1.5; nuc = 2.7e12 * eb**-1.5 * e52**-.5 / n * t**-.5; fm = 1.1e2 * np.sqrt(eb) * e52 * np.sqrt(n) / d28**2
    nu = np.asarray(nu, float); lo, hi = np.minimum(num, nuc), np.maximum(num, nuc); mid = np.where(num < nuc, -(p - 1) / 2, -.5)
    f = np.where(nu < lo, (nu / lo)**(1 / 3), np.where(nu < hi, (nu / lo)**mid, (hi / lo)**mid * (nu / hi)**(-p / 2)))
    return fm * f * (1 + q**2)**-.375 * np.where(q > 1, q**-.15, 1)  # extra t^-3/4 after the break
