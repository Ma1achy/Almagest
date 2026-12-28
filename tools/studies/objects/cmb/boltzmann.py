"""Linear perturbations of photons, baryons, dark matter and neutrinos, and the
angular spectra they make on the sky.

Conformal Newtonian gauge, scalar adiabatic modes, unit primordial curvature.
Equations as in Ma & Bertschinger 1995 with the variables of Callin 2006;
sources and projection as in Seljak & Zaldarriaga 1996.
APPROXIMATE: hierarchies cut at LMAX, massless neutrinos, second-order tight
coupling, flat space. Truth level: a few per cent of C_l (see test_cmb.py).
"""
from __future__ import annotations
import os
import hashlib
import numpy as np
from numba import njit, prange
from scipy.special import spherical_jn
import background as bg

LG, LP, LN = 12, 10, 12                 # top multipoles: photons, polarisation, neutrinos
NV = 5 + (LG + 1) + (LP + 1) + (LN + 1)
IG, IP, IN = 5, 5 + LG + 1, 5 + LG + 1 + LP + 1
H02 = bg.H0**2
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", hashlib.sha256(bg.ETA.tobytes()).hexdigest()[:16])

# fine even table in x for the stepper
_XT = np.linspace(np.log(1e-9), 0, 40001)
_DX = _XT[1] - _XT[0]
_TAB = np.stack([bg.hub(_XT), bg.dhub(_XT), np.interp(_XT, bg.X, bg.ETA),
                 -np.exp(np.interp(_XT, bg.X, np.log(-bg.DTAU)))], 1)
_dd = np.gradient(np.log(-_TAB[:, 3]), _DX)
_TAB = np.column_stack([_TAB, _dd])


@njit(inline="always")
def _look(x, T, x0, dx):
    u = (x - x0) / dx
    i = min(max(int(u), 0), T.shape[0] - 2)
    f = u - i
    return T[i] * (1 - f) + T[i + 1] * f


@njit(fastmath=True)
def _rhs(x, y, d, k, tight, T, x0, dx, P):
    h, dh, eta, dt, dl = _look(x, T, x0, dx)
    H02, OG, OB, OC, ON = P
    a = np.exp(x)
    kh = k / h
    G, N = y[IG:], y[IN:]
    R = 4 * OG / (3 * OB * a)
    th2 = -8 * kh / (15 * dt) * G[1] if tight else G[2]
    if kh > 2:       # the evolution equation is stiff here; use the energy-momentum constraint
        y[0] = 1.5 * H02 / (k * k) * (
            OC / a * (y[1] - 3 / kh * y[2]) + OB / a * (y[3] - 3 / kh * y[4])
            + 4 / a**2 * (OG * (G[0] + 3 / kh * G[1]) + ON * (N[0] + 3 / kh * N[1])))
    phi = y[0]
    psi = -phi - 12 * H02 / (k * k * a * a) * (OG * th2 + ON * N[2])
    dphi = psi - kh * kh / 3 * phi + H02 / (2 * h * h) * (
        OC / a * y[1] + OB / a * y[3] + 4 * OG / a**2 * G[0] + 4 * ON / a**2 * N[0])
    d[0] = dphi
    d[1] = kh * y[2] - 3 * dphi
    d[2] = -y[2] - kh * psi
    d[3] = kh * y[4] - 3 * dphi
    dG, dN = d[IG:], d[IN:]
    dG[0] = -kh * G[1] - dphi
    if tight:
        slip = 3 * G[1] + y[4]
        q = (-((1 - 2 * R) * dt + (1 + R) * dl * dt) * slip - kh * psi
             + (1 - dh) * kh * (-G[0] + 2 * th2) - kh * dG[0]) / ((1 + R) * dt + dh - 1)
        dv = (-y[4] - kh * psi + R * (q + kh * (-G[0] + 2 * th2) - kh * psi)) / (1 + R)
        d[4] = dv
        dG[1] = (q - dv) / 3
        for l in range(IG + 2, IN):
            d[l] = 0
    else:
        E = y[IP:]
        dE = d[IP:]
        pi = G[2] + E[0] + E[2]
        d[4] = -y[4] - kh * psi + dt * R * (3 * G[1] + y[4])
        dG[1] = kh / 3 * (G[0] - 2 * G[2] + psi) + dt * (G[1] + y[4] / 3)
        for l in range(2, LG):
            dG[l] = kh / (2 * l + 1) * (l * G[l - 1] - (l + 1) * G[l + 1]) + dt * (G[l] - (pi / 10 if l == 2 else 0.0))
        dG[LG] = kh * G[LG - 1] - (LG + 1) / (h * eta) * G[LG] + dt * G[LG]
        dE[0] = -kh * E[1] + dt * (E[0] - pi / 2)
        for l in range(1, LP):
            dE[l] = kh / (2 * l + 1) * (l * E[l - 1] - (l + 1) * E[l + 1]) + dt * (E[l] - (pi / 10 if l == 2 else 0.0))
        dE[LP] = kh * E[LP - 1] - (LP + 1) / (h * eta) * E[LP] + dt * E[LP]
    dN[0] = -kh * N[1] - dphi
    dN[1] = kh / 3 * (N[0] - 2 * N[2] + psi)
    for l in range(2, LN):
        dN[l] = kh / (2 * l + 1) * (l * N[l - 1] - (l + 1) * N[l + 1])
    dN[LN] = kh * N[LN - 1] - (LN + 1) / (h * eta) * N[LN]
    return psi


