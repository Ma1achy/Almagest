"""Thin disc of Page and Thorne (1974) around a Kerr hole, with exact shifts. Lengths in r_g.
EXACT within the thin-disc model (no torque at the inner edge, no returning radiation, black inside it).
APPROXIMATE: the colour correction, the slim-disc and hot-flow recipes, marked below."""
import numpy as np
from units import *
import rays as R


def omega(r, a): return 1 / (r**1.5 + a)
def ut(r, a): return (1 + a * r**-1.5) / np.sqrt(1 - 3 / r + 2 * a * r**-1.5)
def energy(r, a): return (1 - 2 / r + a * r**-1.5) / np.sqrt(1 - 3 / r + 2 * a * r**-1.5)
def angmom(r, a): return np.sqrt(r) * (1 - 2 * a * r**-1.5 + a * a / r**2) / np.sqrt(1 - 3 / r + 2 * a * r**-1.5)
def efficiency(a): return 1 - energy(R.isco(a), a)


def shape(r, a):
    """F = Mdot c^2/(4 pi r r_g^2) * shape. Closed form; tends to 3/(2 r^2) far out."""
    r = np.asarray(r, float); x, x0 = np.sqrt(np.maximum(r, R.isco(a))), np.sqrt(R.isco(a)); t = np.arccos(a)
    x1, x2, x3 = 2 * np.cos((t - np.pi) / 3), 2 * np.cos((t + np.pi) / 3), -2 * np.cos(t / 3)
    s = x - x0 - 1.5 * a * np.log(x / x0)
    for p, q, w in ((x1, x2, x3), (x2, x1, x3), (x3, x1, x2)):
        if abs(p) > 1e-12: s = s - 3 * (p - a)**2 / (p * (p - q) * (p - w)) * np.log((x - p) / (x0 - p))
    return np.where(r > R.isco(a), 1.5 / (x**2 * (x**3 - 3 * x + 2 * a)) * s, 0.0)


def shape_integral(r, a, n=20000):
    """The same from the general conservation integral, by quadrature. Used only as a test."""
    rr = np.linspace(R.isco(a), r, n); L = angmom(rr, a); y = energy(rr, a) - omega(rr, a) * L
    I = np.sum((y[1:] + y[:-1]) / 2 * np.diff(L)); dO = -1.5 * np.sqrt(r) * omega(r, a)**2
    return -dO / y[-1]**2 * I


def t_eff(r, a, m, lam):
    """Effective temperature in K for mass m (solar) and lam = L/L_Edd."""
    mdot = lam * EDD * m / (efficiency(a) * C**2)
    return (mdot * C**2 / (4 * np.pi * r * rg(m)**2) * shape(r, a) / SIGMA)**.25


def colour_correction(t):
    """APPROXIMATE. 1 below 3e4 K, rising to 1.7 above 1e5 K (Done et al. 2012 idea, PRIOR)."""
    return np.clip(1 + .7 * np.log(np.maximum(t, 1) / 3e4) / np.log(10 / 3), 1, 1.7)


def g_circular(r, lam, a): return 1 / (ut(r, a) * (1 - omega(r, a) * lam))


def screen(nx, ny, half, inc, a, N=40, rmin=None, rmax=200., count=3, cx=0., cy=0.):
    """Rays for an image `half` r_g wide each side; returns rays, disc hits and shape."""
    y, x = np.mgrid[0:ny, 0:nx]; px = 2 * half / nx
    al = ((x + .5) - nx / 2) * px + cx; be = (ny / 2 - (y + .5)) * px + cy
    return trace(R.camera_infinity(al.ravel(), be.ravel(), inc, a), a, N, rmin, rmax, count)


def trace(cam, a, N=40, rmin=None, rmax=200., count=3):
    st = dict(size=cam['u'].size)
    r = R.Rays(cam, a, N).run(R.plane_hits(count, st, rmin or R.isco(a), rmax))
    if st['n'] is None: st['n'] = np.zeros(st['size'], int); st['R'] = np.zeros((count, st['size'])); st['P'] = st['R'].copy()
    st['hit'] = np.arange(count)[:, None] < st['n']
    rr = np.where(st['hit'], st['R'], 100.); st['g'] = np.where(st['hit'], g_circular(rr, r.lam, a), 0) * r.energy
    return r, st


def visible_xyz(st, a, m, lam, order=0):
    """Light seen by eye: I_obs = g^3 B(nu/g, f T)/f^4 = B(nu, g f T)/f^4, so a table in g f T is exact."""
    r = np.where(st['hit'][order], st['R'][order], 1e9); t = t_eff(r, a, m, lam); f = colour_correction(t)
    return blackbody_xyz(st['g'][order] * f * t) / f[:, None]**4 * st['hit'][order][:, None]


def spectrum(nu, a, m, lam, inc=0., rout=1e5, n=400):
    """Flat-space spectrum L_nu (erg/s/Hz, both faces, isotropic equivalent). APPROXIMATE: no bending."""
    r = np.geomspace(R.isco(a) * 1.0001, rout, n); t = t_eff(r, a, m, lam); f = colour_correction(t)
    b = planck_nu(np.asarray(nu)[:, None], f * t) / f**4
    return 2 * np.pi * np.sum((b * 2 * np.pi * r)[:, 1:] * np.diff(r), 1) * rg(m)**2 * 2
