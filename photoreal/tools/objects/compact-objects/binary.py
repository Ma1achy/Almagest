"""Interacting binaries: Roche geometry, the falling stream, disc and heated star. EXACT: Roche potential and
ballistic stream. APPROXIMATE: disc temperature law, irradiation and light-curve recipes.
Rotating frame, separation 1, G(M1 + M2) = 1, accretor at the origin, donor at (1, 0, 0), q = M_donor/M_accretor."""
import numpy as np
from units import *


def roche_lobe(q): c = q**(1 / 3); return .49 * c * c / (.6 * c * c + np.log(1 + c))  # donor lobe / separation (Eggleton)
def separation(m1, m2, p_hr): return (G * MSUN * (m1 + m2) * (p_hr * 3600)**2 / (4 * np.pi**2))**(1 / 3)
def donor_mass(p_hr): return .11 * p_hr  # main-sequence donor filling its lobe (PRIOR)


def potential(x, y, z, q):
    m2 = q / (1 + q); m1 = 1 - m2; r1 = np.sqrt(x * x + y * y + z * z); r2 = np.sqrt((x - 1)**2 + y * y + z * z)
    return -m1 / r1 - m2 / r2 - .5 * ((x - m2)**2 + y * y)


def gradient(p, q):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; m2 = q / (1 + q); m1 = 1 - m2
    a, b = m1 / (x * x + y * y + z * z)**1.5, m2 / ((x - 1)**2 + y * y + z * z)**1.5
    return np.stack([a * x + b * (x - 1) - (x - m2), (a + b - 1) * y, (a + b) * z], -1)


def l1(q):
    lo, hi = .01, .99
    for _ in range(80):
        m = (lo + hi) / 2
        if gradient(np.array([m, 0., 0.]), q)[0] > 0: lo = m  # still falling to the accretor
        else: hi = m
    return (lo + hi) / 2


def stream(q, r_stop, dt=2e-4, n=20000):
    """Ballistic path from L1 with Coriolis force. Returns positions and velocities up to r_stop."""
    x = l1(q); s = np.array([x - 1e-3, 0, 0, 0.]); path = [s]

    def f(s):
        g = gradient(np.array([s[0], s[1], 0.]), q); return np.array([s[2], s[3], -g[0] + 2 * s[3], -g[1] - 2 * s[2]])
    for _ in range(n):
        h = dt * max(.05, min(1, np.hypot(s[0], s[1])**1.5 * 8)) * 5
        a = f(s); b = f(s + h / 2 * a); c = f(s + h / 2 * b); d = f(s + h * c); s = s + h / 6 * (a + 2 * b + 2 * c + d); path.append(s)
        if np.hypot(s[0], s[1]) < r_stop: break
    return np.array(path)


def jacobi(s, q): return potential(s[:, 0], s[:, 1], 0, q) + .5 * (s[:, 2]**2 + s[:, 3]**2)
def circularisation(q): return (l1(q))**4 * (1 + q)
def tidal_radius(q): return .9 * roche_lobe(1 / q)


def disc_temperature(r_cm, m1, mdot, r_in, l_x=0., albedo=.5, hr=.12, slope=9 / 7):
    """Viscous heating plus X-ray heating of a flared disc (H/r = hr at the outer edge, H ~ r^slope)."""
    r = np.asarray(r_cm, float); v = 3 * G * MSUN * m1 * mdot / (8 * np.pi * r**3) * np.maximum(1 - np.sqrt(r_in / r), 0)
    ro = r.max(); irr = l_x * (1 - albedo) / (4 * np.pi * r * r) * hr * (r / ro)**(slope - 1) * (slope - 1)
    return ((v + irr) / SIGMA)**.25