@njit(fastmath=True)
def _untight(y, k, x, T, x0, dx):
    h, dh, eta, dt, dl = _look(x, T, x0, dx)
    kh = k / h
    G, E = y[IG:], y[IP:]
    G[2] = -8 * kh / (15 * dt) * G[1]
    for l in range(3, LG + 1):
        G[l] = -l / (2 * l + 1) * kh / dt * G[l - 1]
    E[0] = 1.25 * G[2]
    E[1] = -kh / (4 * dt) * G[2]
    E[2] = 0.25 * G[2]
    for l in range(3, LP + 1):
        E[l] = -l / (2 * l + 1) * kh / dt * E[l - 1]


NOUT = 10       # phi psi theta0 theta1 theta2 pi vb delta_b delta_c vc


@njit(fastmath=True)
def _solve(k, xo, T, x0, dx, P):
    H02, OG, OB, OC, ON = P
    out = np.zeros((len(xo), NOUT))
    # start well outside the horizon and deep in tight coupling
    i = 0
    while i < T.shape[0] - 1 and not (k / T[i + 1, 0] > 0.003 or x0 + (i + 1) * dx > -13.0):
        i += 1
    x = x0 + i * dx
    h, _, _, dt, _ = _look(x, T, x0, dx)
    a = np.exp(x)
    fn = ON / (ON + OG)
    psi = -1 / (1.5 + 0.4 * fn)
    phi = -(1 + 0.4 * fn) * psi
    kh = k / h
    y = np.zeros(NV)
    y[0] = phi
    y[1] = y[3] = -1.5 * psi
    y[2] = y[4] = -kh / 2 * psi
    y[IG] = y[IN] = -0.5 * psi
    y[IG + 1] = y[IN + 1] = kh / 6 * psi
    y[IN + 2] = -k * k * a * a * (psi + phi) / (12 * H02 * ON)
    tight = True
    k1, k2, k3, k4, w = np.zeros(NV), np.zeros(NV), np.zeros(NV), np.zeros(NV), np.zeros(NV)
    for j in range(len(xo)):
        while x < xo[j] - 1e-12:
            h, _, eta, dt, _ = _look(x, T, x0, dx)
            kh = k / h
            if tight and (x > -7.55 or kh / -dt > 0.008 or -dt < 80):
                tight = False
                _untight(y, k, x, T, x0, dx)
            s = min(0.02, 0.35 / kh)
            if not tight:
                R = 4 * OG / (3 * OB * np.exp(x))
                s = min(s, 1.4 / (-dt * (1 + R) + 1.5 * kh))
            s = min(s, xo[j] - x)
            _rhs(x, y, k1, k, tight, T, x0, dx, P)
            for n in range(NV): w[n] = y[n] + s / 2 * k1[n]
            _rhs(x + s / 2, w, k2, k, tight, T, x0, dx, P)
            for n in range(NV): w[n] = y[n] + s / 2 * k2[n]
            _rhs(x + s / 2, w, k3, k, tight, T, x0, dx, P)
            for n in range(NV): w[n] = y[n] + s * k3[n]
            _rhs(x + s, w, k4, k, tight, T, x0, dx, P)
            for n in range(NV): y[n] += s / 6 * (k1[n] + 2 * k2[n] + 2 * k3[n] + k4[n])
            x += s
        psi = _rhs(x, y, k1, k, tight, T, x0, dx, P)
        G = y[IG:]
        if tight:
            h, _, _, dt, _ = _look(x, T, x0, dx)
            th2 = -8 * k / h / (15 * dt) * G[1]
            pi = 2.5 * th2
        else:
            th2 = G[2]
            pi = G[2] + y[IP] + y[IP + 2]
        out[j, 0], out[j, 1], out[j, 2], out[j, 3], out[j, 4] = y[0], psi, G[0], G[1], th2
        out[j, 5], out[j, 6], out[j, 7], out[j, 8], out[j, 9] = pi, y[4], y[3], y[1], y[2]
    return out


