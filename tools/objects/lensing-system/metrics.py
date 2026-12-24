"""Strong-field rays behind one small interface, so cloud/metrics can add families without touching
the path builder. Lengths are in units of the hole's GM/c^2 inside this file.

  Kerr (a = 0 is Schwarzschild): separable polynomial form in Mino time (black-holes.md 3.1).
     state y = (u, u', nx,ny,nz, nx',ny',nz', psi, t)   u = 1/r, psi = rotation about the spin axis
  Medium: any number of non-spinning holes and weak masses as an optical medium n(x). Exact for one
     Schwarzschild hole (isotropic coordinates) and, with law = 1, for any number of extremal
     charged holes (Majumdar-Papapetrou); approximate for two uncharged holes.
  Kerr-Schild Hamiltonian: independent slow check of the first.

A backward ray is the time-reversed photon, which in Kerr is a photon moving along the viewing
direction round a hole of opposite spin. So everything here is called with a -> -a.
"""
import math
import numpy as np
from numba import njit

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})


# ---- Kerr, polynomial Mino form ------------------------------------------------------------------
@njit(**FM)
def kerr_start(x, d, a):
    """x: position (isotropic-like radius direction n, |x| = r Boyer-Lindquist), d: unit direction in
    the frame of the zero-angular-momentum observer. Returns state and constants (lam, eta, E)."""
    r = math.sqrt(x[0] ** 2 + x[1] ** 2 + x[2] ** 2)
    n = x / r
    ct = n[2]
    st2 = max(1 - ct * ct, 1e-28)
    st = math.sqrt(st2)
    ph = np.array([-n[1] / st, n[0] / st, 0.0]) if st > 1e-13 else np.array([0.0, 1.0, 0.0])
    th = np.array([ph[1] * ct, -ph[0] * ct, -st])
    dr = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]
    dth = d[0] * th[0] + d[1] * th[1] + d[2] * th[2]
    dph = d[0] * ph[0] + d[1] * ph[1]
    S = r * r + a * a * ct * ct
    D = r * r - 2 * r + a * a
    A = (r * r + a * a) ** 2 - D * a * a * st2
    om = 2 * a * r / A
    alp = math.sqrt(S * D / A)
    gph = math.sqrt(A / S)                       # sqrt(g_phph)/sin
    E = alp + om * gph * st * dph
    lam = gph * st * dph / E * st / st           # L/E = sqrt(g_phph) n_ph / E
    lam = gph * dph / E * st
    w = th * (math.sqrt(S) * dth / E) + ph * (gph * dph / E)
    q = w[0] ** 2 + w[1] ** 2 + w[2] ** 2 - a * a * ct * ct
    eta = q - lam * lam
    rp = math.sqrt(S * D) * dr / E
    y = np.array([1 / r, -rp / (r * r), n[0], n[1], n[2], w[0], w[1], w[2], 0.0, 0.0])
    return y, lam, eta, E


@njit(**FM)
def kerr_rate(u, a, lam):
    return a * u * (2 - a * lam * u) / (1 - 2 * u + a * a * u * u)


@njit(**FM)
def kerr_h(u, a, lam, eta, N):
    k = eta + (lam - a) ** 2
    return (2.0 / N) / math.sqrt(1 + 0.25 * abs(eta + lam * lam) + 4.5 * k * u)


