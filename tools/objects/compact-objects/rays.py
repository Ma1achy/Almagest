"""Null rays in Kerr space-time, G = M = c = 1. EXACT equations, numerical integration.

State: u = 1/r, unit direction n = (x, y, cos theta), Mino time. No square roots, turning points or
pole singularity, and infinity (u = 0) is a finite step away. A camera ray runs backwards along the
photon. That is a forward ray in the space-time with the opposite spin and lambda -> -lambda, so
the integrator is given a_back = -a. `lam` below is always the PHOTON's own L_z/E.
"""
import numpy as np


def horizon(a): return 1 + np.sqrt(1 - a * a)


def isco(a):
    """Innermost stable circular orbit; a > 0 means the disc turns with the hole."""
    z1 = 1 + np.cbrt(1 - a * a) * (np.cbrt(1 + a) + np.cbrt(1 - a)); z2 = np.sqrt(3 * a * a + z1 * z1)
    return 3 + z2 - np.sign(a) * np.sqrt((3 - z1) * (3 + z1 + 2 * z2)) if a else 6.0


def photon_orbit(a):
    """Equatorial circular photon orbit, prograde for a > 0."""
    return 2 * (1 + np.cos(2 / 3 * np.arccos(-a)))


def camera_infinity(alpha, beta, inc, a):
    """Screen (alpha, beta) in r_g at infinity; alpha to the right with the spin axis up."""
    alpha, beta = np.broadcast_arrays(np.asarray(alpha, float), np.asarray(beta, float)); s, c = np.sin(inc), np.cos(inc)
    lam = -alpha * s; eta = (alpha**2 - a * a) * c * c + beta**2; o = np.zeros_like(alpha)
    # Backward ray: phi rate is -lam/sin^2, theta falls as beta rises (it leaves upwards).
    return dict(u=o.copy(), du=o + 1, n=np.stack([o + s, o, o + c], -1),
                dn=np.stack([-beta * c, alpha, beta * s], -1), lam=lam, eta=eta, energy=o + 1)


def camera_local(d, r, theta, a, beta_phi=0.0):
    """Camera at rest in the zero-angular-momentum frame at (r, theta), optionally orbiting at beta_phi.
    d: unit view directions (radial out, theta, phi). energy = local photon energy / energy at infinity."""
    A = -a; s, c = np.sin(theta), np.cos(theta); d = np.array(d, float)
    k = np.ones(d.shape[:-1])
    if beta_phi:  # aberrate the backward direction into the static-like frame
        b, g = -beta_phi, 1 / np.sqrt(1 - beta_phi**2)  # photon direction is -d
        k = g * (1 + b * d[..., 2]); d = np.stack([d[..., 0], d[..., 1], g * (d[..., 2] + b)], -1) / k[..., None]
    rho2 = r * r + a * a * c * c; dl = r * r - 2 * r + a * a; S = (r * r + a * a)**2 - dl * a * a * s * s
    N = np.sqrt(rho2 * dl / S); w = 2 * A * r / S; gp = np.sqrt(S / rho2) * s
    lam = d[..., 2] * gp / (N + w * d[..., 2] * gp); E = (1 - w * lam) / N
    tt = E * d[..., 1] * np.sqrt(rho2); rr = E * d[..., 0] * np.sqrt(rho2 * dl)
    eta = tt**2 - A * A * c * c + lam**2 * (c / s)**2; f = lam / s
    o = np.zeros_like(lam)
    return dict(u=o + 1 / r, du=-rr / r**2, n=np.stack([o + s, o, o + c], -1),
                dn=np.stack([tt * c, f, -tt * s], -1), lam=-lam, eta=eta, energy=E / k)




