"""Expansion, recombination and visibility.

The parameters are those of tools/objects/early-universe/cosmology.py, so both
jobs describe one universe. Units: comoving Mpc (no h), K, c = 1.
EXACT to quadrature: expansion, distances, blackbody scaling.
APPROXIMATE: effective three-level hydrogen and helium (the Peebles 1968 /
Seager, Sasselov & Scott 1999 scheme, no radiative-transfer corrections),
massless neutrinos, reionisation as a tanh in (1+z)^1.5.
"""
from __future__ import annotations
import numpy as np

H, OM, OB, NS, S8, T0, YP = 0.6766, 0.3111, 0.0490, 0.9665, 0.8102, 2.7255, 0.245
AS, KP = 2.105e-9, 0.05                  # Planck 2018 VI amplitude at 0.05/Mpc
C = 299792.458
H0 = 100 * H / C                         # 1/Mpc
OG = 2.4728e-5 * (T0 / 2.7255) ** 4 / H**2
ON = 0.22710731766 * 3.046 * OG
OR = OG + ON
OL = 1 - OM - OR
Z_RE, DZ_RE = 7.68, 0.5
MPC = 3.0856776e24                       # cm
SIGT = 6.6524587e-25
FHE = YP / (4 * (1 - YP))
NH0 = 1.12304e-5 * OB * H * H * (1 - YP)  # hydrogen per cm^3 today
GYR = 977.79222 / (100 * H)


def hub(x):
    """Conformal Hubble rate aH at x = ln a, 1/Mpc."""
    a = np.exp(x)
    return H0 * np.sqrt(OM / a + OR / a**2 + OL * a**2)


def dhub(x):
    """d ln(aH) / dx."""
    a = np.exp(x)
    e = OM / a + OR / a**2 + OL * a**2
    return (-OM / a - 2 * OR / a**2 + 2 * OL * a**2) / (2 * e)


def _recombine():
    """x_e per hydrogen and matter temperature, integrated implicitly in z."""
    zs = np.linspace(9000, 0, 90001)
    x = np.empty_like(zs)
    tm = np.empty_like(zs)
    me = 2.4146830e15                    # (2 pi m k / h^2)^1.5
    lam = 8.2245809
    e1, e2 = 157807.1, 39474.0           # hydrogen ground and n=2 binding / k
    ehe1, ehe2 = 285335.5, 631515.0      # helium first and second / k
    e2s = 239196.0                       # helium 2s excitation / k
    b2s = ehe1 - e2s
    epsHe = 6989.9                       # 2p-2s splitting / k
    XH, XHe, T = 1.0, FHE, None
    h_on = he_on = False
    for i, z in enumerate(zs):
        tr = T0 * (1 + z)
        nh = NH0 * (1 + z) ** 3
        Hz = float(hub(-np.log1p(z))) * (1 + z) * C * 1e5 / MPC
        s = me * tr**1.5 / nh
        if T is None:
            T = tr
        # second helium electron stays in equilibrium throughout
        xe = XH + XHe
        r3 = s * np.exp(-ehe2 / tr)
        x3 = FHE * r3 / (r3 + xe) if not he_on else 0.0
        # first helium electron
        r2 = 4 * s * np.exp(-ehe1 / tr)
        if not he_on:
            y = XHe
            for _ in range(30):
                y = FHE * r2 / (r2 + 1.0 + y)
            XHe = y
            if y < 0.995 * FHE:
                he_on = True
        dt = 0.1 / ((1 + z) * Hz)
        if he_on:
            q = np.sqrt(T / 3.0)
            p = 0.711
            aHe = 10**-16.744 * 1e6 / (q * (1 + q) ** (1 - p) * (1 + np.sqrt(T / 10**5.114)) ** (1 + p))
            bHe = aHe * me * tr**1.5 * np.exp(-b2s / tr) * 4 / 1.0
            K = (58.4334e-7) ** 3 / (8 * np.pi * Hz)
            n1 = max(FHE - XHe, 1e-12) * nh
            bo = np.exp(-epsHe / tr)
            Ci = (1 + K * 51.3 * n1 * bo) / (1 + K * (51.3 + bHe) * n1 * bo) if K * n1 < 1e30 else 1
            up = bHe * np.exp(-e2s / tr)
            XHe = (XHe + dt * Ci * up * FHE) / (1 + dt * Ci * (aHe * nh * xe + up))
        r1 = s * np.exp(-e1 / tr)
        if not h_on:
            XH = (-(r1 + XHe) + np.sqrt((r1 + XHe) ** 2 + 4 * r1)) / 2
            h_on = XH < 0.99
        else:
            f = lambda t: 1.125e-13 * 4.309 * (t / 1e4) ** -0.6166 / (1 + 0.6703 * (t / 1e4) ** 0.5300)
            al = f(T)
            be = f(tr) * me * tr**1.5 * np.exp(-e2 / tr)
            K = (1.215670e-5) ** 3 / (8 * np.pi * Hz)
            n1 = max(1 - XH, 1e-12) * nh
            Ci = (1 + K * lam * n1) / (1 + K * (lam + be) * n1)
            up = be * np.exp(-0.75 * e1 / tr)
            a, b, c = dt * Ci * al * nh, 1 + dt * Ci * (up + al * nh * XHe), XH + dt * Ci * up
            XH = (-b + np.sqrt(b * b + 4 * a * c)) / (2 * a)
        xe = XH + XHe + x3
        g = 8 * SIGT * 7.565733e-15 * tr**4 / (3 * 9.1093837e-28 * 2.99792458e10) * xe / (1 + FHE + xe)
        T = (T + dt * g * tr) / (1 + dt * (g + 2 * Hz))
        x[i], tm[i] = xe, T
    return zs[::-1], x[::-1], tm[::-1]


