"""The one bent path. Every pass asks this for its ray; nothing else in the renderer bends light.

A path is a list of vertices (position, direction), straight between them, plus curved strong pieces
stored as dense knots. Rules, in order along the ray:

  hole, closest approach > b_s : one bend. The closed first-order curve of a ray that
        starts anywhere (even past the hole) has asymptote exactly: turn by
        (2m/b)(1 + S/r0) + second order, placed exactly r0 ahead of the present point,
        with S = distance to closest approach, r0 = present distance. S < 0 is allowed.
  hole, closer than b_s (or camera inside Rs) : first-order curve to the sphere, metric integrator inside, and after leaving
        the rule above again with S < 0. The bend is therefore split along the ray, never added twice.
  holes whose strong spheres touch : one common sphere, optical-medium integrator inside.
  extended mass : one bend at closest approach, of the part that lies ahead of the camera.

Space is flat comoving space (exact for a flat universe), so a lens at redshift z enters with its size
multiplied by (1+z) and the same angles.
"""
import math
import numpy as np
from numba import njit
from masses import cse_bend, cse_bend_part
import metrics as K

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})

# lens rows: 0-2 position, 3 m, 4 strong radius (length), 5-7 spin vector (a/m, along axis),
#            8 kind (0 hole, 1 extended), 9 q, 10 first term, 11 end term, 12-14 long axis on sky,
#            (16 for an extended lens: cluster plane id, members with one id are summed at one point)
#            15 group (holes with the same group >= 0 share one medium sphere), 16 group radius,
#            17-19 group centre, 20 for a hole,
#            the closest approach below which a ray from outside is integrated (default Rs/4)
NL = 21


def hole(pos, m, spin=(0, 0, 0), rs=600.0):
    r = np.zeros(NL); r[:3] = pos; r[3] = m; r[4] = rs * m; r[5:8] = spin; r[15] = -1; r[20] = r[4] / 4
    return r


def group(holes, factor=600.0):
    """Holes too close for separate treatment."""
    P = np.array([h[:3] for h in holes]); m = np.array([h[3] for h in holes])
    c = (P * m[:, None]).sum(0) / m.sum()
    R = max(factor * m.sum(), 20 * np.linalg.norm(P - c, axis=1).max())
    for h in holes:
        h[15] = 0; h[16] = R; h[17:20] = c
    return holes


class Lenses:
    """Frame-level list. extended(...) projects 3D ellipsoids for the frame's viewing direction."""
    def __init__(self):
        self.rows, self.terms, self.n = [], [np.zeros((0, 2))], 0
    def add(self, row):
        self.rows.append(np.asarray(row, float)); return self
    def extended(self, pos, terms, q=1.0, axis=(1, 0, 0), plane=0):
        r = np.zeros(NL); r[:3] = pos; r[8] = 1; r[9] = min(q, 0.99999)
        r[10], r[11] = self.n, self.n + len(terms); r[12:15] = axis; r[15] = -1; r[16] = plane
        r[3] = (np.pi * q * terms[:, 0] / terms[:, 1]).sum()
        self.terms.append(np.asarray(terms, float)); self.n += len(terms); self.rows.append(r)
        return self
    def arrays(self):
        L = np.array(self.rows) if self.rows else np.zeros((0, NL))
        return L, np.concatenate(self.terms)


@njit(**FM)
def nrm(v):
    return v / math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)


@njit(**FM)
def rot_to(sp):
    """Matrix whose rows are a frame with z along the spin; returns (matrix, a)."""
    a = math.sqrt(sp[0] ** 2 + sp[1] ** 2 + sp[2] ** 2)
    M = np.eye(3)
    if a < 1e-12: return M, 0.0
    z = sp / a
    t = np.array([1.0, 0, 0]) if abs(z[0]) < 0.9 else np.array([0, 1.0, 0])
    x = nrm(np.cross(t, z)); y = np.cross(z, x)
    M[0] = x; M[1] = y; M[2] = z
    return M, a


