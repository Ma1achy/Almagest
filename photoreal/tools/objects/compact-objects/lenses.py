"""Curved rays in the engine: where bending may stop, and how several holes combine.
The exact test bed for two holes is the Majumdar-Papapetrou solution (two holes whose charge balances their
gravity). It is not astrophysical, but it is an exact static space-time in which rays obey a simple
refraction law, so any combining rule can be measured against the truth."""
import numpy as np
import rays as R


def mp_trace(x, v, holes, r_far, eps=.02, nmax=40000):
    """Rays in ds^2 = -dt^2/U^2 + U^2 dx^2, U = 1 + sum m/|x - c|: x'' = grad(n^2/2), n = U^2, |x'| = n. EXACT equations."""
    def field(x):
        U = np.ones(len(x)); g = np.zeros_like(x); near = np.full(len(x), np.inf)
        for c, m in holes: d = x - c; r = np.linalg.norm(d, axis=1); U += m / r; g -= (m / r**3)[:, None] * d; near = np.minimum(near, r / m)
        return U, 2 * U[:, None]**3 * g, near
    x = x.copy(); U, a, nr = field(x); v = v / np.linalg.norm(v, axis=1)[:, None] * U[:, None]**2; cap = np.zeros(len(x), bool); live = np.arange(len(x))
    for _ in range(nmax):
        X, V = x[live], v[live]; U, a1, nr = field(X); h = eps * nr * min(m for _, m in holes) / U**2; h = h[:, None]
        a2 = field(X + h / 2 * V + h * h / 8 * a1)[1]; a3 = field(X + h * V + h * h / 2 * a2)[1]
        x[live] = X + h * V + h * h / 6 * (a1 + 2 * a2); v[live] = V + h / 6 * (a1 + 4 * a2 + a3); nr = field(x[live])[2]
        c = nr < .02; cap[live[c]] = True; out = (np.linalg.norm(x[live], axis=1) > r_far) & ((x[live] * v[live]).sum(1) > 0); live = live[~(c | out)]
        if not live.size: break
    return x, v / np.linalg.norm(v, axis=1)[:, None], cap


def add_rule(x, v, holes, r_far, eps=.03, charged=True, nmax=40000):
    """The engine rule for close holes: one ray, and at each step the sum of every hole's own exact single-hole pull
    x'' = -h^2 (3m/r^5 - 2 m^2/r^6) d, h = |d x v| taken about that hole. Without the charge term this is Schwarzschild.
    Exact for one hole, in
    which case x is the areal position; APPROXIMATE for more."""
    def acc(x, v):
        a = np.zeros_like(x); near = np.full(len(x), np.inf)
        for c, m in holes:
            d = x - c; r = np.linalg.norm(d, axis=1)
            h2 = (np.cross(d, v)**2).sum(1); a -= (h2 * (3 * m / r**5 - (2 * m * m / r**6 if charged else 0)))[:, None] * d; near = np.minimum(near, r / m)
        return a, near
    x, v = x.copy(), v / np.linalg.norm(v, axis=1)[:, None]; cap = np.zeros(len(x), bool); live = np.arange(len(x)); steps = np.zeros(len(x), int); ms = min(m for _, m in holes)
    for _ in range(nmax):
        X, V = x[live], v[live]; a1, nr = acc(X, V); h = (eps * nr * ms / np.maximum(np.linalg.norm(V, axis=1), 1))[:, None]
        a2, _n = acc(X + h / 2 * V, V + h / 2 * a1); a3, _n = acc(X + h / 2 * V + h * h / 4 * a1, V + h / 2 * a2); a4, _n = acc(X + h * V + h * h / 2 * a2, V + h * a3)
        x[live] = X + h * V + h * h / 6 * (a1 + a2 + a3); v[live] = V + h / 6 * (a1 + 2 * a2 + 2 * a3 + a4); steps[live] += 1
        nr = acc(x[live], v[live])[1]; c = nr < (1.02 if charged else 2.02); cap[live[c]] = True
        out = (np.linalg.norm(x[live], axis=1) > r_far) & ((x[live] * v[live]).sum(1) > 0); live = live[~(c | out)]
        if not live.size: break
    return x, v / np.linalg.norm(v, axis=1)[:, None], cap, steps


def index_rule(x, v, holes, r_far, eps=.03, charged=True, nmax=40000):
    """Engine rule for a close pair without spin: x'' = grad(n^2/2) with n the PRODUCT of the single-hole indices,
    (1 + m/r)^2 for the charged test, (1 + m/2r)^3/(1 - m/2r) for Schwarzschild. Exact for one hole in isotropic
    coordinates; for more it leaves out terms of order m1 m2/(r1 r2)."""
    def field(x):
        n = np.ones(len(x)); g = np.zeros_like(x); near = np.full(len(x), np.inf)
        for c, m in holes:
            d = x - c; r = np.linalg.norm(d, axis=1); near = np.minimum(near, r / m)
            if charged: n = n * (1 + m / r)**2; dl = 2 * (-m / r**2) / (1 + m / r)
            else: q = m / (2 * r); n = n * (1 + q)**3 / (1 - q); dl = -(q / r) * (3 / (1 + q) + 1 / (1 - q))
            g += (dl / r)[:, None] * d
        return n, (n * n)[:, None] * g, near
    x = x.copy(); n, a, _r = field(x); v = v / np.linalg.norm(v, axis=1)[:, None] * n[:, None]; cap = np.zeros(len(x), bool); live = np.arange(len(x)); ms = min(m for _, m in holes); edge = .02 if charged else .505
    for _ in range(nmax):
        X, V = x[live], v[live]; n, a1, nr = field(X); h = (eps * nr * ms / n)[:, None]; a2 = field(X + h / 2 * V + h * h / 8 * a1)[1]; a3 = field(X + h * V + h * h / 2 * a2)[1]
        x[live] = X + h * V + h * h / 6 * (a1 + 2 * a2); v[live] = V + h / 6 * (a1 + 4 * a2 + a3); nr = field(x[live])[2]; c = nr < edge; cap[live[c]] = True
        live = live[~(c | ((np.linalg.norm(x[live], axis=1) > r_far) & ((x[live] * v[live]).sum(1) > 0)))]
        if not live.size: break
    return x, v / np.linalg.norm(v, axis=1)[:, None], cap