class Rays:
    """Integrate a batch. `N` sets the step h = (2/N)/sqrt(1 + q/4 + 4.5 k u)."""

    def __init__(self, cam, a, N=40):
        self.a, self.A, self.N = a, -a, N
        self.lam, self.eta = cam['lam'], cam['eta']; self.energy = cam['energy']
        A = self.A; L = -self.lam
        self.k = self.eta + (L - A)**2; self.q = self.eta + L * L; self.c1 = A * A - self.q; self.al = A * A - A * L
        self.u, self.du = cam['u'].copy(), cam['du'].copy(); self.n, self.dn = cam['n'].copy(), cam['dn'].copy()
        self.phi = np.zeros_like(self.u); self.steps = np.zeros(self.u.shape, int)
        self.uh = 1 / (horizon(a) * (1 + 1e-6))

    def acc(self, u, n, i):
        A2 = self.A**2
        fu = u * (self.c1[i] + 3 * self.k[i] * u - 2 * A2 * self.eta[i] * u * u)
        nz = n[..., 2:3]; fn = -(self.q[i][..., None] + 2 * A2 * nz**2) * n
        fn[..., 2] += A2 * n[..., 2]
        fp = self.A * ((1 + u * u * self.al[i]) / np.maximum(1 - 2 * u + A2 * u * u, 1e-12) - 1)
        return fu, fn, fp

    def run(self, visit=None, max_steps=4000, tail=True):
        """visit(i, s) is called for each accepted step with the live ray indices and a step record:
        end states, h and phi drift, so the caller can find surfaces or integrate media."""
        i = np.arange(self.u.size); self.captured = np.zeros(self.u.size, bool); self.done = np.zeros(self.u.size, bool)
        out = np.zeros(self.n.shape)
        for _ in range(max_steps):
            u, v, n, m = self.u[i], self.du[i], self.n[i], self.dn[i]
            h = 2 / self.N / np.sqrt(1 + self.q[i] / 4 + 4.5 * self.k[i] * np.maximum(u, 0)); H = h[:, None]
            a1, b1, p1 = self.acc(u, n, i)
            ua, na = u + h / 2 * v + h * h / 8 * a1, n + H / 2 * m + H * H / 8 * b1
            a2, b2, p2 = self.acc(ua, na, i)
            ub, nb = u + h * v + h * h / 2 * a2, n + H * m + H * H / 2 * b2
            a3, b3, p3 = self.acc(ub, nb, i)
            u1 = u + h * v + h * h / 6 * (a1 + 2 * a2); v1 = v + h / 6 * (a1 + 4 * a2 + a3)
            n1 = n + H * m + H * H / 6 * (b1 + 2 * b2); m1 = m + H / 6 * (b1 + 4 * b2 + b3)
            dphi = h / 6 * (p1 + 4 * p2 + p3)
            esc = (u1 <= 0) & (v1 < 0); cap = u1 >= self.uh
            f = np.ones_like(h)
            if esc.any():  # land exactly on infinity
                x = h[esc] * u[esc] / np.maximum(u[esc] - u1[esc], 1e-300)
                for _ in range(4):
                    x -= (u[esc] + v[esc] * x + a1[esc] * x * x / 2 + (a2 - a1)[esc] * x**3 / (3 * h[esc])) / \
                         (v[esc] + a1[esc] * x + (a2 - a1)[esc] * x * x / h[esc])
                f[esc] = x / h[esc]
            if visit is not None:
                visit(i, dict(u0=u, v0=v, n0=n, m0=m, u1=u1, v1=v1, n1=n1, m1=m1, h=h, phi0=self.phi[i], dphi=dphi, f=f, cap=cap))
            if esc.any():
                e = np.nonzero(esc)[0]; t = f[e][:, None]
                ne = hermite(n[e], m[e], n1[e], m1[e], H[e], t)
                ph = self.phi[i[e]] + dphi[e] * f[e]; out[i[e]] = rotate(ne, ph); self.done[i[e]] = True
            self.captured[i[cap]] = True
            self.u[i], self.du[i], self.n[i], self.dn[i] = u1, v1, n1, m1; self.phi[i] += dphi; self.steps[i] += 1
            i = i[~(esc | cap)]
            if not i.size: break
        self.direction = out / np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-300); self.lost = i
        return self


def hermite(y0, d0, y1, d1, h, t):
    return y0 + t * (h * d0 + t * (3 * (y1 - y0) - h * (2 * d0 + d1) + t * (2 * (y0 - y1) + h * (d0 + d1))))


def rotate(n, phi):
    c, s = np.cos(phi), np.sin(phi)
    return np.stack([c * n[..., 0] - s * n[..., 1], s * n[..., 0] + c * n[..., 1], n[..., 2]], -1)