@njit(**FM)
def bend_rule(m, spin, c, x, d):
    """Total remaining turn of a hole passed weakly: (perpendicular direction change, place ahead)."""
    r = c - x
    S = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]
    p = r - S * d                                  # from ray to hole at closest approach
    b2 = max(p[0] ** 2 + p[1] ** 2 + p[2] ** 2, 1e-300)
    b = math.sqrt(b2)
    r0 = math.sqrt(b2 + S * S)
    f = 1 + S / r0 if S > 0 else b2 / (r0 * (r0 - S))
    # second order: 15 pi/4 (m/b)^2 and the spin's 4 a (m/b)^2, shared in the same proportion
    al = 2 * m / b * f + 0.5 * f * (3.75 * math.pi) * (m / b) ** 2
    k = p * (al / b)
    if spin[0] != 0 or spin[1] != 0 or spin[2] != 0:
        # frame dragging: gradient of 4 m^2 a . (d x p)/b^2 for a backward ray
        w = np.cross(spin, d)
        wp = (w[0] * p[0] + w[1] * p[1] + w[2] * p[2]) / b2
        g = 2 * f * m * m / b2
        for i in range(3): k[i] -= g * (w[i] - 2 * wp * p[i])
    return k, r0, S, b                             # the asymptotes meet exactly r0 ahead


@njit(**FM)
def curve_to(m, c, x, d, s1):
    """First-order curve from x to path distance s1: exact finite position and slope."""
    r = c - x
    S = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]
    p = r - S * d
    b2 = p[0] ** 2 + p[1] ** 2 + p[2] ** 2
    r0 = math.sqrt(b2 + S * S)
    t = s1 - S
    r1 = math.sqrt(b2 + t * t)
    # both written without cancellation for a small b
    sl = 2 * m * (t / r1 + S / r0) / max(b2, 1e-300)
    if t < 0 and S > 0:
        sl = 2 * m * (S * S - t * t) / (r0 * r1 * (S * r1 - t * r0))
    y = 2 * m / max(b2, 1e-300) * (r1 - r0 + s1 * S / r0)
    if t < 0 and S > 0:
        y = 2 * m * s1 * s1 / (r0 * r0 * r1 + r0 * (r0 * r0 - s1 * S))
    return x + d * s1 + p * y, nrm(d + p * sl)


@njit(**FM)
def member_bend(px, py, l, T, S):
    """Whole bend when the camera is far outside the mass (20 core sizes and offsets), else the part ahead."""
    i0, i1 = int(l[10]), int(l[11])
    if S * S > 400 * (px * px + py * py + T[i1 - 1, 1] ** 2) and S > 0:
        return cse_bend(px, py, l[9], T, i0, i1)
    return cse_bend_part(px, py, l[9], T, i0, i1, S)


