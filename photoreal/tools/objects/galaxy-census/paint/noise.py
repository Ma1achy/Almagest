"""Seeded 3D gradient noise for the marches."""
import numpy as np
from numba import njit


@njit(inline="always")
def _h(i, j, k, s):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return h ^ (h >> 13)


@njit(inline="always")
def _g(h, x, y, z):
    h &= 15
    u = x if h < 8 else y
    v = y if h < 4 else (x if h == 12 or h == 14 else z)
    return (u if h & 1 == 0 else -u) + (v if h & 2 == 0 else -v)


@njit(fastmath=True)
def perlin(x, y, z, s):
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    x -= i
    y -= j
    z -= k
    u = x * x * x * (x * (x * 6 - 15) + 10)
    v = y * y * y * (y * (y * 6 - 15) + 10)
    w = z * z * z * (z * (z * 6 - 15) + 10)
    a = _g(_h(i, j, k, s), x, y, z) * (1 - u) + _g(_h(i + 1, j, k, s), x - 1, y, z) * u
    b = _g(_h(i, j + 1, k, s), x, y - 1, z) * (1 - u) + _g(_h(i + 1, j + 1, k, s), x - 1, y - 1, z) * u
    c = _g(_h(i, j, k + 1, s), x, y, z - 1) * (1 - u) + _g(_h(i + 1, j, k + 1, s), x - 1, y, z - 1) * u
    d = _g(_h(i, j + 1, k + 1, s), x, y - 1, z - 1) * (1 - u) + _g(_h(i + 1, j + 1, k + 1, s), x - 1, y - 1, z - 1) * u
    return ((a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w)


@njit(fastmath=True)
def fbm(x, y, z, s, octaves, gain):
    """Unit-variance fractal noise; `octaves` may be fractional for clean detail."""
    a, t, v = 1.0, 0.0, 0.0
    n = int(np.ceil(octaves))
    for o in range(n):
        w = a * min(1.0, octaves - o)
        t += w * perlin(x, y, z, s + o)
        v += a * a * 0.075
        x, y, z = (1.6 * y + 1.2 * z) + 7.1, (-1.6 * x + 0.72 * y - 0.96 * z) + 3.7, (-1.2 * x - 0.96 * y + 1.28 * z) + 1.3
        a *= gain
    return t / np.sqrt(v)


@njit(fastmath=True)
def ridge(x, y, z, s, octaves, gain):
    """Threads and sheets: 0..1, peaks where noise crosses zero."""
    a, t, v, c = 1.0, 0.0, 0.0, 1.0
    n = int(np.ceil(octaves))
    for o in range(n):
        p = 1 - min(1.0, abs(perlin(x, y, z, s + o)) * 2.2)
        p = p * p * c
        t += a * min(1.0, octaves - o) * p
        v += a
        c = min(1.0, p * 1.8)
        x, y, z = (1.6 * y + 1.2 * z) + 7.1, (-1.6 * x + 0.72 * y - 0.96 * z) + 3.7, (-1.2 * x - 0.96 * y + 1.28 * z) + 1.3
        a *= gain
    return t / v
