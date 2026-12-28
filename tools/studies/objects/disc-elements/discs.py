"""Whole discs made of local patches: temperature and gravity by radius, spectra, and pictures through curved rays.
One interface for all feeds: `light(name, e, t, gcoord, mu)`."""
import functools, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'compact-objects'))
import units as U, disc as D, rays as R
import ironline as L, plasma as P
from grid import Surface

HC = 1.2398419  # eV um
BANDS = {'visible': (1.65, 3.3), 'ultraviolet': (4.1, 13.0), 'X-ray': (300., 5000.)}  # eV
surface = functools.lru_cache(None)(Surface)


def g_coord(t, omega, mu_mean=.8):
    """Gravity coordinate of the photosphere: 3 scale heights up in a gas-supported disc whose midplane is 4 x hotter. ESTIMATE."""
    cs = np.sqrt(1.38e-16 * 4 * t / (mu_mean * 1.67e-24)); return np.clip(np.log10(3 * omega * cs) - 3 * np.maximum(np.log10(np.maximum(t, 1)) - 5, 0), 3, 5)


def white_dwarf(mdot=1e17, m=.8, rin=7e8, rout=1.2e10, n=160):
    """Radii (cm), T, gravity coordinate of a steady disc around a white dwarf (flat space is good to 1e-3 here)."""
    r = np.geomspace(rin * 1.02, rout, n); gm = U.G * U.MSUN * m; t = (3 * gm * mdot / (8 * np.pi * U.SIGMA * r**3) * (1 - np.sqrt(rin / r)))**.25; return r, t, g_coord(t, np.sqrt(gm / r**3))


def hole(m, lam, a, rout=1e3, n=200):
    r = np.geomspace(R.isco(a) * 1.02, rout, n); t = D.t_eff(r, a, m, lam); return r, t, g_coord(t, D.omega(r, a) * U.C / U.rg(m))


def flat_spectrum(name, e, r_cm, t, g, inc=0.):
    """nu L_nu, isotropic equivalent (erg/s) seen at inclination inc, no bending or shifts."""
    i = light(name, e, t, g, np.cos(inc)); return 4 * np.pi * np.cos(inc) * np.trapezoid(i * (2 * np.pi * r_cm)[:, None], r_cm, axis=0) * e * P.EV / P.HP


def light(name, e, t, g, mu):
    """Local intensity at any temperature. Below the grid (5012 K) the departure from a blackbody is faded out by 3500 K:
    a neutral choice, NOT physics: molecules and grains take over there (cloud/molecules)."""
    t = np.atleast_1d(np.asarray(t, float)); s = surface(name); r = s.ratio(e, np.maximum(t, 5012), g, mu); r = r * np.clip(np.log(t / 3500) / np.log(5012 / 3500), 0, 1)[:, None]
    e = np.broadcast_to(np.atleast_2d(e), r.shape); u = np.minimum(e / (P.KB * np.maximum(t, 30)[:, None] / P.EV), 680); nu = e * P.EV / P.HP
    return 2 * P.HP * nu**3 / P.CL**2 / np.expm1(u) * np.exp(np.clip(r, -60, 60))


def trace(nx, ny, half, inc, a, rmax, N=26, cx=0., cy=0.):
    """Camera rays with g, radius and emission angle of the first two disc crossings."""
    ry, st = D.screen(nx, ny, half, inc, a, N, None, rmax, 2, cx, cy); st['mu'] = [L.emission_mu(ry, st, k) for k in (0, 1)]; st['dir'] = ry.direction; st['cap'] = ry.captured; return st


def shade(st, name, m, lam, a, energies):
    """I_nu at the observer [pixels, energies]: I_nu/nu^3 is kept along the ray, so I(e) = g^3 I_emitted(e/g)."""
    r, t, g = hole(m, lam, a, 1.02 * max(st['R'].max(), 10)); out = np.zeros((st['size'], len(energies)))
    j = np.nonzero(st['hit'][0])[0]; rr, gg, mu = st['R'][0][j], st['g'][0][j], st['mu'][0][j]; T = np.interp(rr, r, t); G = np.interp(rr, r, g)
    for s in range(0, j.size, 20000):
        k = slice(s, s + 20000); e = np.asarray(energies)[None] / gg[k, None]; out[j[k]] = light(name, e, T[k], G[k], mu[k]) * gg[k, None]**3
    return out


def visible_rgb(i_nu_on_wave): return U.rgb_of(U.xyz_of(i_nu_on_wave))


WAVE_E = HC / U.WAVE


def lab(rgb, white):
    """CIE Lab of linear sRGB with `white` luminance as 100."""
    m = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]); x = np.asarray(rgb) @ m.T / white / np.array([.9505, 1., 1.089]); f = np.cbrt(np.maximum(x, .008856)); f = np.where(x > .008856, f, 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def rank(rows=None):
    """Change in V brightness (mag) and pure colour (Lab distance at equal luminance) against the solar feed, whole-disc light."""
    out = {}
    for sysname, (r, t, g) in rows.items():
        base = None
        for n in ('solar', 'poor', 'nucleus', 'tde', 'he_star', 'he_wd', 'co_wd', 'fallback', 'rock'):
            i = light(n, WAVE_E, t, g, .577); tot = np.trapezoid(i * r[:, None], r, axis=0); xyz = U.xyz_of(tot); rgb = U.rgb_of(xyz)
            euv = {b: np.trapezoid(np.trapezoid(light(n, ee, t, g, .577) * r[:, None], r, axis=0), ee) for b, ee in ((b, np.geomspace(*v, 60)) for b, v in BANDS.items())}
            if base is None: base = (xyz[1], rgb, euv)
            c = lab(rgb / xyz[1], 1.) - lab(base[1] / base[0], 1.); out[sysname, n] = (-2.5 * np.log10(xyz[1] / base[0]), np.linalg.norm(c), *[-2.5 * np.log10(max(euv[b], 1e-300) / base[2][b]) if base[2][b] > 1e-4 * sum(base[2].values()) else np.nan for b in ('ultraviolet', 'X-ray')])
    return out


SYSTEMS = {'white dwarf disc, bright': lambda: white_dwarf(1e17), 'white dwarf disc, faint': lambda: white_dwarf(1e16), '10 Msun hole, 10%': lambda: hole(10, .1, .7, 1e5),
           '1e6 Msun hole, 30%': lambda: hole(1e6, .3, .7, 2e3), '1e8 Msun hole, 10%': lambda: hole(1e8, .1, .7, 1e3), '1e10 Msun hole, 1%': lambda: hole(1e10, .01, .7, 100)}
if __name__ == '__main__':
    k = sys.argv[1:] or list(SYSTEMS)
    for (s, n), v in rank({q: SYSTEMS[q]() for q in k}).items(): print(f'{s:26s} {n:9s} dV {v[0]:+.2f}  dColour {v[1]:5.1f}  dUV {v[2]:+.2f}  dX {v[3]:+.2f}')