@njit(**FM)
def trace(x, d, L, T, V, KN, opt):
    """Fill V[i] = (x, d, kind) for vertices; kind 0 straight leg from here, 1 strong piece whose
    knots start at KN index V[i,7] and end at V[i,8], owner lens V[i,9]. Returns (vertices, status,
    strong steps, energy factor). opt: 0 method, 1 N, 2 tolerance, 3 force strong everywhere (truth),
    4 medium eta, 5 second-order weak terms off (1) or on (0)."""
    n = 0; nk = 0; steps = 0; status = 0
    done = np.zeros(L.shape[0], np.int64)
    x = x.copy(); d = d.copy()
    E = 1.0
    for guard in range(4 * L.shape[0] + 4):
        best = 1e300; bi = -1; typ = 0
        for i in range(L.shape[0]):
            if done[i] == 1: continue
            c = L[i, :3]
            if L[i, 8] == 0:
                R = L[i, 4]; cc = c
                if L[i, 15] >= 0 and done[i] == 0:
                    R = L[i, 16]; cc = L[i, 17:20]
                r = cc - x
                S = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]
                r2 = r[0] ** 2 + r[1] ** 2 + r[2] ** 2
                b2 = max(r2 - S * S, 0.0)
                if done[i] == 0 and r2 <= R * R * 1.0000001:
                    if best > 0 or typ == 0: best = 0.0; bi = i; typ = 2
                    continue
                bs = R if L[i, 15] >= 0 else min(L[i, 20], R)
                if done[i] == 0 and S > 0 and b2 < bs * bs:
                    s = S - math.sqrt(R * R - b2)
                    if s < best: best = s; bi = i; typ = 2
                    continue
                k, s, S, b = bend_rule(L[i, 3], L[i, 5:8], c, x, d)
                if s < best: best = s; bi = i; typ = 1
            else:
                S = (c[0] - x[0]) * d[0] + (c[1] - x[1]) * d[1] + (c[2] - x[2]) * d[2]
                s = max(S, 0.0)
                if s < best: best = s; bi = i; typ = 3
        if bi < 0: break
        V[n, :3] = x; V[n, 3:6] = d; V[n, 6] = 0; n += 1
        x, d = pull(x, d, best, L, done, bi)
        if typ == 1:
            k, s, S, b = bend_rule(L[bi, 3], L[bi, 5:8], L[bi, :3], x, d)
            x = x + d * s; d = nrm(d + k); done[bi] = 1
        elif typ == 3:
            c = L[bi, :3]
            S = (c[0] - x[0]) * d[0] + (c[1] - x[1]) * d[1] + (c[2] - x[2]) * d[2]
            y = x + d * S
            e1 = L[bi, 12:15]; e1 = e1 - d * (e1[0] * d[0] + e1[1] * d[1] + e1[2] * d[2]); e1 = nrm(e1)
            e2 = np.cross(d, e1)
            u = y - c
            px = u[0] * e1[0] + u[1] * e1[1] + u[2] * e1[2]
            py = u[0] * e2[0] + u[1] * e2[1] + u[2] * e2[2]
            ax, ay = member_bend(px, py, L[bi], T, S)
            dd = -e1 * ax - e2 * ay; done[bi] = 1
            if L[bi, 16] > 0:                       # members of one cluster: same plane, same point
                for i in range(L.shape[0]):
                    if done[i] or L[i, 8] != 1 or L[i, 16] != L[bi, 16]: continue
                    e1 = L[i, 12:15]; e2 = np.cross(d, e1)
                    u = y - L[i, :3]
                    px = u[0] * e1[0] + u[1] * e1[1] + u[2] * e1[2]
                    py = u[0] * e2[0] + u[1] * e2[1] + u[2] * e2[2]
                    ax, ay = member_bend(px, py, L[i], T, S)
                    dd = dd - e1 * ax - e2 * ay; done[i] = 1
            if S > 0: x = y
            d = nrm(d + dd)
        else:
            m = L[bi, 3]
            if L[bi, 15] >= 0:                      # several holes in one sphere
                g = L[bi, 15]; cnt = 0; mt = 0.0
                for i in range(L.shape[0]):
                    if L[i, 15] == g: cnt += 1; mt += L[i, 3]
                H = np.empty((cnt, 4)); j = 0
                for i in range(L.shape[0]):
                    if L[i, 15] == g: H[j, :3] = L[i, :3]; H[j, 3] = L[i, 3]; j += 1; done[i] = 1
                if best > 0: x, d = curve_to(mt, L[bi, 17:20], x, d, best)
                V[n, :3] = x; V[n, 3:6] = d; V[n, 6] = 2; V[n, 7] = nk; V[n, 9] = bi; n += 1
                st, x, d, ns, nk = medium_knots(x, d, H, L[bi, 17:20], L[bi, 16], opt[4], KN, nk)
                V[n - 1, 8] = nk; steps += ns
                if st != 0: status = 1; break
                # what remains outside the sphere, as one mass at the centre
                k, s, S, b = bend_rule(mt, np.zeros(3), L[bi, 17:20], x, d)
                V[n, :3] = x; V[n, 3:6] = d; V[n, 6] = 0; n += 1
                x = x + d * s; d = nrm(d + k)
            else:
                c = L[bi, :3]; R = L[bi, 4]
                if best > 0: x, d = curve_to(m, c, x, d, best)
                V[n, :3] = x; V[n, 3:6] = d; V[n, 6] = 1; V[n, 7] = nk; V[n, 9] = bi; n += 1
                st, x, d, ns, nk, E = kerr_knots(x, d, L[bi], opt, KN, nk)
                V[n - 1, 8] = nk; steps += ns; done[bi] = 2
                if st != 0: status = 1; break
    if status == 0:
        V[n, :3] = x; V[n, 3:6] = d; V[n, 6] = 0; n += 1
    return n, status, steps, E, nk


