"""One mass record for every extended lens: a short sum of cored steep ellipsoids.

A term has 3D density rho = w/(pi*Q) (s^2 + m^2)^-2 on ellipsoids m, so ONE list of (w, s)
gives, all in closed form: density, column (the dark matter view), enclosed mass and circular
speed, potential, deflection and its derivative matrix. Projected (Oguri 2021, cored steep
ellipsoid; Keeton 2001 softened power law):

    Sigma = w / (2 (s^2 + x^2 + y^2/q^2)^(3/2)),   mass = pi q w / s

Masses are GM/c^2, in the scene's length unit. Deflections are radians, to be SUBTRACTED from the
direction of a backward ray. Exact for the sum; approximate in how well the sum fits a profile.
"""
import math
import numpy as np
from numba import njit
from scipy.optimize import nnls

# GM_sun/c^2 in useful units
MSUN_KM = 1.476625
KPC_KM = 3.0856775814913673e16
MSUN_KPC = MSUN_KM / KPC_KM
MSUN_MPC = MSUN_KPC / 1e3
AU_KM = 1.495978707e8


@njit(cache=True, fastmath=True)
def cse(x, y, q, s):
    """Gradient and Hessian of phi with (1/2) lap phi = 1/(2 (s^2+x^2+y^2/q^2)^1.5)."""
    e = 1.0 - q * q
    psi = math.sqrt(q * q * (s * s + x * x) + y * y)
    a = psi + s
    P = a * a + e * x * x
    psx, psy = q * q * x / psi, y / psi
    Px = 2 * a * psx + 2 * e * x
    Py = 2 * a * psy
    k = q / (2 * s)
    gx, gy = k * Px / P, k * Py / P
    psxx = q * q / psi - psx * psx / psi
    psyy = 1 / psi - psy * psy / psi
    psxy = -psx * psy / psi
    Pxx = 2 * psx * psx + 2 * a * psxx + 2 * e
    Pyy = 2 * psy * psy + 2 * a * psyy
    Pxy = 2 * psx * psy + 2 * a * psxy
    hxx = k * (Pxx / P - Px * Px / (P * P))
    hyy = k * (Pyy / P - Py * Py / (P * P))
    hxy = k * (Pxy / P - Px * Py / (P * P))
    return gx, gy, hxx, hxy, hyy


@njit(cache=True, fastmath=True)
def cse_bend(x, y, q, terms, i0, i1):
    """Deflection (radians) of terms[i0:i1] = (w, s). About 25 operations a term."""
    gx = gy = 0.0
    e = 1.0 - q * q
    base = q * q * x * x + y * y
    for i in range(i0, i1):
        w, s = terms[i, 0], terms[i, 1]
        psi = math.sqrt(q * q * s * s + base)
        a = psi + s
        k = w * q / (s * (a * a + e * x * x))
        r = a / psi
        gx += k * (r * q * q + e) * x
        gy += k * r * y
    return 4 * math.pi * gx, 4 * math.pi * gy


@njit(cache=True, fastmath=True)
def cse_bend_part(x, y, q, terms, i0, i1, S):
    """As cse_bend, but only the part still ahead of a ray that has S to go to closest approach.
    Per term the share is (1 + G(S)/G(inf))/2 with, for a round term and exact there,
        G(z) = z atan(r/s)/(s r) - atan(z/a)/a,   r^2 = b^2+z^2,  a^2 = b^2+s^2."""
    gx = gy = 0.0
    e = 1.0 - q * q
    base = q * q * x * x + y * y
    b2 = x * x + y * y
    r = math.sqrt(b2 + S * S)
    for i in range(i0, i1):
        w, s = terms[i, 0], terms[i, 1]
        psi = math.sqrt(q * q * s * s + base)
        c = psi + s
        k = w * q / (s * (c * c + e * x * x))
        a = math.sqrt(b2 + s * s)
        gi = 0.5 * math.pi * b2 / (s * a * (a + s))
        f = 0.5 * (1 + min(max((S * math.atan(r / s) / (s * r) - math.atan(S / a) / a) / gi, -1.0), 1.0)) if gi > 1e-7 / s else 0.5 + (S * a / (a * a + S * S) + math.atan(S / a)) / math.pi
        t = c / psi
        gx += f * k * (t * q * q + e) * x
        gy += f * k * t * y
    return 4 * math.pi * gx, 4 * math.pi * gy


