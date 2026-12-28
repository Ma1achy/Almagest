"""Neutron star surface seen through its own gravity. Schwarzschild outside, special-relativistic spin
(the "Schwarzschild + Doppler" model). EXACT for a slowly turning sphere; for real spins the missing
oblateness costs about 0.1% up to 300 Hz (SECONDHAND) and more above; `oblate_radius` gives the shape."""
import numpy as np
from units import *

_x, _w = np.polynomial.legendre.leggauss(96); _x = (_x + 1) / 2; _w = _w / 2


class Star:
    def __init__(self, mass=1.4, radius_km=12.0, period=1.0, n=400):
        self.m, self.R, self.P = mass, radius_km * 1e5, period
        self.x = 2 * rg(mass) / self.R  # r_s / R
        if self.x >= 2 / 3: raise ValueError('radius inside the photon sphere')
        self.red = np.sqrt(1 - self.x)  # = 1/(1+z)
        self.al = np.linspace(0, np.pi / 2, n); self.psi, self.lag = self._bend(np.sin(self.al))
        self.bmax = self.R / self.red  # apparent radius, cm

    def _bend(self, sa):
        """Angle swept and light delay (s) relative to a radial ray, for emission at sin(alpha) = sa.
        With y = R/r = 1 - v^2 the end singularity at alpha = 90 deg is removed."""
        x, sa = self.x, np.asarray(sa)[..., None]; v = _x; y = 1 - v * v; b2 = sa**2 / (1 - x)  # (b/R)^2
        # 1 - b2 y^2 (1 - x y) = cos^2 + [b2 (1-x) - b2 y^2 (1 - x y)], the bracket factors by v^2
        d = (1 - sa**2) + b2 * v * v * (1 + y - x * (1 + y + y * y)); q = np.sqrt(np.maximum(d, 1e-300))
        psi = np.sum(np.sqrt(b2) * 2 * v / q * _w, -1)
        k = b2 * y * y * (1 - x * y)  # 1 - q^2
        lag = np.sum(2 * v / (y * y * (1 - x * y)) * (k / (q * (1 + q))) * _w, -1) * self.R / C
        return psi, lag

    def visible_fraction(self): return (1 - np.cos(self.psi[-1])) / 2

    def alpha_of(self, psi): return np.interp(psi, self.psi, self.al, right=np.nan)

    def beloborodov(self, psi): return np.arccos(np.clip(1 - (1 - np.cos(psi)) * (1 - self.x), -1, 1))

    def image(self, n, half, colat_obs, t_map, phase=0.0, beam=None, bend=True):
        """Pixels of an image `half` stellar radii wide each side. Returns the factor g and emitting
        temperature per pixel: observed I_nu = B_nu(g T) * beam (I/nu^3 is conserved)."""
        y, x = np.mgrid[0:n, 0:n]; px = 2 * half / n; X = (x + .5) * px - half; Y = half - (y + .5) * px
        b = np.hypot(X, Y); sa = b * (self.red if bend else 1); on = sa < 1
        al = np.arcsin(np.where(on, sa, 0)); psi = np.interp(al, self.al, self.psi) if bend else al
        chi = np.arctan2(X, Y); si, ci = np.sin(colat_obs), np.cos(colat_obs)
        # observer along k = (si, 0, ci); screen up = (-ci, 0, si), right = (0, 1, 0)
        cp, sp = np.cos(psi), np.sin(psi)
        nx = cp * si - sp * np.cos(chi) * ci; ny = sp * np.sin(chi); nz = cp * ci + sp * np.cos(chi) * si
        th = np.arccos(np.clip(nz, -1, 1)); ph = np.arctan2(ny, nx)
        g = np.full(b.shape, self.red if bend else 1.); ca = np.cos(al)
        if self.P < 10:
            d = self.doppler(np.sin(th), self._cosxi(nx, ny, si, psi, al)); g = g * d; ca = np.minimum(ca * d, 1)
        late = np.interp(al, self.al, self.lag) / self.P if bend else 0  # each pixel left the star earlier or later
        t = np.where(on, t_map(th, ph - 2 * np.pi * (phase - late)), 0)
        return dict(on=on, g=g * on, t=t, mu=ca * on, beam=(beam(ca) if beam else 1.) * on, theta=th, phi=ph)

    def _cosxi(self, nx, ny, si, psi, al):
        """cos of the angle between velocity and the ray at the surface. k0 = [sin a k + sin(psi-a) n]/sin psi."""
        st = np.hypot(nx, ny); vk = -ny / np.maximum(st, 1e-12) * si  # velocity . k (velocity . n = 0)
        return np.where(psi > 1e-9, np.sin(al) / np.maximum(np.sin(psi), 1e-12), self.red) * vk

    def doppler(self, st, cosxi):
        be = 2 * np.pi / self.P * self.R * st / self.red / C; g = 1 / np.sqrt(1 - be * be); d = 1 / (g * (1 - be * cosxi))
        return d

    def pulse(self, colat_obs, spots, energies_kev, nphase=256, beam=None):
        """Photon-energy flux F_nu at unit distance (erg/s/Hz times 1/cm^2 at D = 1 cm) against arrival phase.
        spots: list of (colatitude, longitude, angular radius, kT_keV). Light delays are included."""
        E = np.atleast_1d(energies_kev); out = np.zeros((E.size, nphase)); arr = np.arange(nphase) / nphase
        c, s = np.cos(colat_obs), np.sin(colat_obs)
        for th0, ph0, rad, kt in spots:
            for th, ph, dA in cap_points(th0, ph0, rad):
                p = np.linspace(0, 2 * np.pi, nphase * 2, endpoint=False) + ph; st = np.sin(th)
                cpsi = c * np.cos(th) + s * st * np.cos(p); psi = np.arccos(np.clip(cpsi, -1, 1)); vis = psi < self.psi[-1]
                al = np.where(vis, np.interp(psi, self.psi, self.al), np.pi / 2); sa, ca = np.sin(al), np.cos(al)
                ratio = np.where(psi > 1e-6, sa / np.maximum(np.sin(psi), 1e-12), self.red)
                d = self.doppler(st, -ratio * s * np.sin(p)); lens = self._lens(al, psi)
                ca1 = np.minimum(ca * d, 1); t = kt * d * self.red
                i = planck_nu(E[:, None] * KEV / H, t[None] * KEV / KB)  # already g^3 B(E/g) = B(E, gT)
                f = np.where(vis, i * lens * ca * d * dA * self.R**2 * (beam(ca1) if beam else 1), 0) / (1 - self.x)
                t_arr = (p - ph) / (2 * np.pi) + np.interp(al, self.al, self.lag) / self.P
                f = f / np.sqrt(1 - (2 * np.pi * self.R * st / (self.P * self.red * C))**2)  # proper area of the moving cap
                q = np.argsort(t_arr % 1); xx = (t_arr % 1)[q]
                for e in range(E.size): out[e] += np.interp(arr, xx, f[e][q], period=1)
        return arr, out

    def _lens(self, al, psi):
        """d cos(alpha) / d cos(psi), from the table; the head-on limit is 1 - x."""
        g = np.gradient(np.cos(self.al), np.cos(self.psi)); g[0] = 1 - self.x; g[1] = (g[0] + g[2]) / 2
        return np.interp(al, self.al, g)