def plane_hits(count, store, rmin, rmax):
    """visit() that records up to `count` crossings of the spin equator between rmin and rmax."""
    store['r'], store['phi'], store['n'] = [], [], None

    def visit(i, s):
        z0, z1 = s['n0'][:, 2], s['n1'][:, 2]
        j = np.nonzero((z0 * z1 < 0))[0]
        if not j.size: return
        h = s['h'][j]; t = z0[j] / (z0[j] - z1[j])
        for _ in range(5):
            f = hermite(z0[j], s['m0'][j, 2], z1[j], s['m1'][j, 2], h, t); e = 1e-5
            g = (hermite(z0[j], s['m0'][j, 2], z1[j], s['m1'][j, 2], h, t + e) - f) / e
            t = np.clip(t - f / np.where(np.abs(g) > 1e-12, g, 1), 0, 1)
        u = hermite(s['u0'][j], s['v0'][j], s['u1'][j], s['v1'][j], h, t)
        p = rotate(hermite(s['n0'][j], s['m0'][j], s['n1'][j], s['m1'][j], h[:, None], t[:, None]), s['phi0'][j] + s['dphi'][j] * t)
        ok = (t <= s['f'][j]) & (u > 1 / rmax) & (u < 1 / rmin); j, u, p = i[j[ok]], u[ok], p[ok]
        if store['n'] is None: store['n'] = np.zeros(store['size'], int); store['R'] = np.zeros((count, store['size'])); store['P'] = np.zeros((count, store['size']))
        k = store['n'][j]; g = k < count
        store['R'][k[g], j[g]] = 1 / u[g]; store['P'][k[g], j[g]] = np.arctan2(p[g, 1], p[g, 0]); store['n'][j[g]] += 1
    return visit


# --- exact references -------------------------------------------------------------------------
B_CRIT = 3 * np.sqrt(3)


def _gl(n=400): return np.polynomial.legendre.leggauss(n)


def schwarzschild_deflection(b):
    """Full bend angle from infinity to infinity. Exact quadrature after removing the end singularity."""
    x, w = _gl(); v = (x + 1) / 2; w = w / 2; out = []
    for B in np.atleast_1d(b):
        r0 = 2 * B / np.sqrt(3) * np.cos(np.arccos(-B_CRIT / B) / 3)  # outer root of r^3 = b^2 (r - 2)
        # phi = 2 int dt / sqrt(1 - 2q - t^2 (1 - 2 q t)); t = 1 - v^2, q = 1/r0
        q = 1 / r0; t = 1 - v * v; g = 1 + t - 2 * q * (1 + t + t * t)
        out.append(4 * np.sum(w / np.sqrt(g)) - np.pi)
    return np.array(out)


def kerr_equatorial_deflection(b, a):
    """Bend of an equatorial ray with impact b (b > 0 turns with the hole). Quadrature to a turning point."""
    al = a * a - a * b; k = (b - a)**2
    U = np.polynomial.Polynomial([1, 0, 2 * al - k, 2 * k, al * al - a * a * k])
    r = U.roots(); um = min(z.real for z in r if abs(z.imag) < 1e-9 and z.real > 0)
    Q = (U // np.polynomial.Polynomial([um, -1])); x, w = _gl(2000); v = (x + 1) / 2; u = um * (1 - v * v)
    f = b - a + a * (1 + al * u * u) / (1 - 2 * u + a * a * u * u)
    return abs(2 * np.sum(w / 2 * f * 2 * np.sqrt(um) / np.sqrt(Q(u)))) - np.pi


def critical_curve(a, inc, n=2000):
    """Shadow edge on the screen of a distant observer (Bardeen), as (alpha, beta >= 0)."""
    if a == 0: t = np.linspace(0, np.pi, n); return B_CRIT * np.cos(t), B_CRIT * np.sin(t)
    r = np.linspace(photon_orbit(abs(a)), photon_orbit(-abs(a)), n * 20)
    lam = (r * r * (3 - r) - a * a * (r + 1)) / (a * (r - 1)); eta = r**3 * (4 * a * a - r * (r - 3)**2) / (a * a * (r - 1)**2)
    s, c = np.sin(inc), np.cos(inc); b2 = eta + a * a * c * c - (lam * c / s)**2; ok = b2 >= 0
    return -lam[ok] / s, np.sqrt(b2[ok])


def straight_kick(b): return 4 / b