@njit(**FM)
def pull(x, d, s, L, done, bi):
    """Holes still to come already pull on this leg of length s. Moving the start by their first-order
    curves (minus the straight run) keeps every later rule exact to first order in all masses."""
    ex = np.zeros(3); ed = np.zeros(3); any_ = False
    for k in range(L.shape[0]):
        if L[k, 8] != 0 or done[k] == 1 or k == bi: continue
        if L[k, 15] >= 0 and L[k, 15] == L[bi, 15]: continue
        y, e = curve_to(L[k, 3], L[k, :3], x, d, s)
        f = e[0] * d[0] + e[1] * d[1] + e[2] * d[2]
        for i in range(3): ex[i] += y[i] - x[i] - d[i] * s; ed[i] += e[i] / f - d[i]
        any_ = True
    if not any_: return x, d
    # same end point and slope after the straight run that follows
    return x + ex - ed * s, nrm(d + ed)


@njit(**FM)
def bl_from_iso(rho, a):
    return rho * (1 + 1 / rho + (1 - a * a) / (4 * rho * rho))


@njit(**FM)
def iso_from_bl(r, a):
    """Inverse of the line above; the outer root."""
    b = r - 1
    return 0.5 * (b + math.sqrt(max(b * b - (1 - a * a), 0.0)))


@njit(**FM)
def kerr_knots(x, d, l, opt, KN, nk):
    """Strong piece round one hole. Knots hold (tau, u,u',n,n',psi, psi', lam, eta) in the hole's spin frame."""
    m = l[3]; M, a = rot_to(l[5:8])
    a = -a                                         # backward ray: opposite spin
    X = M @ ((x - l[:3]) / m); D = M @ d
    rho = math.sqrt(X[0] ** 2 + X[1] ** 2 + X[2] ** 2)
    r = bl_from_iso(rho, a)
    y, lam, eta, E = K.kerr_start(X * (r / rho), D, a)
    ro = bl_from_iso(l[4] / m, a)
    uo = 1 / ro
    uh = 1 / (1 + math.sqrt(1 - a * a))
    st = 2; tau = 0.0; ns = 0
    if nk < KN.shape[0]: _knot(KN, nk, tau, y, a, lam, eta); nk += 1
    while ns < 600:
        ns += 1
        if opt[0] == 0:
            h = K.kerr_h(y[0], a, lam, eta, opt[1])
            o = K.kerr_step(y, a, lam, eta, h)
        else:
            C, h = K.kerr_taylor(y, a, lam, eta, opt[2])
            o = y.copy(); K.horner(C, h, o)
            while o[0] > uh * 1.02 and y[0] < uh * 0.9:
                h *= 0.6; K.horner(C, h, o)
        cap = o[0] >= uh * 0.985
        out = (not cap) and o[0] <= uo and o[1] < 0
        if out:
            hh = h * min(1.0, (y[0] - uo) / max(y[0] - o[0], 1e-300))
            for _ in range(5):
                if opt[0] == 0: o = K.kerr_step(y, a, lam, eta, hh)
                else: K.horner(C, hh, o)
                hh -= (o[0] - uo) / o[1]
            h = hh
            if opt[0] == 0: o = K.kerr_step(y, a, lam, eta, hh)
            else: K.horner(C, hh, o)
        if opt[0] == 1:
            o[8] = y[8] + K.gauss_psi(C, h, a, lam)
            # dense sub-knots so that anything inside the sphere can be sampled between them
            if opt[6] > 0 and not cap:
                z = o.copy(); nsub = int(math.ceil(h / opt[6]))
                for j in range(1, nsub):
                    K.horner(C, h * j / nsub, z)
                    z[8] = y[8] + K.gauss_psi(C, h * j / nsub, a, lam)
                    if nk < KN.shape[0]: _knot(KN, nk, tau + h * j / nsub, z, a, lam, eta); nk += 1
        y = o; tau += h
        if cap: st = 1
        if nk < KN.shape[0]: _knot(KN, nk, tau, y, a, lam, eta); nk += 1
        if cap: break
        if out: st = 0; break
    xx, dd = K.kerr_place(y, a, lam, eta, uo * 0.5)
    rr = 1 / max(y[0], 1e-300)
    xx = xx * (iso_from_bl(rr, a) / rr)
    return st, l[:3] + (M.T @ xx) * m, nrm(M.T @ dd), ns, nk, E


