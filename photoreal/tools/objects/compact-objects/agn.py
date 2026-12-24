"""Active nuclei: light, sizes and jets as functions of mass, Eddington ratio, seed and time.
APPROXIMATE throughout except the disc (Page-Thorne) and the statistics of `flicker`."""
import numpy as np
from units import *
import disc as D


def bulge_to_hole(m_bulge): return .0050 * 1e11 * (m_bulge / 1e11)**1.15  # black-holes.md section 1


def sed(nu, m, lam, a=.5, torus=.5):
    """nu L_nu (erg/s) and its parts, isotropic equivalent and unobscured. The parts add up to lam * L_Edd (the
    dust re-emits what it takes, so it is extra only for the observer who also sees the nucleus)."""
    nu = np.asarray(nu, float); L = lam * EDD * m; e = H * nu / KEV; fx = np.clip(.25 * (lam / .02)**-.5, .02, .5)  # hot corona near 0.02 L_Edd
    warm = .25 * L; gam = np.clip(2.1 + .4 * np.log10(lam / .3), 1.7, 2.4); grid = np.geomspace(1e11, 1e21, 1500); lg = np.diff(np.log(grid))
    T0 = D.t_eff(np.geomspace(1.3, 100, 200) + D.R.isco(a), a, m, lam).max() * 1.5 * KB / KEV
    f_hot = lambda x: (x > 0) * x**(2 - gam) * np.exp(-x / 150 - 1.0 * T0 / x)
    f_warm = lambda x: x**(-.5) * np.exp(-x / .3) * np.exp(-1.0 * T0 / x)
    f_disc = lambda n: D.spectrum(n, a, m, lam, rout=min(1e5, 5e4)) * n
    f_dust = lambda n: planck_nu(n, 1300.) * n / 1300.**4 + .7 * planck_nu(n, 250.) * n / 250.**4
    N = lambda f, x: np.sum(f(x)[1:] * lg); eg = H * grid / KEV
    p = dict(disc=(1 - fx - .25) * L * f_disc(nu) / N(f_disc, grid), warm=warm * f_warm(e) / N(f_warm, eg), corona=fx * L * f_hot(e) / N(f_hot, eg),
             dust=torus * L * .6 * f_dust(nu) / N(f_dust, grid))
    return sum(p.values()), p


def ionising(m, lam, a=.5):
    """Photons per second above 13.6 eV: the Q that `gas/agn.ts` expects."""
    nu = np.geomspace(3.29e15, 1e20, 800); s = sed(nu, m, lam, a)[1]; f = s['disc'] + s['warm'] + s['corona']; return np.sum(f[1:] / (H * nu[1:]) * np.diff(np.log(nu)))


def r_band_lsun(m, lam, a=.5):
    """nu L_nu at 0.62 um over the solar value (0.70 Lsun): comparable with the scene's r-band light, for the seen nucleus."""
    s = sed(np.array([C / .62e-4]), m, lam, a)[1]; return float((s['disc'] + s['warm'])[0] / (.70 * LSUN))


def broad_line_radius(l5100): return 10**(1.527 + .533 * np.log10(l5100 / 1e44)) * C * DAY  # cm
def dust_radius(l_bol): return .4 * PC * np.sqrt(l_bol / 1e45)
def line_width(m, r_cm, inc, h=.3): return np.sqrt(G * MSUN * m / r_cm) * np.sqrt(np.sin(inc)**2 + h * h) / 1e5  # km/s
def escape(lat, n0=8., sigma=np.radians(40)): return np.exp(-n0 * np.exp(-(lat / sigma)**2))  # chance to see the nucleus


# --- jet and lobes ------------------------------------------------------------------------------
def jet_radius(z, zb=5e5, k=.58): return np.where(z < zb, 1.5 * (z / 1.)**k, 1.5 * zb**k * (z / zb))  # r_g: paraboloid, then cone
def boost(gamma, th, p=2.7): b = np.sqrt(1 - 1 / gamma**2); return (1 / (gamma * (1 - b * np.cos(th))))**p


def lobe_length(p_jet, t_yr, n0=1e-2, r0=10., slope=1.5):
    """Head distance (kpc) of a powerful jet in gas n0 (r/r0)^-slope: the self-similar law D = c (P t^3/rho r0^b)^(1/(5-b))."""
    rho = n0 * 1.2 * MP * (r0 * 1e3 * PC)**slope; return 1.5 * (p_jet * (t_yr * YR)**3 / rho)**(1 / (5 - slope)) / (1e3 * PC)


def spectral_break(t_yr, b_ug, z=0.):
    """Break frequency (GHz) of an ageing lobe with field b (microgauss); the CMB acts as 3.25(1+z)^2 microgauss."""
    ic = 3.25 * (1 + z)**2; return (1590 * np.sqrt(b_ug) / ((b_ug**2 + ic**2) * np.sqrt(1 + z) * (t_yr / 1e6)))**2


def flicker(t, tau, sigma, seed, n=256):
    """Damped random walk evaluated at any t with no history: cosines whose frequencies follow the walk's own
    Lorentzian spectrum. Its covariance over seeds is exactly sigma^2 exp(-|dt|/tau)."""
    g = np.random.default_rng(seed); w = np.tan(np.pi * (g.random(n) - .5)) / tau; p = g.random(n) * 2 * np.pi
    return sigma * np.sqrt(2 / n) * np.cos(np.asarray(t, float)[..., None] * w + p).sum(-1)