@njit(cache=True)
def cse_field(x, y, q, terms):
    """(ax, ay, axx, axy, ayy, Sigma) of a term list."""
    o = np.zeros(6)
    for w, s in terms:
        g = cse(x, y, q, s)
        for j in range(5):
            o[j] += 4 * math.pi * w * g[j]
        o[5] += w / (2 * (s * s + x * x + y * y / (q * q)) ** 1.5)
    return o


def sigma(terms, R):
    R = np.asarray(R, float)[..., None]
    return (terms[:, 0] / (2 * (terms[:, 1] ** 2 + R ** 2) ** 1.5)).sum(-1)


def mass2d(terms, R):
    """Projected mass inside R (round)."""
    R = np.asarray(R, float)[..., None]
    w, s = terms.T
    return (np.pi * w * (1 / s - 1 / np.sqrt(s * s + R * R))).sum(-1)


def density(terms, r):
    r = np.asarray(r, float)[..., None]
    return (terms[:, 0] / np.pi / (terms[:, 1] ** 2 + r ** 2) ** 2).sum(-1)


def mass3d(terms, r):
    """Mass inside r: the rotation curve is sqrt(M/r) c."""
    r = np.asarray(r, float)[..., None]
    w, s = terms.T
    return (2 * w * (np.arctan(r / s) / s - r / (r * r + s * s))).sum(-1)


def potential(terms, r):
    """Phi/c^2 of the round sum."""
    r = np.asarray(r, float)[..., None]
    w, s = terms.T
    return (-2 * w * np.arctan(r / s) / (s * r)).sum(-1)


def column(terms, b, z0, z1):
    """Mass column between z0 and z1 at closest approach b: the dark matter view."""
    A = terms[:, 1] ** 2 + b * b
    F = lambda z: z / (2 * A * (A + z * z)) + np.arctan(z / np.sqrt(A)) / (2 * A ** 1.5)
    return (terms[:, 0] / np.pi * (F(z1) - F(z0))).sum()


# --- fits ---------------------------------------------------------------------------------------
def fit(sig, m2, r0, r1, n):
    """Non-negative sum of n terms matching a round profile's column and projected mass over r0..r1
    (relative least squares), so the 3D density is positive everywhere by construction."""
    R = np.geomspace(r0, r1, 160)
    s = np.geomspace(r0 * 0.7, r1 * 1.6, n)
    one = np.ones(n)
    S = 1 / (2 * (s ** 2 + R[:, None] ** 2) ** 1.5)
    M = np.pi * (1 / s - 1 / np.sqrt(s ** 2 + R[:, None] ** 2))
    a, b = sig(R), m2(R)
    A = np.vstack([S / a[:, None], M / b[:, None]])
    scale = np.abs(A).max(0)
    w, _ = nnls(A / scale, np.ones(2 * R.size))
    t = np.stack([w / scale, s], 1)
    return t[t[:, 0] > 0]


def _F(x):
    x = np.asarray(x, float)
    with np.errstate(all='ignore'):
        a = np.arccosh(1 / np.minimum(x, 1)) / np.sqrt(np.abs(1 - x * x))
        b = np.arccos(1 / np.maximum(x, 1)) / np.sqrt(np.abs(x * x - 1))
    return np.where(np.abs(x - 1) < 1e-6, 1.0, np.where(x < 1, a, b))


def nfw_exact(m200, c, r200):
    rs = r200 / c
    g = np.log(1 + c) - c / (1 + c)
    k = m200 / g
    def sig(R):
        x = np.asarray(R) / rs
        x = np.where(np.abs(x - 1) < 1e-4, 1 + 1e-4, x)
        return k / (2 * np.pi * rs * rs) * (1 - _F(x)) / (x * x - 1)
    def m2(R):
        x = np.asarray(R) / rs
        return k * (np.log(x / 2) + _F(x))
    return sig, m2, rs


def nfw(m200, c, r200, n=12, span=(2e-3, 60)):
    sig, m2, rs = nfw_exact(m200, c, r200)
    return fit(sig, m2, span[0] * rs, span[1] * rs, n)


