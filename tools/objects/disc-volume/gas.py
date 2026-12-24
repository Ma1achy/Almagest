"""Gas motion and the light-ray quantities the disc needs. This is the whole interface to a spacetime:

    photon(knot state)     -> L, k_r, k_theta of the real photon (energy at infinity = 1), metric terms
    velocity(r, nz, a, ..) -> contravariant four-velocity (t, r, theta, phi)
    rate(...)              -> emitted frequency / frequency at infinity, = -k.u
    lapse of time          -> dt/d(Mino time) along the ray, for light-travel delay

Another metric supplies the same four things. Lengths in GM/c^2, spin along +z, a > 0 turns with the gas.
The tracer's knots describe the ray run backwards, a ray of the opposite spin: its stored `lam` is MINUS
the photon's angular momentum and its du/dtau has the opposite sign to the photon's radial motion.

EXACT: circular orbits, plunge from the innermost stable orbit (Mummery & Balbus 2022), dt/dtau.
APPROXIMATE: gas off the midplane turns at the rate of the circular orbit at its cylinder radius.
"""
import math
from numba import njit

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})


@njit(**FM)
def isco(a):
    z1 = 1 + (1 - a * a) ** (1 / 3) * ((1 + a) ** (1 / 3) + (1 - a) ** (1 / 3)); z2 = math.sqrt(3 * a * a + z1 * z1)
    s = 1.0 if a > 0 else (-1.0 if a < 0 else 0.0)
    return 3 + z2 - s * math.sqrt((3 - z1) * (3 + z1 + 2 * z2))


@njit(**FM)
def metric(r, c2, a):
    """Covariant g_tt, g_tph, g_phph, g_rr, g_thth and Delta."""
    s2 = max(1 - c2, 1e-12); S = r * r + a * a * c2; D = r * r - 2 * r + a * a
    return -(1 - 2 * r / S), -2 * a * r * s2 / S, (r * r + a * a + 2 * a * a * r * s2 / S) * s2, S / D, S, D


@njit(**FM)
def velocity(r, nz, a, ri, vr, vz, dom):
    """Four-velocity. ri = innermost stable orbit. vr, vz: turbulent or wind speeds (fractions of c, along r and
    theta-up, small); dom: fractional change of the orbital rate. Normalised exactly in every case."""
    c2 = nz * nz; tt, tp, pp, rr, hh, D = metric(r, c2, a); R = r * math.sqrt(max(1 - c2, 1e-12))
    ur = vr / math.sqrt(rr); uh = -vz / math.sqrt(hh); k = 1 + vr * vr + vz * vz
    if R >= ri:
        Om = (1 + dom) / (R * math.sqrt(R) + a)
        n = -(tt + 2 * tp * Om + pp * Om * Om)
        if n > 1e-3:
            ut = math.sqrt(k / n); return ut, ur, uh, ut * Om
    # inside: energy and angular momentum of the last stable orbit, falling freely
    s = ri * math.sqrt(ri); d = math.sqrt(1 - 3 / ri + 2 * a / s)
    E = (1 - 2 / ri + a / s) / d; L = math.sqrt(ri) * (1 - 2 * a / s + a * a / (ri * ri)) / d
    if R >= ri: L *= 1 + dom
    q = tt * pp - tp * tp                      # < 0 outside the horizon
    ut = (-E * pp - L * tp) / q; up = (E * tp + L * tt) / q
    e = -(tt * ut * ut + 2 * tp * ut * up + pp * up * up) - 1        # what is left for radial motion
    if e < 0:                                  # off the plane or stirred: not enough energy, give it none
        Om = up / ut; n = -(tt + 2 * tp * Om + pp * Om * Om); ut = math.sqrt(k / max(n, 1e-6)); return ut, ur, uh, ut * Om
    return ut, -math.sqrt(e / rr), 0.0, up


@njit(**FM)
def photon(u, du, nz, dnz, a):
    """k_r and k_theta (covariant) of the real photon from the backward ray's state."""
    r = 1 / u
    return du * r * r / max(r * r - 2 * r + a * a, 1e-12), dnz / math.sqrt(max(1 - nz * nz, 1e-12))


@njit(**FM)
def rate(U, lamb, kr, kh):
    """Emitted frequency over frequency at infinity. lamb = the tracer's lam = - photon L/E."""
    return U[0] + lamb * U[3] - kr * U[1] - kh * U[2]


@njit(**FM)
def dt_dtau(r, nz, lamb, a):
    """Coordinate time per Mino time, always positive: how much earlier the gas is seen."""
    L = -lamb; q = r * r + a * a
    return q * (q - a * L) / max(q - 2 * r, 1e-9) + a * (L - a * (1 - nz * nz))