@njit(parallel=True)
def _solve_all(ks, xo, T, x0, dx, P):
    out = np.zeros((len(ks), len(xo), NOUT))
    for n in prange(len(ks)):
        i = len(ks) - 1 - n
        out[i] = _solve(ks[i], xo, T, x0, dx, P)
    return out


# output times: dense through recombination, then even in conformal time
_z = lambda z: -np.log1p(z)
XO = np.unique(np.concatenate([
    np.linspace(_z(2600), _z(1600), 40), np.linspace(_z(1600), _z(650), 330), np.linspace(_z(650), _z(150), 130),
    np.linspace(_z(150), _z(15), 90), np.linspace(_z(15), _z(4), 90), np.linspace(_z(4), 0, 60)]))
KS = np.concatenate([np.geomspace(5e-6, 2e-3, 50)[:-1], np.arange(2e-3, 0.06, 0.0008), np.arange(0.06, 0.5, 0.0035)])


def modes():
    """(k, x, array[k, x, NOUT]) for unit curvature; cached on disk."""
    f = os.path.join(CACHE, "modes.npz")
    if os.path.exists(f):
        d = np.load(f)
        return d["k"], d["x"], d["y"]
    P = np.array([H02, bg.OG, bg.OB, bg.OM - bg.OB, bg.ON])
    y = _solve_all(KS, XO, _TAB, _XT[0], _DX, P)
    os.makedirs(CACHE, exist_ok=True)
    np.savez(f, k=KS, x=XO, y=y)
    return KS, XO, y


def sources(parts=False):
    """S_T(k, x), S_E(k, x): line-of-sight sources per unit x (Seljak & Zaldarriaga)."""
    ks, x, y = modes()
    h = bg.hub(x)
    g = np.interp(x, bg.X, bg.VIS)
    et = np.exp(-np.interp(x, bg.X, bg.TAU))
    k = ks[:, None]
    d = lambda f: np.gradient(f, x, axis=1, edge_order=2)
    phi, psi, t0, _, _, pi, vb = (y[:, :, i] for i in range(7))
    sw = g * (t0 + psi)
    isw = et * (d(psi) - d(phi))
    dop = -d(h * g * vb) / k
    quad = g * pi / 4 + 3 / (4 * k * k) * d(h * d(h * g * pi))
    e = 0.75 * g * pi
    if parts:
        return ks, x, dict(sw=sw, isw=isw, doppler=dop, quad=quad), e
    return ks, x, sw + isw + dop + quad, e


def primordial(k):
    """Dimensionless curvature power."""
    return bg.AS * (k / bg.KP) ** (bg.NS - 1)


ELLS = np.unique(np.concatenate([np.arange(2, 12), np.arange(12, 40, 4), np.arange(40, 200, 15),
                                 np.arange(200, 1400, 30), np.arange(1400, 3050, 70)]))


@njit(parallel=True, fastmath=True)
def _project(S, r, wx, ks, J, u0, du):
    """Integral over x of S j_l(k r), J sampled evenly in u = k r."""
    nk, nx = S.shape
    out = np.zeros(nk)
    for i in prange(nk):
        t = 0.0
        for n in range(nx):
            u = (ks[i] * r[n] - u0) / du
            m = int(u)
            if m < 1 or m > len(J) - 3:
                continue
            f = u - m
            a, b, c, d = J[m - 1], J[m], J[m + 1], J[m + 2]
            j = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
            t += S[i, n] * j * wx[n]
        out[i] = t
    return out


def _fine(ks, S, kf):
    from scipy.interpolate import CubicSpline
    return CubicSpline(np.log(ks), S, axis=0)(np.log(kf))


def transfers(S_list, lmax=3000, dk=1.3e-4):
    """Theta_l(k) on a fine k grid for each (source, kind) with kind 'T' or 'E'."""
    ks, x = modes()[:2]
    kf = np.concatenate([np.geomspace(6e-6, 1e-3, 120)[:-1], np.arange(1e-3, min(0.45, 1.6 * lmax / 13880 + 0.02), dk)])
    r = bg.ETA0 - np.interp(x, bg.X, bg.ETA)
    # even finer steps in x where the Bessel function turns faster than the source
    xf = np.unique(np.concatenate([x, 0.5 * (x[1:] + x[:-1])]))
    rf = bg.ETA0 - np.interp(xf, bg.X, bg.ETA)
    wx = np.gradient(xf)
    F = []
    from scipy.interpolate import CubicSpline
    for S, kind in S_list:
        s = _fine(ks, CubicSpline(x, S, axis=1)(xf), kf)
        if kind == "E":
            s = s / np.maximum(kf[:, None] * rf[None], 1e-6) ** 2
        F.append(s)
    ls = ELLS[ELLS <= lmax]
    out = np.zeros((len(S_list), len(ls), len(kf)))
    du = 0.12
    for a, l in enumerate(ls):
        lo = max(0.0, l - 6 * l ** (1 / 3) - 12)
        u = np.arange(lo, kf[-1] * rf[0] + 1, du)
        J = spherical_jn(int(l), u)
        for b, (_, kind) in enumerate(S_list):
            f = np.sqrt((l + 2.0) * (l + 1) * l * (l - 1)) if kind == "E" else 1.0
            out[b, a] = f * _project(F[b], rf, wx, kf, J, lo, du)
    return ls, kf, out