_Z, _X, _TM = _recombine()


def x_relic(z):
    """Free electrons per hydrogen with no stars."""
    z = np.asarray(z, float)
    return np.where(z > _Z[-1], 1 + 2 * FHE, np.interp(z, _Z, _X))


def t_matter(z):
    z = np.asarray(z, float)
    return np.where(z > _Z[-1], T0 * (1 + z), np.interp(z, _Z, _TM))


def x_e(z):
    """Free electrons per hydrogen, with stars."""
    z = np.asarray(z, float)
    y, yr = (1 + z) ** 1.5, (1 + Z_RE) ** 1.5
    u = 0.5 * (1 + np.tanh((yr - y) / (1.5 * np.sqrt(1 + Z_RE) * DZ_RE)))
    he2 = 0.5 * (1 + np.tanh((3.5 - z) / 0.5))
    r = x_relic(z)
    return r + (1 + FHE - r) * u + FHE * he2


# --- one table in x = ln a ----------------------------------------------------
X = np.unique(np.concatenate([
    np.linspace(np.log(1e-9), -8.0, 1500), np.linspace(-8.0, -6.0, 6000), np.linspace(-6.0, 0, 6000)]))
_h = hub(X)


def _cum(f, x):
    o = np.zeros_like(f)
    o[1:] = np.cumsum(0.5 * (f[1:] + f[:-1]) * np.diff(x))
    return o


ETA = 1 / _h[0] + _cum(1 / _h, X)                    # conformal time, Mpc
ETA0 = float(ETA[-1])
CHI = ETA0 - ETA
_age = _cum(np.exp(X) / _h, X)
AGE = (_age + np.exp(X[0]) / (2 * _h[0])) * GYR * H0  # Gyr
DTAU = -NH0 * x_e(np.expm1(-X)) * SIGT * MPC * np.exp(-2 * X) / _h     # dtau/dx
_t = _cum(DTAU, X)
TAU = _t - _t[-1]
VIS = -DTAU * np.exp(-TAU)                            # per unit x, integral one


def z_at_chi(c):
    return np.expm1(-np.interp(c, CHI[::-1], X[::-1]))


def chi(z):
    return np.interp(-np.log1p(z), X, CHI)


def eta(z):
    return np.interp(-np.log1p(z), X, ETA)


def age(z):
    return np.exp(np.interp(-np.log1p(z), X, np.log(AGE)))


def z_at_age(t):
    return np.expm1(-np.interp(np.log(t), np.log(AGE), X))


def summary():
    m = X < -5.5
    i = np.argmax(np.where(m, VIS, 0))
    z = np.expm1(-X)
    # tau = 1 counted from recombination alone
    tr = TAU - np.interp(-np.log1p(50.0), X, TAU)
    zs = float(np.interp(-1.0, -tr[m], z[m]))
    # redshift FWHM of the visibility per unit z
    gz = VIS / (1 + z)
    hi = np.where(m & (gz > 0.5 * gz[m].max()))[0]
    R = 0.75 * OB / OG * np.exp(X)
    rs = np.interp(-np.log1p(zs), X, _cum(1 / np.sqrt(3 * (1 + R)) / _h, X) + ETA[0] / np.sqrt(3))
    return dict(eta0=ETA0, age=float(AGE[-1]), tau=float(np.interp(-np.log1p(50.0), X, TAU)), z_peak=float(z[i]),
                z_star=zs, chi_star=float(chi(zs)), r_s=float(rs), theta_star=float(100 * rs / chi(zs)),
                z_lo=float(z[hi[-1]]), z_hi=float(z[hi[0]]),
                thickness=float(CHI[hi[0]] - CHI[hi[-1]]), age_star_kyr=float(age(zs) * 1e6),
                x_star=float(x_relic(zs)), x_relic_200=float(x_relic(200.0)))


if __name__ == "__main__":
    for k, v in summary().items():
        print(f"{k:14s} {v:.5g}")
