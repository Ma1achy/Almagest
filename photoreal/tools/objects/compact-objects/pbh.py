"""HYPOTHETICAL objects: primordial black holes. None has ever been found. Hawking light from a hole with no
spin or charge. Photon, neutrino and graviton powers are EXACT (wave equation solved here, G = hbar = c = M = 1);
the count of heavier species and everything about their secondaries is APPROXIMATE (thresholds, PRIOR)."""
import numpy as np
from functools import lru_cache
from units import *

T_HAWK = lambda m_g: HBAR * C**3 / (8 * np.pi * G * m_g * KB)  # kelvin
MPL2 = HBAR * C / G
POWER = HBAR * C**6 / G**2  # erg/s for alpha = 1 at M = 1 g, divide by M^2


def transmission(w, l, s, h=.04):
    """Greybody factor of partial wave l for spin s = 1 or 2, by integrating the wave equation outwards."""
    w = np.atleast_1d(np.asarray(w, float)); k = l * (l + 1); b = 1 - s * s
    # tortoise coordinate grid from deep inside to the wave zone
    x1 = max(60, 12 * np.sqrt(k)) + 40 / w.min(); x = np.arange(-60, x1, h)
    # solve r + 2 ln(r/2 - 1) = x for ln(r - 2)
    r = 2 + 2 * np.exp((np.minimum(x, 3) - 2) / 2)
    r = np.where(x > 3, np.maximum(x - 2 * np.log(np.maximum(x, 3) / 2), 2.5), r); z = np.log(r - 2)
    for _ in range(60): z -= np.clip((2 + np.exp(z) + 2 * (z - np.log(2)) - x) / (np.exp(z) + 2), -1, 1)
    d = np.exp(z); r = 2 + d; f = d / r; V = f * (k / r**2 + 2 * b / r**3)
    # Numerov, vectorised over frequency; ingoing wave at the horizon
    q = w[None]**2 - V[:, None]; g = 1 + h * h / 12 * q; p0 = np.exp(-1j * w * x[0]); p1 = np.exp(-1j * w * x[1])
    for i in range(1, len(x) - 1): p0, p1 = p1, ((12 - 10 * g[i]) * p1 - g[i - 1] * p0) / g[i + 1]
    # match to in/out waves with the first WKB correction for the l(l+1)/r^2 tail
    kk = np.sqrt(q[-1]); e = np.exp(1j * kk * h)
    return (w / kk) / np.abs((p0 * e - p1) / (e - 1 / e))**2


@lru_cache(None)
def spectrum(s=1, n=260, wmax=1.4, lmax=9):
    """omega (1/M), dE/dt/domega. Both helicities summed."""
    w = np.concatenate([np.geomspace(.004, .1, 40), np.linspace(.105, wmax, n - 40)]); out = np.zeros(n)
    for l in range(s, lmax + 1):
        on = w > .03 * l if l > s else w > 0
        if on.any(): out[on] += 2 * (2 * l + 1) * transmission(w[on], l, s) * w[on] / (2 * np.pi) / np.expm1(8 * np.pi * w[on])
    return w, out


def alpha(s):
    w, e = spectrum(s); return float(np.sum((e[1:] + e[:-1]) / 2 * np.diff(w)))


ALPHA_NU = 8.18e-5  # one neutrino kind with its antiparticle (Page 1976, PRIOR)


def f_species(m_g):
    """Species factor, 1 when only photons, three neutrinos and gravitons escape. The published smooth fit
    (MacGibbon 1991 form, PRIOR); terms are e, mu, uds, c, tau, b, t and gluons, then W, Z and Higgs roughly."""
    t = T_HAWK(m_g) * KB / KEV * 1e-6; e = lambda x: np.exp(-x / t)  # GeV
    return 1 + .569 * (e(.000114) + e(.0234) + 6 * e(.066) + 3 * e(.11) + e(.394) + 3 * e(.413) + 3 * e(1.17) + 3 * e(22)) \
        + .963 * e(.10) + .36 * e(18.) + .18 * e(21.) + .267 * e(35.)


def total_alpha(): return alpha(1) + alpha(2) + 3 * ALPHA_NU
def power(m_g): return total_alpha() * f_species(m_g) * POWER / np.asarray(m_g, float)**2
def photon_power(m_g): return alpha(1) * POWER / np.asarray(m_g, float)**2


def lifetime_yr(m_g):
    """Integral of dM/(P/c^2); f changes on the way down."""
    out = []
    for m in np.atleast_1d(m_g):
        x = np.geomspace(max(m * 1e-4, 1.), m, 3000); y = C**2 / power(x); out.append(np.sum((y[1:] + y[:-1]) / 2 * np.diff(x)) / YR)
    return np.array(out)


def photon_spectrum(m_g, nu):
    """Direct photons, erg/s/Hz. Far below the peak the l = 1 law (power ~ omega^4) continues the table."""
    w, e = spectrum(1); unit = C**3 / (G * m_g); x = 2 * np.pi * np.asarray(nu, float) / unit
    y = np.where(x < w[-1], np.exp(np.interp(np.log(np.maximum(x, 1e-300)), np.log(w), np.log(e))), 0.); y = np.where(x < w[0], e[0] * (np.maximum(x, 1e-300) / w[0])**4, y)
    return y * POWER / m_g**2 / unit * 2 * np.pi


def band_power(m_g, lo_um=.38, hi_um=.75):
    nu = np.geomspace(C / hi_um * 1e4, C / lo_um * 1e4, 200); y = photon_spectrum(m_g, nu); return np.sum((y[1:] + y[:-1]) / 2 * np.diff(nu))