@njit(**FM)
def kerr_step(y, a, lam, eta, h):
    """One Nystrom fourth-order step: three evaluations, no square root."""
    k = eta + (lam - a) ** 2
    q = eta + lam * lam
    c1 = a * a - lam * lam - eta
    c3 = -2 * a * a * eta
    aa = a * a
    u, v = y[0], y[1]
    n0, n1, n2, m0, m1, m2 = y[2], y[3], y[4], y[5], y[6], y[7]
    f0 = u * (c1 + u * (3 * k + c3 * u))
    g = -(q + 2 * aa * n2 * n2)
    a0, a1, a2 = g * n0, g * n1, g * n2 + aa * n2
    h2 = h * 0.5; h8 = h * h / 8
    ub = u + h2 * v + h8 * f0
    b0, b1, b2 = n0 + h2 * m0 + h8 * a0, n1 + h2 * m1 + h8 * a1, n2 + h2 * m2 + h8 * a2
    f1 = ub * (c1 + ub * (3 * k + c3 * ub))
    g = -(q + 2 * aa * b2 * b2)
    e0, e1, e2 = g * b0, g * b1, g * b2 + aa * b2
    hh = h * h / 2
    uc = u + h * v + hh * f1
    c0_, c1_, c2_ = n0 + h * m0 + hh * e0, n1 + h * m1 + hh * e1, n2 + h * m2 + hh * e2
    f2 = uc * (c1 + uc * (3 * k + c3 * uc))
    g = -(q + 2 * aa * c2_ * c2_)
    d0, d1, d2 = g * c0_, g * c1_, g * c2_ + aa * c2_
    s6 = h * h / 6; h6 = h / 6
    o = np.empty(10)
    o[0] = u + h * v + s6 * (f0 + 2 * f1)
    o[1] = v + h6 * (f0 + 4 * f1 + f2)
    o[2] = n0 + h * m0 + s6 * (a0 + 2 * e0)
    o[3] = n1 + h * m1 + s6 * (a1 + 2 * e1)
    o[4] = n2 + h * m2 + s6 * (a2 + 2 * e2)
    o[5] = m0 + h6 * (a0 + 4 * e0 + d0)
    o[6] = m1 + h6 * (a1 + 4 * e1 + d1)
    o[7] = m2 + h6 * (a2 + 4 * e2 + d2)
    o[8] = y[8] + h6 * (kerr_rate(u, a, lam) + 4 * kerr_rate(ub, a, lam) + kerr_rate(o[0], a, lam))
    o[9] = 0.0
    return o


P = 10


@njit(**FM)
def kerr_taylor(y, a, lam, eta, tol):
    """Order-10 Taylor coefficients by recurrence, and the step they allow. Because the equations are
    cubic polynomials the coefficients cost only Cauchy products, and the same polynomial is the
    dense output, so gas can be sampled anywhere on the ray for nothing extra."""
    k = eta + (lam - a) ** 2
    q = eta + lam * lam
    c1 = a * a - lam * lam - eta
    c3 = -2 * a * a * eta
    aa = a * a
    C = np.zeros((P + 1, 4))
    C[0, 0] = y[0]; C[1, 0] = y[1]
    for j in range(3):
        C[0, j + 1] = y[2 + j]; C[1, j + 1] = y[5 + j]
    U2 = np.zeros(P + 1); Z2 = np.zeros(P + 1)
    for m in range(P - 1):
        s = z = 0.0
        for i in range(m + 1):
            s += C[i, 0] * C[m - i, 0]; z += C[i, 3] * C[m - i, 3]
        U2[m] = s; Z2[m] = z
        u3 = z0 = z1 = z2 = 0.0
        for i in range(m + 1):
            u3 += U2[i] * C[m - i, 0]
            z0 += Z2[i] * C[m - i, 1]; z1 += Z2[i] * C[m - i, 2]; z2 += Z2[i] * C[m - i, 3]
        f = 1.0 / ((m + 1) * (m + 2))
        C[m + 2, 0] = f * (c1 * C[m, 0] + 3 * k * s + c3 * u3)
        C[m + 2, 1] = f * (-q * C[m, 1] - 2 * aa * z0)
        C[m + 2, 2] = f * (-q * C[m, 2] - 2 * aa * z1)
        C[m + 2, 3] = f * ((aa - q) * C[m, 3] - 2 * aa * z2)
    big = lambda i: max(abs(C[i, 0]), abs(C[i, 1]), abs(C[i, 2]), abs(C[i, 3])) + 1e-300
    h = min((tol / big(P)) ** (1.0 / P), (tol / big(P - 1)) ** (1.0 / (P - 1)))
    return C, h


@njit(**FM)
def horner(C, h, out):
    for j in range(4):
        s = 0.0; v = 0.0
        for i in range(P, -1, -1):
            v = v * h + s
            s = s * h + C[i, j]
        out[j if j == 0 else j + 1] = s
        out[1 if j == 0 else j + 4] = v


