"""Synchrotron and inverse-Compton light of power-law electrons. CGS. Exact formulae by quadrature unless marked."""
import json
from pathlib import Path
import subprocess
import numpy as np
E_, ME, C, H, KB = 4.80320e-10, 9.10938e-28, 2.99792458e10, 6.62607e-27, 1.380649e-16
SIGT = 6.65246e-25
TCMB = json.loads(subprocess.check_output(["node", Path(__file__).resolve().parents[1] / "universe" / "history.mjs"]))["firstLightKelvin"]


def _k53(x):
    """K_{5/3} from its integral representation, for scalar arrays."""
    t = np.linspace(0, 12, 1200); x = np.asarray(x, float)[..., None]; f = np.exp(-x * np.cosh(t)) * np.cosh(5 / 3 * t); return np.trapezoid(f, t, axis=-1)


def _tables():
    x = np.geomspace(1e-6, 60, 500); k = _k53(x); f = np.zeros_like(x); d = np.diff(x)
    # cumulative integral of K53 in log space from the top
    y = k * x; lg = np.diff(np.log(x)); f[:-1] = np.cumsum((.5 * (y[1:] + y[:-1]) * lg)[::-1])[::-1]; return x, x * f


X, F = _tables()


def kernel(x): return np.where(x < X[0], 2.1495 * np.asarray(x)**(1 / 3), np.interp(x, X, F, right=0.))  # F(x), peak 0.918 at 0.286


def j_nu(nu, b_perp, k, p, gmin=1., gmax=1e12, gbreak=None):
    """Emissivity (erg/s/cm3/Hz/sr) of n(g) = k g^-p. With gbreak: electrons aged with pitch-angle scattering (the JP
    solution), n = k g^-p (1 - g/gbreak)^(p-2) and nothing above the break."""
    hi = gmax if gbreak is None else min(gmax, gbreak); g = np.geomspace(gmin, hi, 1500); n = k * g**-p
    if gbreak is not None: n = n * np.maximum(1 - g / gbreak, 0)**(p - 2)
    nuc = 3 * E_ * b_perp * g**2 / (4 * np.pi * ME * C); f = kernel(np.asarray(nu, float)[..., None] / nuc) * n * g
    return np.sqrt(3) * E_**3 * b_perp / (4 * np.pi * ME * C**2) * np.trapezoid(f, np.log(g), axis=-1)


def pol_fraction(p): return (p + 1) / (p + 7 / 3)
def break_gamma(t_s, b, z=0.): return 1 / (4 * SIGT / (3 * ME * C) * (b * b / (8 * np.pi) + 4.17e-13 * (TCMB / 2.7255 * (1 + z))**4) * t_s)
def nu_c(g, b): return 3 * E_ * b * g * g / (4 * np.pi * ME * C)
def b_cmb(z=0.): return np.sqrt(8 * np.pi * 4.17e-13) * (1 + z)**2


def age_table(p, n=240):
    """Factor by which ageing lowers a power law, against log10(nu / nu_break); nu_break = nu_c(gbreak)."""
    b, gb = 1e-5, 1e4; lx = np.linspace(-6, 3, n); nu = 10**lx * nu_c(gb, b)
    # extend the power law far below so both share the same low end
    a = j_nu(nu, b, 1., p, gmin=.01, gbreak=gb); z = j_nu(nu, b, 1., p, gmin=.01); return lx, np.maximum(a / z, 1e-30)


def b_equipartition(j, nu, p, gmin=100., gmax=1e6, kappa=1.):
    """Field where particles (times kappa) and field have equal energy, for emissivity j at nu; B perpendicular = 0.8 B."""
    lo, hi = -9., 1.
    for _ in range(60):
        m = .5 * (lo + hi); b = 10**m; k = j / j_nu(np.array([nu]), .8 * b, 1., p, gmin, gmax)[0]; g = np.geomspace(gmin, gmax, 400)
        ue = kappa * k * ME * C**2 * np.trapezoid(g**(2 - p), np.log(g)); lo, hi = (m, hi) if ue > b * b / (8 * np.pi) else (lo, m)
    return 10**(.5 * (lo + hi)), k


def ic_cmb(nu, k, p, z=0.):
    """Inverse-Compton emissivity of n = k g^-p on the microwave background (Thomson limit, isotropic, exact integral)."""
    t = TCMB * (1 + z); g = np.geomspace(1, 1e8, 900); e0 = np.geomspace(1e-3, 30, 160) * KB * t; ng = 8 * np.pi / (H * C)**3 * e0**2 / np.expm1(e0 / (KB * t)); out = []
    for e1 in H * np.atleast_1d(nu):
        x = e1 / (4 * g[:, None]**2 * e0); fx = np.where(x < 1, 2 * x * np.log(np.where(x < 1, x, 1)) + x + 1 - 2 * x * x, 0); q = np.trapezoid(ng * fx / e0 * e0, np.log(e0), axis=1)
        out.append(.75 * SIGT * C * e1 * np.trapezoid(k * g**-p / g**2 * q * g, np.log(g)) * H / (4 * np.pi))
    return np.array(out)
