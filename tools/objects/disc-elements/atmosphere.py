"""One patch of disc surface: plane-parallel, in hydrostatic and radiative balance, heated from below.

EXACT within the model: coherent isotropic scattering, thermal emission, angle-dependent transfer, flux
constant with depth. APPROXIMATE: local thermal equilibrium, no line blanketing beyond plasma.fe_bump, convection
only as a cap on the temperature slope, no Compton energy exchange (matters above ~2e6 K), no heating
inside the atmosphere. `g_net` is the gravity left after radiation pressure: P_gas = g_net * column."""
import numpy as np
import plasma as P

_m, _w = np.polynomial.legendre.leggauss(5); MU, WM = (_m + 1) / 2, _w / 2


def planck(e, t):
    """B_nu cgs; e in eV [f], t [d] -> [d, f]."""
    nu = e * P.EV / P.HP; u = np.minimum(e / (P.KB * np.asarray(t, float)[..., None] / P.EV), 690)
    return 2 * P.HP * nu**3 / P.CL**2 / np.expm1(u)


def feautrier(ka, sc, b, m, h_bot=None, iters=6, f=None, fh=None):
    """Solve the mean intensity by variable Eddington factors, all energies at once.
    ka, sc, b: [d, f]; m: column [d]. Returns J, H (Eddington flux at mid points and surface), f, fh, I(mu) up."""
    chi = ka + sc; eps = ka / chi; dt = np.maximum((chi[1:] + chi[:-1]) / 2 * np.diff(m)[:, None], 1e-30); nd, nf = b.shape
    if f is None: f = np.full((nd, nf), 1 / 3); fh = np.full(nf, .5)
    dbdt_b = np.clip((b[-1] - b[-2]) / dt[-1], -.5 * b[-1], .5 * b[-1])  # where the column is transparent the slope is meaningless: bounded
    for _ in range(iters):
        # moment equation d2(fJ)/dtau2 = eps (J - B)
        a = np.zeros((nd, nf)); c = a.copy(); d = a.copy(); r = a.copy(); dm = (dt[1:] + dt[:-1]) / 2
        a[1:-1] = f[:-2] / (dt[:-1] * dm); c[1:-1] = f[2:] / (dt[1:] * dm)
        d[1:-1] = f[1:-1] * (1 / dt[:-1] + 1 / dt[1:]) / dm + eps[1:-1]; r[1:-1] = eps[1:-1] * b[1:-1]
        c[0] = f[1] / dt[0]; d[0] = f[0] / dt[0] + fh + eps[0] * dt[0] / 2; r[0] = eps[0] * b[0] * dt[0] / 2
        d[-1] = 1.; r[-1] = b[-1]  # deep: thermal
        cp, rp = np.zeros((nd, nf)), np.zeros((nd, nf)); cp[0] = c[0] / d[0]; rp[0] = r[0] / d[0]
        for k in range(1, nd):
            q = d[k] - a[k] * cp[k - 1]; cp[k] = c[k] / q; rp[k] = (r[k] + a[k] * rp[k - 1]) / q
        j = rp.copy()
        for k in range(nd - 2, -1, -1): j[k] += cp[k] * j[k + 1]
        s = eps * b + (1 - eps) * j
        # formal solution, linear source between points
        jj, kk = np.zeros((nd, nf)), np.zeros((nd, nf)); h0 = 0.; up = []
        for mu, w in zip(MU, WM):
            x = dt / mu; ex = np.exp(-x); g = np.where(x > 1e-3, (1 - ex) / np.maximum(x, 1e-30), 1 - x / 2)
            im = np.zeros((nd, nf)); ip = np.zeros((nd, nf)); ip[-1] = b[-1] + mu * dbdt_b
            for k in range(1, nd): im[k] = im[k - 1] * ex[k - 1] + s[k] * (1 - g[k - 1]) + s[k - 1] * (g[k - 1] - ex[k - 1])
            for k in range(nd - 2, -1, -1): ip[k] = ip[k + 1] * ex[k] + s[k] * (1 - g[k]) + s[k + 1] * (g[k] - ex[k])
            jj += w * (im + ip) / 2; kk += w * mu * mu * (im + ip) / 2; h0 = h0 + w * mu * ip[0] / 2; up.append(ip[0])
        jj = np.maximum(jj, 1e-300); f = np.clip(kk / jj, .1, 1.); fh = np.clip(h0 / jj[0], .1, 1.)
    h = np.concatenate([(fh * j[0])[None], (f[1:] * j[1:] - f[:-1] * j[:-1]) / dt])
    return j, h, f, fh, np.array(up)


class Slab: pass


GRAD = .3  # steepest d ln T / d ln P allowed: a stand-in for efficient convection (0.4 ideal gas, 0.1-0.2 in ionisation zones)


def convect(t, dlp):
    t = t.copy(); conv = np.zeros(t.size, bool); lim = np.exp(GRAD * dlp)
    for k in range(1, t.size):
        if t[k] > t[k - 1] * lim: t[k] = t[k - 1] * lim; conv[k] = True
    return t, conv


_TABLES = {}


def table(x):
    k = tuple(np.round(x, 12))
    if k not in _TABLES: _TABLES[k] = P.OpacityTable(np.asarray(x))
    return _TABLES[k]


