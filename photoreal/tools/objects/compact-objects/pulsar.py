"""Pulsar spin, beams and exposure. Spin-down and the exposure average are exact for their models; the
beam geometry is the two-pole caustic picture on a STATIC dipole and is APPROXIMATE."""
import numpy as np
from units import *

INERTIA = 1e45


def edot(p, pdot): return 4 * np.pi**2 * INERTIA * pdot / p**3
def b_dipole(p, pdot): return 3.2e19 * np.sqrt(p * pdot)
def r_lc(p): return C * p / (2 * np.pi)


def spin(t_yr, p0, b, n=3.0):
    """Period and derivative at age t for constant field and braking index n (exact solution)."""
    k = (b / 3.2e19)**2; pd0 = k / p0; tau0 = p0 / ((n - 1) * pd0); x = 1 + t_yr * YR / tau0
    return p0 * x**(1 / (n - 1)), pd0 * x**(1 / (n - 1) - 1)


def alive(p, b): return b / p**2 > 1.7e11  # radio death line (PRIOR)


def band_power(e):
    """Rough isotropic luminosity (erg/s) by band against spin-down power. Scatter is a factor of 10."""
    e = np.asarray(e, float); return dict(gamma=np.where(e > 1e33, np.sqrt(e * 1e33), 0), xray=1e-3 * e,
                                           optical=5.6e33 * (e / 4.5e38)**1.6, radio=1e28 * np.sqrt(e / 1e33))


# --- profiles, exposure ----------------------------------------------------------------------
def peak(ph, c, w): d = (ph - c + .5) % 1 - .5; return np.exp(-np.abs(d / w)**1.4)


def crab_optical(ph):
    """Two cusped peaks 0.40 apart with a bridge and a 1.2% floor (peak widths and shares: SECONDHAND)."""
    left = lambda c, a, b: np.exp(-np.abs(((ph - c + .5) % 1 - .5)) / np.where(((ph - c + .5) % 1 - .5) < 0, a, b))
    bridge = np.where((ph > 0) & (ph < .4), .05, 0)
    return left(0, .035, .022) + .33 * left(.4, .055, .040) + bridge + .012


class Exposure:
    """Average of a periodic profile over a shutter, for any shutter to period ratio. EXACT for a piecewise
    linear profile. One table of running integrals and two reads per frame; no sampling, no aliasing inside
    the shutter. `window='triangle'` overlaps neighbouring frames and needs three reads of a second table."""

    def __init__(self, f):
        self.f = np.asarray(f, float); self.n = self.f.size; self.mean = self.f.mean(); g = np.append(self.f, self.f[0]) - self.mean
        self.c1 = np.concatenate([[0], np.cumsum((g[1:] + g[:-1]) / 2)]) / self.n
        # exact integral of the piecewise quadratic c1
        s = (self.c1[:-1] + self.c1[1:]) / 2 - np.diff(g) / (12 * self.n); self.k = s.mean(); self.c2 = np.concatenate([[0], np.cumsum(s - self.k)]) / self.n
        self.g = g

    def _i1(self, x):
        q = (x % 1) * self.n; i = np.minimum(q.astype(int), self.n - 1); t = q - i
        return self.c1[i] + (self.g[i] * t + (self.g[i + 1] - self.g[i]) * t * t / 2) / self.n

    def _i2(self, x):  # integral of c1, with its linear part removed: it cancels in the second difference
        q = (x % 1) * self.n; i = np.minimum(q.astype(int), self.n - 1); t = q - i
        return self.c2[i] + ((self.c1[i] - self.k) * t + (self.g[i] * t * t / 2 + (self.g[i + 1] - self.g[i]) * t**3 / 6) / self.n) / self.n

    def box(self, phase, turns):
        """Mean over [phase, phase + turns]."""
        phase = np.asarray(phase, float); return self.mean + (self._i1(phase + turns) - self._i1(phase)) / turns

    def triangle(self, phase, turns):
        """Mean over a triangle of full width 2*turns centred at phase + turns/2 (= box twice)."""
        a = np.asarray(phase, float) - turns / 2
        return self.mean + (self._i2(a + 2 * turns) - 2 * self._i2(a + turns) + self._i2(a)) / turns**2


def display_flux(ex, freq, t, fps=60., shutter=1.0, cut=(3.0, 8.0)):
    """Flux shown in the frame starting at t. Exposure is averaged exactly, then the varying part is faded
    out for pulse rates between cut[0] and cut[1] Hz: above that a display only beats and flashes."""
    turns = freq * shutter / fps; v = ex.box(freq * t, turns)
    w = np.clip((cut[1] - freq) / (cut[1] - cut[0]), 0, 1); w = w * w * (3 - 2 * w)
    return ex.mean + w * (v - ex.mean)


# --- beams -----------------------------------------------------------------------------------
def radio_beam(p): return np.radians(5.75) * p**-.5  # outer cone at 1 GHz, SECONDHAND