@njit(**FM)
def gauss_psi(C, h, a, lam):
    """Rotation angle over the step by 5-point Gauss on the exact dense output."""
    X = (0.04691007703066802, 0.23076534494715845, 0.5, 0.7692346550528415, 0.9530899229693319)
    W = (0.11846344252809454, 0.23931433524968324, 0.28444444444444444, 0.23931433524968324, 0.11846344252809454)
    s = 0.0
    for i in range(5):
        u = 0.0
        for j in range(P, -1, -1):
            u = u * h * X[i] + C[j, 0]
        s += W[i] * kerr_rate(u, a, lam)
    return s * h


@njit(**FM)
def kerr_place(y, a, lam, eta, ur):
    """Position (r n) and unit direction in the zero-angular-momentum frame at the present state."""
    u = max(y[0], ur)
    r = 1 / u
    c, s = math.cos(y[8]), math.sin(y[8])
    n = np.array([c * y[2] - s * y[3], s * y[2] + c * y[3], y[4]])
    n /= math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
    w = np.array([c * y[5] - s * y[6], s * y[5] + c * y[6], y[7]])
    ct = n[2]; st2 = max(1 - ct * ct, 1e-28)
    S = r * r + a * a * ct * ct
    D = max(r * r - 2 * r + a * a, 1e-12)
    A = (r * r + a * a) ** 2 - D * a * a * st2
    rs = 1 / math.sqrt(S)
    d = w * rs
    if st2 > 1e-20:
        f = lam / st2 * (math.sqrt(S / A) - rs)
        d[0] -= f * n[1]; d[1] += f * n[0]
    d += n * (-y[1] * r * r / math.sqrt(S * D))
    return n * r, d / math.sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2)


@njit(**FM)
def kerr_ray(x, d, a, N, rout, method, tol, maxn):
    """Trace to r = rout outward, or capture. Returns status(0 out, 1 captured, 2 gave up), x, d,
    evaluations (steps), E at start, lam, eta."""
    y, lam, eta, E = kerr_start(x, d, a)
    uh = 1 / (1 + math.sqrt(1 - a * a))
    uo = 1 / rout
    steps = 0
    st = 2
    while steps < maxn:
        if method == 0:
            h = kerr_h(y[0], a, lam, eta, N)
            o = kerr_step(y, a, lam, eta, h)
        else:
            C, h = kerr_taylor(y, a, lam, eta, tol)
            o = y.copy(); horner(C, h, o)
            while o[0] > uh * 1.02 and y[0] < uh * 0.9:
                h *= 0.6; horner(C, h, o)
        steps += 1
        if o[0] >= uh * (0.998 if method == 0 else 0.98):
            st = 1; break
        if o[0] <= uo and o[1] < 0:
            # Newton onto u = 1/rout using the step's own polynomial
            if method == 0:
                hh = h * min(1.0, (y[0] - uo) / max(y[0] - o[0], 1e-300))
                for _ in range(4):
                    o = kerr_step(y, a, lam, eta, hh)
                    hh -= (o[0] - uo) / o[1]
                o = kerr_step(y, a, lam, eta, hh)
            else:
                hh = h * min(1.0, (y[0] - uo) / max(y[0] - o[0], 1e-300))
                for _ in range(5):
                    horner(C, hh, o)
                    hh -= (o[0] - uo) / o[1]
                horner(C, hh, o)
                o[8] = y[8] + gauss_psi(C, hh, a, lam)
            y = o
            st = 0; break
        if method == 1:
            o[8] = y[8] + gauss_psi(C, h, a, lam)
        y = o
    xx, dd = kerr_place(y, a, lam, eta, uo * 0.5)
    return st, xx, dd, steps, E, lam, eta


# ---- Kerr-Schild Hamiltonian, the independent check --------------------------------------------
@njit(cache=True)
def _ks(x, a, p):
    """H = (1/2)(|p|^2 - E^2) - f (E + l.p)^2 ... with E = 1 photon moving along +p (ingoing form)."""
    R2 = x[0] ** 2 + x[1] ** 2 + x[2] ** 2
    b = R2 - a * a
    r = math.sqrt(0.5 * (b + math.sqrt(b * b + 4 * a * a * x[2] ** 2)))
    f = r ** 3 / (r ** 4 + a * a * x[2] ** 2)          # g = eta + 2 f l l
    q = r * r + a * a
    l0, l1, l2 = (r * x[0] + a * x[1]) / q, (r * x[1] - a * x[0]) / q, x[2] / r
    k = 1.0 + l0 * p[0] + l1 * p[1] + l2 * p[2]        # -l^t p_t with p_t = -1 and l^t = -1
    return 0.5 * (p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - 1) - f * k * k, r, f, l0, l1, l2, k


