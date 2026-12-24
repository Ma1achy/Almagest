"""CGS constants, Planck law and the eye. Everything here is standard."""
import numpy as np

C = 2.99792458e10; G = 6.67430e-8; H = 6.62607015e-27; HBAR = H / (2 * np.pi)
KB = 1.380649e-16; SIGMA = 5.670374e-5; MP = 1.67262e-24; SIGMA_T = 6.6524587e-25
MSUN = 1.98841e33; LSUN = 3.828e33; RSUN = 6.957e10; PC = 3.0856776e18; AU = 1.495978707e13
YR = 3.15576e7; DAY = 86400.0; KEV = 1.602177e-9; EDD = 1.257e38  # erg/s per solar mass, hydrogen


def rg(m_sun):
    """Gravitational radius GM/c^2 in cm."""
    return G * MSUN * m_sun / C**2


def planck_nu(nu, t):
    """B_nu, erg/s/cm2/Hz/sr. Safe at t = 0 and for very hot or cold arguments."""
    nu, t = np.broadcast_arrays(np.asarray(nu, float), np.asarray(t, float))
    x = H * nu / (KB * np.where(t > 0, t, 1.0))
    out = 2 * H * nu**3 / C**2 / np.expm1(np.clip(x, 1e-12, 700))
    return np.where((t > 0) & (x < 700), out, 0.0)


def cie(um):
    """CIE 1931 colour matching, the published multi-lobe fit of Wyman, Sloan and Shirley (2013)."""
    w = np.asarray(um, float) * 1000
    g = lambda m, a, b: np.exp(-0.5 * ((w - m) * np.where(w < m, a, b))**2)
    x = 1.056 * g(599.8, .0264, .0323) + .362 * g(442.0, .0624, .0374) - .065 * g(501.1, .0490, .0382)
    y = .821 * g(568.8, .0213, .0247) + .286 * g(530.9, .0613, .0322)
    z = 1.217 * g(437.0, .0845, .0278) + .681 * g(459.0, .0385, .0725)
    return np.stack([x, y, z], -1)


WAVE = np.linspace(.38, .74, 37)  # um
_NU = C / (WAVE * 1e-4)
_W = cie(WAVE) * (_NU / WAVE)[:, None] * (WAVE[1] - WAVE[0]) * 683e-3  # -> cd/m2 from cgs
XYZ_RGB = np.array([[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]])


def xyz_of(i_nu):
    """XYZ in cd/m2 of I_nu sampled on WAVE (last axis)."""
    return np.asarray(i_nu) @ _W


_LT = np.linspace(2.7, 10, 1200)
_TAB = xyz_of(planck_nu(_NU, 10.0**_LT[:, None]))


def blackbody_xyz(t):
    """XYZ of a blackbody at t kelvin, from a table that is log-linear in t. t = 0 gives black."""
    t = np.asarray(t, float); l = np.log10(np.maximum(t, 1))
    f = np.clip((l - _LT[0]) / (_LT[1] - _LT[0]), 0, len(_LT) - 1.0001); i = f.astype(int); f = (f - i)[..., None]
    v = np.exp(np.log(_TAB[i] + 1e-300) * (1 - f) + np.log(_TAB[i + 1] + 1e-300) * f)
    return np.where((t > 500)[..., None], v, 0.0)


def rgb_of(xyz):
    """Linear sRGB. Out-of-gamut colours are moved toward grey at fixed luminance, never clipped per channel."""
    xyz = np.asarray(xyz, float); rgb = xyz @ XYZ_RGB.T; y = xyz[..., 1:2]
    lo = rgb.min(-1, keepdims=True); k = np.where(lo < 0, y / np.maximum(y - lo, 1e-300), 1.0)
    return np.maximum(y + (rgb - y) * k, 0)
