"""Pictures and maps over directions from the runs that fill an eighth of a sphere (mirrored here into a whole one)."""
import numpy as np, numba as nb, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from fields import load
@nb.njit(parallel=True, fastmath=True, cache=True)
def project(e, W, half, a, b, f, eighth):
    n = e.shape[0]; out = np.zeros((W, W), np.float32); ds = 1.0 / n; m = int(2 * half / ds); c = 0. if eighth else n / 2
    for j in nb.prange(W):
        for i in range(W):
            u = ((i + .5) / W * 2 - 1) * half; v = ((j + .5) / W * 2 - 1) * half; s = 0.
            for k in range(m):
                t = -half + (k + .5) * ds; x = u * a[0] + v * b[0] + t * f[0]; y = u * a[1] + v * b[1] + t * f[1]; z = u * a[2] + v * b[2] + t * f[2]
                if eighth: x, y, z = abs(x) * n - .5, abs(y) * n - .5, abs(z) * n - .5
                else: x, y, z = x * n / 2 + c - .5, y * n / 2 + c - .5, z * n / 2 + c - .5
                if x < 0: x = 0.
                if y < 0: y = 0.
                if z < 0: z = 0.
                i0, j0, k0 = int(x), int(y), int(z)
                if i0 >= n - 1 or j0 >= n - 1 or k0 >= n - 1: continue
                p, q, r = x - i0, y - j0, z - k0
                s += (1 - r) * ((1 - q) * ((1 - p) * e[k0, j0, i0] + p * e[k0, j0, i0 + 1]) + q * ((1 - p) * e[k0, j0 + 1, i0] + p * e[k0, j0 + 1, i0 + 1])) + r * ((1 - q) * ((1 - p) * e[k0 + 1, j0, i0] + p * e[k0 + 1, j0, i0 + 1]) + q * ((1 - p) * e[k0 + 1, j0 + 1, i0] + p * e[k0 + 1, j0 + 1, i0 + 1]))
            out[j, i] = s * ds
    return out
def frame(seed): r = np.random.default_rng(seed); f = r.standard_normal(3); f /= np.linalg.norm(f); a = np.cross(f, [.3, .2, 1]); a /= np.linalg.norm(a); return a, np.cross(f, a), f
def picture(e, W=600, half=1., seed=3, eighth=True): a, b, f = frame(seed); return project(e.astype(np.float32), W, half, a, b, f, eighth)
@nb.njit(parallel=True, fastmath=True, cache=True)
def rays(q, m, eighth, rmax, steps):
    """q sampled along m x m directions of one eighth (equal-area grid: columns angle, rows cos) -> [m, m, steps]."""
    n = q.shape[0]; out = np.zeros((m, m, steps), np.float32)
    for j in nb.prange(m):
        for i in range(m):
            ph = (i + .5) / m * np.pi / 2; c = (j + .5) / m; s = np.sqrt(1 - c * c); d = (s * np.cos(ph), s * np.sin(ph), c)
            for k in range(steps):
                r = (k + .5) / steps * rmax * n; x, y, z = max(d[0] * r - .5, 0), max(d[1] * r - .5, 0), max(d[2] * r - .5, 0); i0, j0, k0 = int(x), int(y), int(z)
                if i0 >= n - 1 or j0 >= n - 1 or k0 >= n - 1: continue
                p, u, v = x - i0, y - j0, z - k0
                out[j, i, k] = (1 - v) * ((1 - u) * ((1 - p) * q[k0, j0, i0] + p * q[k0, j0, i0 + 1]) + u * ((1 - p) * q[k0, j0 + 1, i0] + p * q[k0, j0 + 1, i0 + 1])) + v * ((1 - u) * ((1 - p) * q[k0 + 1, j0, i0] + p * q[k0 + 1, j0, i0 + 1]) + u * ((1 - p) * q[k0 + 1, j0 + 1, i0] + p * q[k0 + 1, j0 + 1, i0 + 1]))
    return out
