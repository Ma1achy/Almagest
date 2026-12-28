"""Deterministic fixtures shared with tests/unit/makers/cosmos/galaxy/physics/dust/gas/sampling/stats.ts.

`lcg` and `parity_map` are reproduced exactly in TypeScript: the parity
test compares the TS statistics with the values Python writes to
tests/unit/fixtures/ism-stats-parity.json. The exact fixtures for T0-ref
use numpy only.
"""
import numpy as np
from scipy.special import erfinv


class Lcg:
    """Numerical Recipes 32-bit LCG; uniform in [0, 1)."""

    def __init__(self, seed):
        self.x = seed & 0xFFFFFFFF

    def next(self):
        self.x = (1664525 * self.x + 1013904223) & 0xFFFFFFFF
        return self.x / 4294967296.0


def parity_map(nx=128, ny=64, waves=64, seed=7):
    """Plane waves with a power-law amplitude, exponentiated, plus three rims and a hole.

    Positive and non-Gaussian, so every statistic has work to do.
    """
    r = Lcg(seed)
    y, x = np.mgrid[0:ny, 0:nx].astype(np.float64)
    u = np.zeros((ny, nx))
    for _ in range(waves):
        kx = int(np.floor(r.next() * 25)) - 12
        ky = int(np.floor(r.next() * 13)) - 6
        ph = 2 * np.pi * r.next()
        k = np.hypot(kx, ky)
        if k == 0:
            continue
        u += k ** -1.3 * np.cos(2 * np.pi * (kx * x / nx + ky * y / ny) + ph)
    u = (u - u.mean()) / u.std()
    a = np.exp(0.9 * u)
    for _ in range(3):
        cx, cy, rad = 16 + r.next() * (nx - 32), 12 + r.next() * (ny - 24), 4 + r.next() * 6
        d = np.hypot(x - cx, y - cy)
        a = a * (0.25 + 0.75 * (1 - np.exp(-(d / rad) ** 4))) + 1.5 * np.exp(-((d - rad) / 1.2) ** 2)
    return a


def shell_bins(n):
    k = np.fft.fftfreq(n) * n
    K = np.hypot(*np.meshgrid(k, k))
    return np.floor(K + 0.5).astype(int)


def exact_power_field(n=256, beta=2.8, seed=1):
    """Gaussian field whose shell sums E(k) = k^-beta exactly, unit variance.

    Each shell's power is split equally among its modes, phases are those
    of real white noise, so Hermitian symmetry holds and E(k) is exact.
    """
    b = shell_bins(n)
    cnt = np.bincount(b.ravel())
    amp = np.zeros((n, n))
    ok = (b >= 1) & (b < n // 2)
    amp[ok] = np.sqrt(b[ok].astype(np.float64) ** -beta / cnt[b[ok]])
    ph = np.fft.fft2(np.random.default_rng(seed).standard_normal((n, n)))
    # The FFT of real noise is Hermitian and amp depends on |k| only, so
    # the inverse is real and every mode keeps its amplitude.
    f = np.real(np.fft.ifft2(amp * ph / np.abs(ph)))
    return f / f.std()


def tail_quantiles(m, sigma, s_t, alpha):
    """Quantiles (i + 0.5)/m of s: normal(0, sigma) below s_t, density ∝ exp(alpha s) above.

    The tail joins the normal continuously in density.
    """
    from scipy.stats import norm
    pc = norm.cdf(s_t / sigma)
    ft = norm.pdf(s_t / sigma) / sigma
    tail = ft / -alpha  # integral of ft exp(alpha (s - s_t)) above s_t
    z = pc + tail
    q = (np.arange(m) + 0.5) / m * z
    s = np.where(q < pc, sigma * np.sqrt(2) * erfinv(2 * np.minimum(q, pc) - 1),
                 s_t + np.log(np.maximum(1 - (q - pc) / tail, 1e-300)) / alpha)
    return s


def remap(field, values):
    """Give `field` the sorted `values` by rank (exact empirical PDF)."""
    out = np.empty(field.size)
    out[np.argsort(field.ravel(), kind='stable')] = np.sort(values)
    return out.reshape(field.shape)


def lognormal_cube(n=64, sigma_s=1.0, seed=3):
    """3D lognormal with exact quantiles, unit mean."""
    g = np.random.default_rng(seed).standard_normal((n, n, n))
    m = g.size
    s = sigma_s * np.sqrt(2) * erfinv(2 * (np.arange(m) + 0.5) / m - 1)
    rho = np.exp(remap(g, s))
    return rho / rho.mean()


def bubble_map(n=128, count=60, seed=2):
    """Gaussian ln N field with periodic cavities and compressed rims (T0-control).

    Phase randomisation keeps its spectrum and destroys the shells.
    """
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n].astype(np.float64)
    s = 0.4 * exact_power_field(n, 3.0, seed)
    for _ in range(count):
        cx, cy, u = rng.uniform(0, n, 3)
        r = 3 + 9 * u / n
        d = np.hypot((x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2)
        s += -1.2 * (d < 0.9 * r) + np.exp(-((d - r) / 1.0) ** 2)
    return np.exp(s)