def cap_points(th0, ph0, rad, nr=6, na=12):
    """Equal-weight quadrature over a round cap: (colatitude, longitude, solid angle)."""
    out = []; x, w = np.polynomial.legendre.leggauss(nr); mu = 1 - (1 - np.cos(rad)) * (x + 1) / 2
    for m, wk in zip(mu, w / 2):
        for k in range(na):
            a = 2 * np.pi * (k + .5) / na; s = np.sqrt(1 - m * m)
            v = np.array([s * np.cos(a), s * np.sin(a), m]); c, q = np.cos(th0), np.sin(th0)
            v = np.array([c * v[0] + q * v[2], v[1], -q * v[0] + c * v[2]])
            out.append((np.arccos(np.clip(v[2], -1, 1)), ph0 + np.arctan2(v[1], v[0]), 2 * np.pi * (1 - np.cos(rad)) * wk / na))
    return out


# --- surface recipes (APPROXIMATE) ---------------------------------------------------------------
def cooling_kt_ev(age_yr, birth=1.0):
    """Surface kT (local, eV) against age for an ordinary star without added heat. A smooth curve through
    ~100 eV at 1e4 yr, ~60 eV at 5e5 yr and photon cooling after 1e6 yr (T ~ t^-1/2 ... faster). APPROXIMATE."""
    t = np.maximum(np.asarray(age_yr, float), 1); return birth * 150 * (t / 1e3)**-.12 / np.sqrt(1 + (t / 7e5)**1.4)


def dipole_temperature(tp, incl=0., az=0., ratio=.1):
    """Heat flows along the field: T^4 = Tp^4 (cos^2 Tb + ratio^4 sin^2 Tb), tan Tb = tan(theta)/2 (Greenstein-
    Hartke form, PRIOR). `ratio` is equator over pole temperature."""
    def f(th, ph):
        m = np.cos(th) * np.cos(incl) + np.sin(th) * np.sin(incl) * np.cos(ph - az); c2 = 4 * m * m / (1 + 3 * m * m)
        return tp * (c2 + ratio**4 * (1 - c2))**.25
    return f


def spots_map(base, spots, soft=.02):
    """Add round caps (colat, lon, radius, T) to a base temperature map, adding T^4 with a soft edge."""
    def f(th, ph):
        t4 = base(th, ph)**4 if callable(base) else base**4 + 0 * th
        for a, b, r, t in spots:
            d = np.arccos(np.clip(np.cos(th) * np.cos(a) + np.sin(th) * np.sin(a) * np.cos(ph - b), -1, 1))
            w = np.clip((r - d) / soft + .5, 0, 1); t4 = t4 * (1 - w) + t**4 * w
        return t4**.25
    return f


def polar_cap(R_cm, P): return np.arcsin(np.sqrt(2 * np.pi * R_cm / (C * P)))


def atmosphere_beam(mu): return .42822 + .92236 * mu - .085751 * mu * mu  # hydrogen-like limb darkening, normalised


def oblate_radius(colat, mass, req_km, freq):
    """R(theta)/R_eq from the published near-universal fit (AlGendy and Morsink 2014; coefficients PRIOR)."""
    x = rg(mass) / (req_km * 1e5); w2 = (2 * np.pi * freq)**2 * (req_km * 1e5)**3 / (G * MSUN * mass)
    return 1 + w2 * (-.788 + 1.030 * x) * np.cos(colat)**2