@njit(cache=True)
def _ksrhs(y, a, o):
    x, p = y[:3], y[3:]
    _, r, f, l0, l1, l2, k = _ks(x, a, p)
    o[0] = p[0] - 2 * f * k * l0; o[1] = p[1] - 2 * f * k * l1; o[2] = p[2] - 2 * f * k * l2
    for i in range(3):
        e = 1e-4 * r
        s = 0.0
        for c, m in ((8.0, 1.0), (-8.0, -1.0), (-1.0, 2.0), (1.0, -2.0)):
            z = x.copy(); z[i] += m * e
            s += c * _ks(z, a, p)[0]
        o[3 + i] = -s / (12 * e)


@njit(cache=True)
def ks_ray(x, p, a, rout, eta):
    """RK4 at step eta*r in affine length. x, p Kerr-Schild Cartesian with p_t = -1."""
    y = np.concatenate((x, p))
    k1 = np.empty(6); k2 = np.empty(6); k3 = np.empty(6); k4 = np.empty(6)
    rh = 1 + math.sqrt(1 - a * a)
    for i in range(400000):
        r = _ks(y[:3], a, y[3:])[1]
        if r < rh * 1.01: return 1, y
        h = eta * r
        _ksrhs(y, a, k1); _ksrhs(y + h / 2 * k1, a, k2); _ksrhs(y + h / 2 * k2, a, k3); _ksrhs(y + h * k3, a, k4)
        y = y + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
        if r > rout and y[0] * k1[0] + y[1] * k1[1] + y[2] * k1[2] > 0: return 0, y
    return 2, y


# ---- Several static holes and weak masses as one optical medium ---------------------------------
@njit(**FM)
def medium_n2(x, H, law, terms, ext):
    """(1/2) n^2 and its gradient. H rows = (x,y,z,m). ext rows = (x,y,z,i0,i1): round weak masses."""
    S = 0.0; g0 = g1 = g2 = 0.0
    for i in range(H.shape[0]):
        a, b, c = x[0] - H[i, 0], x[1] - H[i, 1], x[2] - H[i, 2]
        r2 = a * a + b * b + c * c
        r = math.sqrt(r2)
        m = H[i, 3] * (0.5 if law == 0 else 1.0)
        S += m / r
        k = -m / (r2 * r)
        g0 += k * a; g1 += k * b; g2 += k * c
    if law == 0:
        S1 = max(1 - S, 1e-6)
        n = (1 + S) ** 3 / S1
        dn = n * (3 / (1 + S) + 1 / S1)
    else:
        n = (1 + S) ** 2
        dn = 2 * (1 + S)
    W = 0.0; w0 = w1 = w2 = 0.0
    for i in range(ext.shape[0]):
        a, b, c = x[0] - ext[i, 0], x[1] - ext[i, 1], x[2] - ext[i, 2]
        r2 = a * a + b * b + c * c; r = math.sqrt(r2)
        for j in range(int(ext[i, 3]), int(ext[i, 4])):
            w, s = terms[j, 0], terms[j, 1]
            t = math.atan(r / s)
            W += 4 * w * t / (s * r)
            k = -4 * w * (t / (s * r2) - 1 / (r * (s * s + r2))) / r
            w0 += k * a; w1 += k * b; w2 += k * c
    f = 1 + W
    nn = n * f
    return nn, nn * (dn * f * g0 + n * w0), nn * (dn * f * g1 + n * w1), nn * (dn * f * g2 + n * w2), S