def spectra(lmax=3000):
    """Unlensed D_l = l(l+1)C_l/2pi in uK^2 for TT, EE, TE, plus C_l^phi-phi; cached."""
    f = os.path.join(CACHE, f"cls{lmax}.npz")
    if os.path.exists(f):
        return dict(np.load(f))
    ks, x, st, se = sources()
    y = modes()[2]
    # lensing potential source, -2 int dchi (chi*-chi)/(chi* chi) Psi_weyl
    r = bg.ETA0 - np.interp(x, bg.X, bg.ETA)
    cs = float(bg.chi(1090.0))
    wl = np.where((r < cs) & (r > 1), (cs - r) / (cs * np.maximum(r, 1)), 0) / bg.hub(x)
    sp = -(y[:, :, 1] - y[:, :, 0]) * wl
    ls, kf, th = transfers([(st, "T"), (se, "E"), (sp, "T")], lmax)
    w = 4 * np.pi * primordial(kf) * np.gradient(np.log(kf))
    lf = np.arange(2, lmax + 1)
    from scipy.interpolate import CubicSpline
    u = ls * (ls + 1) / (2 * np.pi) * (bg.T0 * 1e6) ** 2
    sp_ = lambda v: CubicSpline(ls, v)(np.minimum(lf, ls[-1]))
    d = dict(l=lf, TT=sp_((th[0] ** 2 * w).sum(1) * u), EE=sp_((th[1] ** 2 * w).sum(1) * u),
             TE=sp_((th[0] * th[1] * w).sum(1) * u),
             PP=sp_((th[2] ** 2 * w).sum(1) * (ls * (ls + 1.0)) ** 2 / (2 * np.pi)))
    np.savez(f, **d)
    return d


def band_spectra(top, lmax=3000):
    """TT, EE, TE (uK^2) from noise bands 0..top alone: what the shared field can give."""
    f = os.path.join(CACHE, f"band{top}_{lmax}.npz")
    if os.path.exists(f):
        return dict(np.load(f))
    import field
    from scipy.interpolate import CubicSpline
    ks, x, st, se = sources()
    ls, kf, th = transfers([(st, "T"), (se, "E")], lmax)
    w = 4 * np.pi * primordial(kf) * np.gradient(np.log(kf)) * sum(field.window2(kf, b) for b in range(top + 1))
    u = ls * (ls + 1) / (2 * np.pi) * (bg.T0 * 1e6) ** 2
    lf = np.arange(2, lmax + 1)
    g = lambda v: CubicSpline(ls, v)(np.minimum(lf, ls[-1]))
    d = dict(l=lf, TT=g((th[0] ** 2 * w).sum(1) * u), EE=g((th[1] ** 2 * w).sum(1) * u),
             TE=g((th[0] * th[1] * w).sum(1) * u))
    np.savez(f, **d)
    return d


def matter_today():
    """delta_m(k) today per unit curvature (Newtonian gauge, k well inside the horizon)."""
    ks, x, y = modes()
    fb = bg.OB / bg.OM
    return ks, fb * y[:, -1, 7] + (1 - fb) * y[:, -1, 8]


def sigma8():
    k, d = matter_today()
    kf = np.geomspace(1e-4, 0.499, 4000)
    dm = np.exp(np.interp(np.log(kf), np.log(k), np.log(np.abs(d))))
    q = kf * 8 / bg.H
    W = 3 * (np.sin(q) - q * np.cos(q)) / q**3
    return float(np.sqrt(np.sum(primordial(kf) * dm**2 * W**2 * np.gradient(np.log(kf)))))


if __name__ == "__main__":
    import time
    t = time.time()
    modes()
    print("modes", time.time() - t)
    print("sigma8", sigma8())
    d = spectra()
    print("spectra", time.time() - t)
    from scipy.signal import argrelextrema
    for n in ("TT", "EE", "TE"):
        i = np.concatenate([argrelextrema(d[n], np.greater)[0], argrelextrema(d[n], np.less)[0]])
        print(n, [(int(d["l"][j]), round(float(d[n][j]), 2)) for j in sorted(i)][:14])
    print("PP peak", d["l"][np.argmax(d["PP"])], d["PP"].max(), "D10", d["TT"][8], "D2", d["TT"][0])