def cone_profile(phase, alpha, zeta, rho, core=.45, cone=.8):
    """Core plus one hollow cone, angles in radians. Beam centre crosses at phase 0."""
    c = np.cos(alpha) * np.cos(zeta) + np.sin(alpha) * np.sin(zeta) * np.cos(2 * np.pi * phase)
    d = np.arccos(np.clip(c, -1, 1)) / rho
    return np.exp(-(d / core)**2 * 2) + .8 * np.exp(-((d - cone) / .17)**2 / 2)


def caustic_map(alpha, p, r_star=1.2e6, nzeta=180, nphase=256, nrim=360, nstep=1000, rmax=.9, width=.01):
    """Sky map (cos zeta by phase) of photons sent forward along the last open field lines of both poles,
    with aberration and time of flight in units of the light cylinder. Bright folds are the caustics.
    Phase 0 is the magnetic pole nearest the observer. APPROXIMATE: static dipole, no screening currents."""
    rs = r_star / r_lc(p); out = np.zeros((nzeta, nphase)); ca, sa = np.cos(alpha), np.sin(alpha)
    rng = np.random.default_rng(1)
    for pole in (1, -1):
        for f in np.linspace(0, 2 * np.pi, nrim, endpoint=False) + np.pi / nrim:
            th = np.linspace(1e-3, np.pi - 1e-3, 1500)

            def pos(t, L):  # point of the line r = L sin^2 t in the frame turning with the star
                r = L * np.sin(t)**2; x, y, z = np.sin(t) * np.cos(f), np.sin(t) * np.sin(f), np.cos(t)
                return r, np.stack([ca * x + sa * z, y, -sa * x + ca * z], -1)
            r, n = pos(th, 1.); L = 1 / np.max(r * np.hypot(n[:, 0], n[:, 1]))
            t0 = np.arcsin(np.sqrt(min(rs / L, 1))); tt = np.linspace(t0, np.pi - t0, nstep); r, n = pos(tt, L); X = r[:, None] * n
            cyl = np.hypot(X[:, 0], X[:, 1]); stop = np.argmax(cyl > rmax) if (cyl > rmax).any() else nstep // 2
            stop = min(stop, max(2, np.argmax(r) if stop > np.argmax(r) else stop)); X = X[:stop + 1]
            seg = np.diff(X, axis=0); ds = np.linalg.norm(seg, axis=1); d = seg / ds[:, None]; x = (X[1:] + X[:-1]) / 2
            if pole < 0: x, d = -x, -d
            be = np.stack([-x[:, 1], x[:, 0], 0 * x[:, 0]], -1); b2 = np.minimum((be**2).sum(1), .999); g = 1 / np.sqrt(1 - b2)
            db = (d * be).sum(1); k = d / g[:, None] + be * (1 + g / (1 + g) * db)[:, None]; k /= np.linalg.norm(k, axis=1)[:, None]
            zeta = k[:, 2]; ph = (-np.arctan2(k[:, 1], k[:, 0]) - (x * k).sum(1)) / (2 * np.pi)
            for _ in range(4):  # spread over the thin emitting layer
                iz = np.clip(((zeta + rng.normal(0, width, zeta.size)) + 1) / 2 * nzeta, 0, nzeta - 1).astype(int)
                ip = ((ph + rng.normal(0, width / 2, ph.size)) % 1 * nphase).astype(int)
                np.add.at(out, (iz, ip), ds / 4)
    return out


# --- wind nebula ahead of a runaway ------------------------------------------------------------
def standoff(e, n_h, v_kms): return np.sqrt(e / (4 * np.pi * C * 1.37 * MP * n_h * (v_kms * 1e5)**2))


def wilkin(th):
    """Thin momentum-balance bow shock, radius in units of the standoff distance (EXACT for that model)."""
    th = np.maximum(np.asarray(th, float), 1e-4); return np.sqrt(3 * (1 - th / np.tan(th))) / np.sin(th)


# --- magnetars (APPROXIMATE shapes) --------------------------------------------------------------
def giant_flare(t, period=7.56, e_tail=1e44, tail=380.):
    """Luminosity in erg/s: a 0.2 s spike, then a shrinking fireball tail beating at the spin period."""
    t = np.asarray(t, float); l0 = e_tail * 2.5 / tail  # integral of (1-t/T)^1.5 is T/2.5
    fire = np.where((t > .2) & (t < tail), l0 * np.maximum(1 - t / tail, 0)**1.5, 0)
    ph = t / period; beat = (.35 + peak(ph, .1, .08) + .8 * peak(ph, .38, .06) + .6 * peak(ph, .7, .07)); m = (.35 + (np.array([1, .8, .6]) * [.08, .06, .07]).sum() * 1.823)
    return np.where((t >= 0) & (t < .2), 2e47 * np.exp(-np.maximum(t, 0) / .1), 0) + fire * beat / m