def solve(teff, g_net, x, nd=80, iters=90, tol=4e-3, grey=None, verbose=False):
    """Returns the converged surface. `grey=(ka, ks)` replaces the opacities, for tests."""
    full = P.common_energies(); kt = P.KB * teff / P.EV; sel = (full > min(.03 * kt, .15)) & (full < max(40 * kt, 60)); e = full[sel]; h0 = P.SB * teff**4 / (4 * np.pi)
    ks0 = .2 * (1 + x[0]); wt = np.gradient(e) * P.EV / P.HP
    # column from thin to well past the thermal depth
    m = np.geomspace(1e-6, 1e3, nd) if grey is None else np.geomspace(1e-5, 60, nd) / sum(grey)
    t = teff * (.75 * (m * ks0 * 2 + .6))**.25 if grey is None else teff * (.75 * (m * sum(grey) + .6))**.25
    tab = None if grey else table(x); f = fh = None; best = None; damp = 1.; last_err = 9.; conv = np.zeros(nd, bool)
    def kap(t):
        if grey: return np.full((nd, e.size), grey[0]), np.full((nd, e.size), grey[1])
        return tab(t, g_net * m, sel)
    def ross(ka, sc, t):
        w = P.dbdt(e, t[:, None]); return np.trapezoid(w, e, axis=1) / np.trapezoid(w / (ka + sc), e, axis=1)
    def depth(ka, sc, t):
        kr = ross(ka, sc, t); return kr, kr[0] * m[0] + np.concatenate([[0], np.cumsum((kr[1:] + kr[:-1]) / 2 * np.diff(m))])
    if grey is None:  # start: grey T(tau) on the real Rosseland depth, column cut where light is well thermalised
        for k in range(20):
            ka, sc = kap(t); kr, tau = depth(ka, sc, t); t = .4 * t + .6 * teff * (.75 * (tau + .6))**.25
            if teff < 6e4: t = convect(t, np.log(m[1] / m[0]))[0]
            if k in (2, 5, 8, 11, 14, 17):
                bb = planck(e, t); th = np.trapezoid(bb, e, axis=1) / np.trapezoid(bb / np.sqrt(3 * ka * (ka + sc)), e, axis=1)  # harmonic: set by the clearest window
                star = np.concatenate([[0], np.cumsum((th[1:] + th[:-1]) / 2 * np.diff(m))]); deep = np.minimum(tau / 40, star / 10)
                last = np.nonzero(deep > 1)[0]; mb = min(m[last[0]] if last.size else m[-1] * 10, 1e5); mt = m[max(np.searchsorted(tau, 3e-6) - 1, 0)]
                new = np.geomspace(max(mt, mb * 1e-9), mb, nd); t = np.interp(np.log(new), np.log(m), t); m = new
    for it in range(iters):
        ka, sc = kap(t); b = planck(e, t); j, h, f, fh, up = feautrier(ka, sc, b, m, iters=5 if it == 0 else 2, f=f, fh=fh)
        if not np.isfinite(j).all(): break
        ht = h @ wt; kj = (ka * j) @ wt; kb = (ka * b) @ wt; bt = b @ wt; jt = j @ wt; chf = ((ka + sc) * np.abs(h)) @ wt / np.maximum(np.abs(h) @ wt, 1e-300)
        err_h = np.where(conv, 0, np.abs(ht / h0 - 1)); heat = np.abs(kj / kb - 1); err = err_h.max()
        if best is None or err + 3 * err_h[0] < best[0] + 3 * best[9][0]: best = (err, t, j, h, up, ka, sc, heat, err_h, ht)
        if verbose: print(it, f'{err_h[0]:.4f} {err_h.max():.4f} {heat.max():.4f}')
        if err < tol and it >= 5: break
        if it == iters - 1: break
        if it > 10 and err > last_err * .97: damp = max(damp * .8, .15)
        last_err = err; dh = h0 - ht
        if conv.any(): dh[np.argmax(conv):] = dh[max(np.argmax(conv) - 1, 0)]
        col = np.concatenate([[0], np.cumsum(chf[1:] * dh[1:] * np.diff(m))])
        ff = (f * j) @ wt / jt; dj = (ff[0] / ff) * dh[0] / ((fh * j[0]) @ wt / jt[0]) + col / ff
        db = bt * (kj / kb - 1) + (kj / jt) / (kb / bt) * dj  # Unsold-Lucy
        s = np.clip(db / (4 * bt), -.12, .12); t = np.clip(np.nan_to_num(t * (1 + damp * s), nan=teff), .3 * teff, 30 * teff)
        if conv.any(): t = t * np.clip(h0 / ht[0], .5, 2)**.1  # a convective layer below carries what is asked: shift it whole
        if grey is None and teff < 6e4: t, conv = convect(t, np.log(m[1] / m[0]))
    err, t, j, h, up, ka, sc, heat, err_h, ht = best
    o = Slab(); o.e, o.t, o.m, o.j, o.up, o.h = e, t, m, j, up, h[0]; o.flux = 2 * np.pi * sum(w * mu * (u @ wt) for w, mu, u in zip(WM, MU, up))  # what really leaves, from the angles
    o.clear = (up[2] * np.exp(-np.sqrt(3 * ka * (ka + sc))[:-1].T @ np.diff(m))) @ wt / (up[2] @ wt)  # share of light from below the column: large = result depends on the disc's real thickness
    o.err = err_h.max(); o.surface_err = err_h[0]
    o.heat = heat.max(); o.teff, o.g, o.x = teff, g_net, x; o.ka, o.sc = ka, sc; return o


def limb(slab, e_ev):
    """Intensity at the 5 fixed angles for energies e_ev, interpolated in log."""
    return np.array([np.exp(np.interp(np.log(e_ev), np.log(slab.e), np.log(np.maximum(u, 1e-300)))) for u in slab.up])


def gravity(coord, teff):
    """Table axis -> g_net in cm/s2. The axis tracks how gravity must climb with radiation pressure."""
    return 10**(coord + 3 * np.maximum(np.log10(teff) - 5, 0))