@njit(**FM)
def _knot(KN, i, tau, y, a, lam, eta):
    KN[i, 0] = tau
    for j in range(9): KN[i, 1 + j] = y[j]
    KN[i, 10] = K.kerr_rate(min(y[0], 0.999 / (1 + math.sqrt(1 - a * a))), a, lam)
    KN[i, 11] = lam; KN[i, 12] = eta


@njit(**FM)
def medium_knots(x, d, H, c, R, eta, KN, nk):
    n = K.medium_n2(x, H, 0, np.zeros((1, 2)), np.zeros((0, 5)))[0]
    y = np.empty(6)
    for i in range(3): y[i] = x[i]; y[3 + i] = n * d[i]
    e = np.zeros((0, 5)); t = np.zeros((1, 2))
    for k in range(4000):
        if nk < KN.shape[0]:
            KN[nk, 0] = k; KN[nk, 1:7] = y; nk += 1
        c0, c1, c2 = y[0] - c[0], y[1] - c[1], y[2] - c[2]
        r2 = c0 * c0 + c1 * c1 + c2 * c2
        p = math.sqrt(y[3] ** 2 + y[4] ** 2 + y[5] ** 2)
        pr = (c0 * y[3] + c1 * y[4] + c2 * y[5]) / p
        left = -pr + math.sqrt(max(pr * pr + R * R - r2, 0.0))
        h = K.medium_h(y, H, e, t, eta, 1e300)
        last = h >= left
        if last: h = left
        y = K.medium_step(y, h, H, 0, t, e)
        p = math.sqrt(y[3] ** 2 + y[4] ** 2 + y[5] ** 2)
        for i in range(H.shape[0]):
            q0, q1, q2 = y[0] - H[i, 0], y[1] - H[i, 1], y[2] - H[i, 2]
            r2 = q0 * q0 + q1 * q1 + q2 * q2
            # well inside the photon sphere (1.87 m) and still going in: it never comes back
            if r2 < (0.52 * H[i, 3]) ** 2 or (r2 < H[i, 3] ** 2 and q0 * y[3] + q1 * y[4] + q2 * y[5] < 0):
                return 1, y[:3].copy(), y[3:] / p, k + 1, nk
        if last: return 0, y[:3].copy(), y[3:] / p, k + 1, nk
    return 1, y[:3].copy(), y[3:] / p, 4000, nk


# opt defaults: Taylor, N, tol, -, medium eta, -, dense knot spacing in Mino time (0 = steps only)
FAST = np.array([1, 10, 1e-7, 0, 0.12, 0, 0.0])
RKN = np.array([0, 10, 1e-7, 0, 0.12, 0, 0.0])
TRUE = np.array([1, 40, 1e-13, 0, 0.02, 0, 0.0])
DENSE = np.array([1, 10, 1e-8, 0, 0.08, 0, 0.06])


@njit(cache=True)
def final(x, d, L, T, opt):
    """Last leg only: (status, x, d, steps, E). What points and the far sky need."""
    V = np.empty((4 * L.shape[0] + 8, 10)); KN = np.empty((1, 13))
    n, st, ns, E, _ = trace(x, d, L, T, V, KN, opt)
    return st, V[n - 1, :3].copy(), V[n - 1, 3:6].copy(), ns, E


def light_time(x, X, m, c):
    """Extra light travel time (as a length) past a weak mass between two points: the geometric detour is
    in the path's own length; this is the clock part, 2m ln[(r0+S)(r1+S1)/b^2]."""
    x, X, c = (np.asarray(v, float) for v in (x, X, c))
    d = (X - x) / np.linalg.norm(X - x)
    S, S1 = (c - x) @ d, (X - c) @ d
    r0, r1 = np.linalg.norm(c - x), np.linalg.norm(X - c)
    b2 = r0 * r0 - S * S
    f = lambda r, s: r + s if s > 0 else b2 / (r - s)
    return 2 * m * math.log(f(r0, S) * f(r1, S1) / b2)


def image_motion(J, dbeta):
    """Motion vector of a lensed image: the source's own shift through the inverse map. Returns the
    vector and det J; history is rejected where |det J| is small."""
    det = J[0, 0] * J[1, 1] - J[0, 1] * J[1, 0]
    return np.linalg.solve(J, dbeta), det