def hernquist_exact(m, a):
    def sig(R):
        x = np.asarray(R) / a
        x = np.where(np.abs(x - 1) < 1e-3, 1 + 1e-3, x)
        return m / (2 * np.pi * a * a) * ((2 + x * x) * _F(x) - 3) / (1 - x * x) ** 2
    def m2(R):
        x = np.asarray(R) / a
        x = np.where(np.abs(x - 1) < 1e-4, 1 + 1e-4, x)
        return m * x * x * (1 - _F(x)) / (x * x - 1)
    return sig, m2


def hernquist(m, a, n=10, span=(5e-3, 40)):
    return fit(*hernquist_exact(m, a), span[0] * a, span[1] * a, n)


def dpie(m, a, s, n=9):
    """Truncated isothermal member galaxy: total mass m, core a, cut s."""
    c = m / (2 * np.pi * (s - a))
    sig = lambda R: c * (1 / np.sqrt(a * a + R * R) - 1 / np.sqrt(s * s + R * R))
    m2 = lambda R: 2 * np.pi * c * (np.sqrt(a * a + R * R) - a - np.sqrt(s * s + R * R) + s)
    return fit(sig, m2, max(a, s * 1e-3) * 0.5, 20 * s, n)


def disc(m, rd, n=8):
    """Thin exponential disc. Seen at inclination i it is this sum with q = cos i (floored by its
    thickness) and w multiplied by 1/q, which keeps its mass."""
    s0 = m / (2 * np.pi * rd * rd)
    sig = lambda R: s0 * np.exp(-R / rd)
    m2 = lambda R: m * (1 - np.exp(-R / rd) * (1 + R / rd))
    R = np.geomspace(0.03 * rd, 8 * rd, 120)
    s = np.geomspace(0.4 * rd, 6 * rd, n)
    S = 1 / (2 * (s ** 2 + R[:, None] ** 2) ** 1.5)
    M = np.pi * (1 / s - 1 / np.sqrt(s ** 2 + R[:, None] ** 2))
    # A disc edge is sharper than any positive sum, so signed weights are allowed here.
    A = np.vstack([S / s0 * 1.0, M / m2(R)[:, None]])
    b = np.concatenate([sig(R) / s0, np.ones(R.size)])
    sc = np.abs(A).max(0)
    w = np.linalg.lstsq(A / sc, b, rcond=1e-6)[0] / sc
    return np.stack([w, s], 1)


def project(terms, axes, R, view):
    """Project ellipsoids rho(m), m^2 = x^2/a^2+y^2/b^2+z^2/c^2 (axes a,b,c; R rows = body axes in the
    world) along the unit vector view. Returns (terms2d, q, e1, e2): e1 is the long axis on the sky."""
    view = np.asarray(view, float) / np.linalg.norm(view)
    up = np.array([0, 0, 1.0]) if abs(view[2]) < 0.9 else np.array([1.0, 0, 0])
    e1 = np.cross(up, view); e1 /= np.linalg.norm(e1)
    e2 = np.cross(view, e1)
    B = (R.T / np.asarray(axes) ** 2) @ R           # quadratic form in the world
    E = np.stack([e1, e2, view], 1)
    Q = E.T @ B @ E
    S = Q[:2, :2] - np.outer(Q[:2, 2], Q[2, :2]) / Q[2, 2]   # Schur complement
    lam, V = np.linalg.eigh(S)                       # smallest eigenvalue = longest axis
    A1, A2 = 1 / math.sqrt(lam[0]), 1 / math.sqrt(lam[1])
    f1 = V[0, 0] * e1 + V[1, 0] * e2
    f2 = np.cross(view, f1)
    # column = rho-units * 1/sqrt(Q33) * f(sky ellipse); keep mass = pi q w/s with lengths scaled by A1
    vol = np.prod(axes)
    w = terms[:, 0] / vol / math.sqrt(Q[2, 2]) * A1 ** 3
    s = terms[:, 1] * A1
    return np.stack([w, s], 1), min(A2 / A1, 0.99999), f1, f2


def nfw_r200_kpc(m200_msun, h=0.7):
    H = 100 * h / 1e3
    return (4.30091e-6 * m200_msun / (100 * H * H)) ** (1 / 3)