@njit(**FM)
def medium_h(x, H, ext, terms, eta, far):
    h = far
    for i in range(H.shape[0]):
        h = min(h, eta * math.sqrt((x[0] - H[i, 0]) ** 2 + (x[1] - H[i, 1]) ** 2 + (x[2] - H[i, 2]) ** 2))
    for i in range(ext.shape[0]):
        r2 = (x[0] - ext[i, 0]) ** 2 + (x[1] - ext[i, 1]) ** 2 + (x[2] - ext[i, 2]) ** 2
        h = min(h, eta * math.sqrt(r2 + terms[int(ext[i, 3]), 1] ** 2))
    return h


@njit(**FM)
def medium_step(y, h, H, law, terms, ext):
    """RK4 of x' = p, p' = grad(n^2/2); h is a coordinate length."""
    n, a0, a1, a2, S = medium_n2(y[:3], H, law, terms, ext)
    s = h / n
    b = np.empty(3)
    # Nystrom (force depends on position only): three evaluations
    for i, ai in ((0, a0), (1, a1), (2, a2)): b[i] = y[i] + s / 2 * y[3 + i] + s * s / 8 * ai
    _, b0, b1, b2, _ = medium_n2(b, H, law, terms, ext)
    for i, bi in ((0, b0), (1, b1), (2, b2)): b[i] = y[i] + s * y[3 + i] + s * s / 2 * bi
    _, c0, c1, c2, _ = medium_n2(b, H, law, terms, ext)
    o = np.empty(6)
    o[0] = y[0] + s * y[3] + s * s / 6 * (a0 + 2 * b0)
    o[1] = y[1] + s * y[4] + s * s / 6 * (a1 + 2 * b1)
    o[2] = y[2] + s * y[5] + s * s / 6 * (a2 + 2 * b2)
    o[3] = y[3] + s / 6 * (a0 + 4 * b0 + c0)
    o[4] = y[4] + s / 6 * (a1 + 4 * b1 + c1)
    o[5] = y[5] + s / 6 * (a2 + 4 * b2 + c2)
    return o


@njit(**FM)
def medium_ray(x, d, H, law, terms, ext, eta, centre, rout, far, maxn):
    """To |x - centre| = rout going outward (or capture). Isotropic coordinates."""
    n = medium_n2(x, H, law, terms, ext)[0]
    y = np.empty(6)
    for i in range(3): y[i] = x[i]; y[3 + i] = n * d[i]
    for k in range(maxn):
        h = medium_h(y, H, ext, terms, eta, far)
        c0, c1, c2 = y[0] - centre[0], y[1] - centre[1], y[2] - centre[2]
        r2 = c0 * c0 + c1 * c1 + c2 * c2
        p = math.sqrt(y[3] ** 2 + y[4] ** 2 + y[5] ** 2)
        pr = (c0 * y[3] + c1 * y[4] + c2 * y[5]) / p
        left = -pr + math.sqrt(max(pr * pr + rout * rout - r2, 0.0))
        last = h >= left and (pr > 0 or r2 > 0.98 * rout * rout or left < 1e-9 * rout or h >= left)
        if last: h = left
        y = medium_step(y, h, H, law, terms, ext)
        for i in range(H.shape[0]):
            q0, q1, q2 = y[0] - H[i, 0], y[1] - H[i, 1], y[2] - H[i, 2]
            r = math.sqrt(q0 * q0 + q1 * q1 + q2 * q2)
            inward = q0 * y[3] + q1 * y[4] + q2 * y[5] < 0
            if r < (0.52 if law == 0 else 0.02) * H[i, 3] or (law == 0 and r < H[i, 3] and inward):
                return 1, y[:3].copy(), y[3:] / p, k + 1
        if last:
            p = math.sqrt(y[3] ** 2 + y[4] ** 2 + y[5] ** 2)
            return 0, y[:3].copy(), y[3:] / p, k + 1
    return 2, y[:3].copy(), y[3:].copy(), maxn


def lapse(x, H, law=0):
    """Clock rate of a static observer in the medium: frequency ratio is lapse(emitter)/lapse(camera)."""
    S = sum(m * (0.5 if law == 0 else 1) / np.linalg.norm(np.asarray(x) - np.array([a, b, c])) for a, b, c, m in H)
    return (1 - S) / (1 + S) if law == 0 else 1 / (1 + S)
