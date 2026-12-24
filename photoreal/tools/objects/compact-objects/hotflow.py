"""Transparent flows along Kerr rays: the public analytic code-comparison problem (Gold et al. 2020) and
a thermal synchrotron flow in the same code. Formulas of the test are from memory (PRIOR); matching the
five published total fluxes is what confirms them."""
import numpy as np
from units import *
import rays as R

GOLD = ((0, -3, 0, 0, .9), (0, -2, 0, 1, 0), (0, 0, 10 / 3, 1, .9), (1e5, 0, 10 / 3, 1, .9), (1e6, 0, 100 / 3, 1, .9))
GOLD_FLUX = (1.6465, 1.4360, .4418, .2710, .0255)


def inverse_metric(r, c2, a):
    s2 = 1 - c2; rho = r * r + a * a * c2; dl = r * r - 2 * r + a * a; S = (r * r + a * a)**2 - dl * a * a * s2
    return -S / (rho * dl), -2 * a * r / (rho * dl), (dl - a * a * s2) / (rho * dl * np.maximum(s2, 1e-12))


def velocity(r, c2, l0, a, q=.5):
    """Covariant (u_t, u_phi) of a flow with specific angular momentum l0/(1+R) R^(1+q)."""
    cyl = r * np.sqrt(np.maximum(1 - c2, 0)); l = l0 / (1 + cyl) * cyl**(1 + q); tt, tp, pp = inverse_metric(r, c2, a)
    ub = np.maximum(-(tt - 2 * tp * l + pp * l * l), 1e-12)**-.5
    return -ub, ub * l, tt * -ub + tp * ub * l, tp * -ub + pp * ub * l  # u_t, u_phi, u^t, u^phi


class Flow:
    """visit() that integrates dI/ds = j/nu^2 - alpha nu I backwards along the ray (camera to source)."""

    def __init__(self, size, lam, a, l0, coeffs, m, rmax=60., sub=2, nchan=1):
        self.I = np.zeros((size, nchan)); self.tau = np.zeros((size, nchan)); self.lam, self.a, self.l0 = lam, a, l0
        self.co, self.L, self.rmax, self.sub = coeffs, rg(m), rmax, sub

    def __call__(self, i, s):
        near = (np.maximum(s['u0'], s['u1']) > 1 / self.rmax)
        if not near.any(): return
        i = i[near]; S = {k: v[near] for k, v in s.items()}; x, w = np.polynomial.legendre.leggauss(self.sub)
        for xk, wk in zip((x + 1) / 2, w / 2):
            t = xk * S['f']; u = np.maximum(R.hermite(S['u0'], S['v0'], S['u1'], S['v1'], S['h'], t), 1e-9); r = 1 / u
            ok = r > R.horizon(self.a) * 1.0001; H = S['h'][:, None]
            nz = R.hermite(S['n0'], S['m0'], S['n1'], S['m1'], H, t[:, None])[:, 2]; c2 = np.minimum(nz * nz, 1)
            r = np.where(ok, r, 1e6)
            _, _, ut, up = velocity(r, c2, self.l0, self.a); w = ut - up * self.lam[i]  # emitted frequency / nu_inf
            ds = wk * S['f'] * S['h'] * (r * r + self.a**2 * c2) * self.L  # affine step, cm
            j, al = self.co(r, nz, w)  # emissivity and absorption at the emitted frequency, (n, nchan)
            d_tau = np.where(ok[:, None], al * (w * ds)[:, None], 0); dj = np.where(ok[:, None], j * (ds / w**2)[:, None], 0)
            e = np.exp(-self.tau[i]); self.I[i] += e * dj * np.where(d_tau > 1e-6, -np.expm1(-d_tau) / np.maximum(d_tau, 1e-300), 1)
            self.tau[i] += d_tau


def gold_test(k, n=128, N=40, sub=3):
    """Total flux in Jy of test k. Field +-15 r_g, inclination 60 deg, 230 GHz, 4.063e6 Msun at 7.78 kpc."""
    A, al, h, l0, a = GOLD[k]; nu = 230e9; m, d = 4.063e6, 7.78e3 * PC; C0 = 3e-18

    def co(r, nz, w):
        n = C0 * np.exp(-.5 * ((r / 10)**2 + (h * nz)**2))
        return (n * w**-al)[:, None], (A * n * w**-(2.5 + al))[:, None]
    y, x = np.mgrid[0:n, 0:n]; px = 30 / n; X, Y = ((x + .5) * px - 15).ravel(), (15 - (y + .5) * px).ravel()
    cam = R.camera_infinity(X, Y, np.pi / 3, a); f = Flow(X.size, cam['lam'], a, l0, co, m, sub=sub)
    r = R.Rays(cam, a, N).run(f)
    return f.I[:, 0].sum() * (px * rg(m) / d)**2 / 1e-23, f.I[:, 0].reshape(n, n), r


def thermal_synchrotron(nu, n, b, te):
    """APPROXIMATE isotropic fit (Mahadevan et al. 1996 form, PRIOR). Good for theta_e > 1."""
    th = KB * te / 8.18710e-7; nc = 1.5 * 4.803e-10 * b / (2 * np.pi * 9.10938e-28 * C) * th**2
    x = np.maximum(nu / nc, 1e-12); i = 4.0505 / x**(1 / 6) * (1 + .4 / x**.25 + .5316 / x**.5) * np.exp(-1.8899 * x**(1 / 3))
    j = n * 4.803e-10**2 / C / np.sqrt(3) * nu / (2 * th**2) * i
    return np.where(th > .3, j, 0)


def riaf(freqs, n0, b0=30., te0=3e11, slope=-1.1, tslope=-.84, h=.5):
    """Radiatively inefficient flow: n = n0 r^slope exp(-cos^2/2h^2), T = te0 (r/2)^tslope, B with n^.5/r^.5."""
    fr = np.atleast_1d(freqs)

    def co(r, nz, w):
        n = n0 * (r / 2)**slope * np.exp(-nz * nz / (2 * h * h)); te = te0 * (r / 2)**tslope
        b = b0 * np.sqrt(n / n0 * 2 / r); nu = fr[None, :] * np.maximum(w, 1e-3)[:, None]
        j = thermal_synchrotron(nu, n[:, None], b[:, None], te[:, None]); return j, j / np.maximum(planck_nu(nu, te[:, None]), 1e-300)
    return co