def donor_surface(q, d, o, steps=90):
    """First hit of rays o + t d with the lobe-filling donor. Marches the potential, then bisects."""
    phi0 = potential(l1(q), 0., 0., q) - 1e-4; c = o - np.array([1., 0, 0]); rad = 1 - l1(q) + .01
    b = (c * d).sum(-1); disc = b * b - (c * c).sum(-1) + rad**2; ok = disc > 0; s = np.sqrt(np.maximum(disc, 0)); t0, t1 = -b - s, -b + s

    def inside(t):
        p = o + t[..., None] * d; return (potential(p[..., 0], p[..., 1], p[..., 2], q) < phi0) & (p[..., 0] > l1(q))
    t = t0.copy(); hit = np.zeros(t.shape, bool); lo = t0.copy()
    for k in range(1, steps + 1):
        tk = t0 + (t1 - t0) * k / steps; new = ok & ~hit & inside(tk); t = np.where(new, tk, t); lo = np.where(new, tk - (t1 - t0) / steps, lo); hit |= new
    for _ in range(18):
        m = (lo + t) / 2; i = inside(m); t = np.where(i, m, t); lo = np.where(i, lo, m)
    return np.where(hit, t, np.inf)


def donor_temperature(p, q, t_pole, l_x=0., a_cm=1., beta=.08, albedo=.5, shield=.12):
    """Gravity darkening and X-ray heating at surface points p."""
    g = np.linalg.norm(gradient(p, q), axis=-1); n = gradient(p, q) / np.maximum(g, 1e-12)[..., None]
    pole = np.linalg.norm(gradient(np.array([1., 0, roche_lobe(q)]), q)); t4 = (t_pole * (g / pole)**beta)**4
    r = np.linalg.norm(p, axis=-1); mu = np.maximum(-(p * n).sum(-1) / r, 0); lit = np.abs(p[..., 2]) / r > shield * 0 + shield * .8
    return (t4 + (1 - albedo) * l_x * mu * lit / (4 * np.pi * (r * a_cm)**2 * SIGMA))**.25, n


# --- light of whole systems (published fits, tags in the document) -----------------------------------
def mv_lmxb(p_hr, l_x): return 1.57 - 2.27 * np.log10(p_hr**(2 / 3) * np.sqrt(l_x / 2.5e38))
def outburst_amplitude(p_hr): return 14.36 - 7.63 * np.log10(p_hr)
def jet_radio(l_x): return 1e29 * (l_x / 1e35)**.61  # 5 GHz nu L_nu, hard state only (PRIOR normalisation)


def state(lam, was_soft):
    """Accretion state with hysteresis: rises to soft above 0.1, returns to hard below 0.02."""
    return bool(lam > .1 or (was_soft and lam > .02))


def xrb_spectrum(e_kev, m, lam, soft, a=.7):
    """nu L_nu shape in erg/s: a disc blackbody sum plus a power law, sharing lam * L_Edd."""
    import disc as D
    e = np.asarray(e_kev, float); nu = e * KEV / H; L = lam * EDD * m; share = .85 if soft else .2
    s = D.spectrum(nu, a, m, lam, rout=1e5) * nu if soft else 0
    if not soft:  # disc cut off far out: cooler by (r_in/r_isco)^-3/4
        s = D.spectrum(nu * 8, a, m, lam, rout=1e5) * nu * 8
    lx = np.geomspace(.01, 1000, 600); g = 2.4 if soft else 1.7; cut = 300. if soft else 100.
    pl = lx**(2 - g) * np.exp(-lx / cut - (.3 if not soft else 1.) / lx); norm = np.sum(pl[1:] * np.diff(np.log(lx)))
    sn = np.geomspace(1e-4, 100, 800); d = D.spectrum((sn if soft else sn * 8) * KEV / H, a, m, lam, rout=1e5) * (sn if soft else sn * 8) * KEV / H
    dn = np.sum(d[1:] * np.diff(np.log(sn))); return s * share * L / dn, (1 - share) * L * e**(2 - g) * np.exp(-e / cut - (.3 if not soft else 1.) / e) / norm


def dwarf_nova(t_d, recur=40., width=8., amp=4., rise=.8):
    """Magnitudes above quiescence, a repeating outburst as a closed form of time."""
    x = np.asarray(t_d, float) % recur; up = 1 / (1 + np.exp(-(x - 2) / (rise / 4))); dn = 1 / (1 + np.exp((x - 2 - width) / (rise * .6)))
    return amp * up * dn