def thin_rule(x, v, holes, deflect, spread=True):
    """The engine rule for well separated holes (any spin, through `deflect`): straight flight and one exact single-hole
    turn at each closest approach. `spread` adds the sideways shift, up to 2m, that comes from a far hole pulling all
    along the path and not at one point: (2m/B)(sqrt(s^2 + B^2) - |s|), s measured from that hole's closest approach."""
    x, v = x.copy(), v / np.linalg.norm(v, axis=1)[:, None]; cap = np.zeros(len(x), bool)
    # each ray meets the holes in its own order; loop over rank
    key = np.stack([((c - x) * v).sum(1) for c, _ in holes], 1); order = np.argsort(key, 1); C = np.array([c for c, _ in holes]); M = np.array([m for _, m in holes])
    for rank in range(len(holes)):
        j = order[:, rank]; c, m = C[j], M[j]; d = x - c; t = -(d * v).sum(1); p = d + t[:, None] * v
        if spread:
            for k in range(len(holes)):
                o = c + p - C[k]; s = (o * v).sum(1); q = o - s[:, None] * v; B = np.linalg.norm(q, axis=1); w = np.where(j == k, 0, 2 * M[k] / np.maximum(B, 1e-9)**2 * (np.sqrt(s * s + B * B) - np.abs(s))); p = p - w[:, None] * q
        b = np.linalg.norm(p, axis=1); al, k = deflect(b / m); cap |= k; e = -p / b[:, None]; ca, sa = np.cos(al)[:, None], np.sin(al)[:, None]
        x = c + ca * p + sa * b[:, None] * v; v = ca * v + sa * e  # the outgoing line keeps the impact b
    return x, v, cap


def tail_bend(b, r, m=1.):
    """Bend still to come, in areal coordinates, on a ray leaving radius r with impact b: first order in m/b.
    It falls as (3m/4b)(b/r)^4, so rays that dive in can be handed back early."""
    c = np.sqrt(np.maximum(1 - (b / r)**2, 0)); return 3 * m / b * (2 / 3 - c + c**3 / 3)


def miss_bend(b, m=1.):
    """Whole bend of a ray that never enters the integrated sphere, to second order."""
    return 4 * m / b + 15 * np.pi / 4 * (m / b)**2


def exact_tail(b, r):
    """Reference for tail_bend: swept angle beyond r minus what a straight line would sweep."""
    x, w = np.polynomial.legendre.leggauss(400); u = (x + 1) / 2 / r; k = 1 / np.sqrt(1 / b**2 - u * u + 2 * u**3); f = 1 / np.sqrt(1 / b**2 - 1 / r**2 + 2 / r**3) / r
    return float((k * w).sum() / 2 / r - np.arctan(f))


def drop_radius(pixel_rad, accuracy=.05): return 4 / (accuracy * pixel_rad)


class StarTable:
    """Where a point source at angle psi behind a Schwarzschild hole appears, for a camera at distance d (r_g).
    One table b -> swept angle; images are roots of it. Flux gain = sin(theta) dtheta / (sin(psi) dpsi)."""

    def __init__(self, d, n=4000):
        self.d = d; x, w = np.polynomial.legendre.leggauss(300); y = (x + 1) / 2; w = w / 2
        e = np.geomspace(1e-9, 1, n); bmax = d / np.sqrt(1 - 2 / d); b = R.B_CRIT + (bmax - R.B_CRIT) * e; b = b[:-1]
        r0 = 2 * b / np.sqrt(3) * np.cos(np.arccos(-R.B_CRIT / b) / 3); q = 1 / r0

        def swept(ue):  # integral of du/sqrt(1/b^2 - u^2 + 2u^3) from ue to q, u = q (1 - v^2)
            vm = np.sqrt(np.maximum(1 - ue / q, 0)); v = y[None] * vm[:, None]; t = 1 - v * v; Q = q[:, None]
            return (2 * w / np.sqrt(np.maximum(1 + t - 2 * Q * (1 + t + t * t), 1e-300))).sum(1) * vm
        self.b = b; self.theta = np.arcsin(np.minimum(b * np.sqrt(1 - 2 / d) / d, 1)); self.psi = swept(0 * b) + swept(0 * b + 1 / d)  # from the forward direction: pi = straight
        self.off = np.pi - self.psi  # angle of the source from the axis behind the hole, signed

    def images(self, beta, orders=2):
        """Angles theta (signed, same side positive) and flux gains for sources at beta behind the hole."""
        out = []; beta = np.asarray(beta, float); s = self.off  # rises with b
        for k in range(orders):
            for side in (1, -1):
                target = side * beta - 2 * np.pi * k
                th = np.interp(target, s, self.theta, left=np.nan, right=np.nan); dt = np.interp(target, s, np.gradient(self.theta, s))
                out.append((side * th, np.abs(np.sin(th) / np.maximum(np.sin(beta), 1e-12) * dt)))
        return out
