"""The primordial field, and anything linear made from it, at any place and time.

The random numbers are those of tools/objects/early-universe/web.py: the same
hash, the same octave lattices (512 cMpc, 256, 128, ...), the same windows. The
galaxies there grow from delta = noise * sqrt(P(k)); here the same noise drives
the curvature R = noise * sqrt(P_R(k)), and every other linear quantity is
R times a transfer function S(k, time) from boltzmann.py. One seed, one universe.

Values depend only on noise within a fixed reach, so any box asked for in any
order gives the same numbers, and any observer sees a sky cut from one field.
EXACT to kernel truncation, spline interpolation (~1e-3) and the SVD cut.
"""
from __future__ import annotations
import os
from functools import lru_cache
import numpy as np
import scipy.fft as sf
from numba import njit, prange
import background as bg
import boltzmann as bz

TOP = 512.0
WORK = int(os.environ.get("EU_WORKERS", 4))


def spacing(band):
    return TOP / 2**band


def reach(band):
    """Kernel reach in cells: far enough to hold the sound horizon."""
    return max(28, int(np.ceil(230 / spacing(band))))


@njit(parallel=True, cache=True)
def white_noise(lo, n, band, seed):
    """Unit normal per cell; bit for bit the hash of early-universe/web.py."""
    out = np.empty((n[0], n[1], n[2]), np.float32)
    m1, m2 = np.uint64(0xBF58476D1CE4E5B9), np.uint64(0x94D049BB133111EB)
    s30, s27, s31, s11 = np.uint64(30), np.uint64(27), np.uint64(31), np.uint64(11)
    for i in prange(n[0]):
        for j in range(n[1]):
            for k in range(n[2]):
                h = np.uint64(seed) * np.uint64(0x9E3779B97F4A7C15) + np.uint64(band)
                for c in (lo[0] + i, lo[1] + j, lo[2] + k):
                    h = (h ^ np.uint64(c)) + np.uint64(0x9E3779B97F4A7C15)
                    h = (h ^ (h >> s30)) * m1
                    h = (h ^ (h >> s27)) * m2
                    h = h ^ (h >> s31)
                g = (h ^ (h >> s30)) * m1
                g = (g ^ (g >> s27)) * m2
                g = g ^ (g >> s31)
                u = (np.float64(h >> s11) + 0.5) / 9007199254740992.0
                v = np.float64(g >> s11) / 9007199254740992.0
                out[i, j, k] = np.sqrt(-2 * np.log(u)) * np.cos(2 * np.pi * v)
    return out


def window2(k, band):
    """Squared band window; the bands sum to one (as in web.py)."""
    u = np.log2(np.maximum(k, 1e-30) * 4 * spacing(band) / np.pi)
    a = np.clip(np.abs(u), 0, 1)
    w = np.cos(np.pi / 2 * a * a * a * (a * (6 * a - 15) + 10)) ** 2
    return np.where(u < 0, 1.0, w) if band == 0 else w


def curvature_amp(k, band):
    """Fourier amplitude that turns unit noise into R on this band."""
    k = np.maximum(k, 1e-12)
    return np.sqrt(2 * np.pi**2 / k**3 * bz.primordial(k) * window2(k, band) / spacing(band) ** 3)


@lru_cache(maxsize=64)
def _kernel_key(band, key):
    ks, s = _TABLES[key]
    h, R = spacing(band), reach(band)
    n = 2 * R + 2 if R > 40 else 4 * R
    n = sf.next_fast_len(max(n, 2 * R + 2), real=True)
    n += n % 2
    k1 = 2 * np.pi * np.fft.fftfreq(n, h)
    kz = 2 * np.pi * np.fft.rfftfreq(n, h)
    k = np.sqrt(k1[:, None, None] ** 2 + k1[None, :, None] ** 2 + kz[None, None] ** 2)
    # inverse of the cubic B-spline's own blur, so that spline taps return the field
    b = lambda q: 3 / (2 + np.cos(q * h))
    f = curvature_amp(k, band) * np.interp(np.log(np.maximum(k, 1e-12)), np.log(ks), s)
    f *= b(k1)[:, None, None] * b(k1)[None, :, None] * b(kz)[None, None]
    f[0, 0, 0] = 0
    g = np.fft.fftshift(sf.irfftn(f, (n, n, n), workers=WORK))
    c = n // 2
    r1 = np.arange(-R, R + 1)
    r = np.sqrt(r1[:, None, None] ** 2 + r1[None, :, None] ** 2 + r1[None, None] ** 2)
    t = np.clip((R - r) / (0.3 * R), 0, 1)
    s_ = slice(c - R, c + R + 1)
    return (g[s_, s_, s_] * t * t * (3 - 2 * t)).astype(np.float32)


_TABLES = {}


@lru_cache(maxsize=12)
def _kernel_fft(band, key, m):
    """Kept between tiles: the same kernels serve every tile of a band."""
    return sf.rfftn(_kernel_key(band, key), m, workers=WORK)


def volumes(lo, n, band, seed, tables):
    """Spline coefficients on cells [lo, lo+n) of `band`, one volume for each S(k)."""
    R = reach(band)
    w = white_noise(np.array([a - R for a in lo], np.int64), np.array([m + 2 * R for m in n], np.int64), band, seed)
    m = [sf.next_fast_len(s, real=True) for s in w.shape]
    fw = sf.rfftn(w, m, workers=WORK, overwrite_x=True)
    out = np.empty((len(tables), *n), np.float32)
    for c, (ks, s) in enumerate(tables):
        key = (s.tobytes(),)
        _TABLES[key] = (ks, s)
        fk = _kernel_fft(band, key, tuple(m))
        full = sf.irfftn(fw * fk, m, workers=WORK, overwrite_x=True)
        out[c] = full[tuple(slice(2 * R, 2 * R + a) for a in n)]
    return out


def split_time(ks, x, S, band, tol=4e-3, top=12):
    """S(k, x) ~ sum_c U_c(k) V_c(x) over the band. Returns U (c, k), V (c, x)."""
    amp = np.sqrt(window2(ks, band) * bz.primordial(ks) / 1e-9)
    wk = np.sqrt(np.gradient(np.log(ks))) * amp
    use = wk > 0
    wx = np.sqrt(np.abs(np.gradient(x)))
    A = S * wk[:, None] * wx[None]
    u, s, v = np.linalg.svd(A[use], full_matrices=False)
    e = np.sqrt(np.cumsum(s[::-1] ** 2)[::-1])
    r = min(top, max(1, int(np.sum(e > tol * e[0]))))
    # project rather than divide, so the k factors stay smooth outside the window
    V = v[:r] / wx
    U = np.zeros((r, len(ks)))
    U[:, use] = (u[:, :r] * s[:r]).T / wk[use]
    edge = np.where(use)[0]
    U[:, : edge[0]] = U[:, edge[0]][:, None]
    U[:, edge[-1] + 1:] = U[:, edge[-1]][:, None]
    return U, V


@njit(inline="always")
def bspline(f):
    a = 1 - f
    return a * a * a / 6, (4 - 6 * f * f + 3 * f * f * f) / 6, (4 - 6 * a * a + 3 * a * a * a) / 6, f * f * f / 6


@njit(inline="always", fastmath=True)
def tap(V, W, px, py, pz):
    """sum_c W[c] V[c] at a point in cells of the volume (needs two cells of margin)."""
    i, j, k = int(np.floor(px)), int(np.floor(py)), int(np.floor(pz))
    X, Y, Z = bspline(px - i), bspline(py - j), bspline(pz - k)
    t = 0.0
    for c in range(V.shape[0]):
        q = 0.0
        for a in range(4):
            for b in range(4):
                v = V[c, i - 1 + a, j - 1 + b]
                q += X[a] * Y[b] * (Z[0] * v[k - 1] + Z[1] * v[k] + Z[2] * v[k + 1] + Z[3] * v[k + 2])
        t += W[c] * q
    return t


@njit(parallel=True, fastmath=True, cache=True)
def _gather(out, D, obs, r, W, V, lo, n, h, first, last):
    """Add the ray samples that fall in this tile. r even in distance; W (steps, comps)."""
    B = 256
    nb = (len(D) + B - 1) // B
    r0, dr = r[0], r[1] - r[0]
    for b in prange(nb):
        for p in range(b * B, min(len(D), (b + 1) * B)):
            t0, t1 = r[first], r[last - 1]
            for a in range(3):
                u, v = lo[a] * h - obs[a], (lo[a] + n[a]) * h - obs[a]
                d = D[p, a]
                if abs(d) < 1e-9:
                    if u > 1e-3 * h or v < -1e-3 * h:
                        t1 = -1.0
                    continue
                u, v = u / d, v / d
                if u > v:
                    u, v = v, u
                t0, t1 = max(t0, u), min(t1, v)
            if t1 < t0:
                continue
            s = 0.0
            for i in range(max(first, int((t0 - r0) / dr) - 1), min(last, int((t1 - r0) / dr) + 2)):
                g0 = (obs[0] + D[p, 0] * r[i]) / h
                g1 = (obs[1] + D[p, 1] * r[i]) / h
                g2 = (obs[2] + D[p, 2] * r[i]) / h
                # whole cells decide the owner, so a ray along a tile face belongs to exactly one tile
                if (lo[0] <= np.floor(g0) < lo[0] + n[0] and lo[1] <= np.floor(g1) < lo[1] + n[1]
                        and lo[2] <= np.floor(g2) < lo[2] + n[2]):
                    s += tap(V, W[i], g0 - lo[0] + 2, g1 - lo[1] + 2, g2 - lo[2] + 2)
            out[p] += s


def project(D, ks, x, S, bands, seed, obs=(0.0, 0.0, 0.0), z_range=(0, 1700), tile=112, tol=4e-3, say=None,
            step=0.5, dr=None, geometry=None):
    """Integral over x of S(k, x) R seen along unit vectors D from `obs`.

    dr: longest step, cMpc, set by how fast the source changes in time.
    geometry: optional weight of distance f(r) applied after the split in time."""
    D = np.ascontiguousarray(D, np.float64)
    obs = np.array(obs, float)
    out = np.zeros(len(D))
    chi = bg.ETA0 - np.interp(x, bg.X, bg.ETA)
    zx = np.expm1(-x)
    cen = D.mean(0)
    cen = cen / max(np.linalg.norm(cen), 1e-9)
    cosr = (D @ cen).min()                       # the cone the rays fill
    ang = np.arccos(np.clip(cosr, -1, 1))
    for band in bands:
        h = spacing(band)
        zr = z_range(band) if callable(z_range) else z_range
        m = (zx >= zr[0]) & (zx <= zr[1])
        xs, Ss, cs = x[m], S[:, m], chi[m]
        U, V = split_time(ks, xs, Ss, band, tol)
        n_r = int(np.ceil((cs[0] - cs[-1]) / min(step * h, dr or 1e9))) + 2
        r = np.linspace(max(cs[-1], 1.0), cs[0], max(n_r, 24))
        xr = np.interp(r, cs[::-1], xs[::-1])
        # Simpson-like weights are not needed: sources vanish smoothly at both ends
        w = (r[1] - r[0]) * bg.hub(xr)            # dx = aH d(eta)
        w[0] *= 0.5
        w[-1] *= 0.5
        if geometry is not None:
            w = w * geometry(r)
        W = np.stack([np.interp(xr, xs, v) for v in V], 1) * w[:, None]
        L = tile * h
        a = [int(np.floor((obs[c] - r[-1]) / L)) for c in range(3)]
        b = [int(np.floor((obs[c] + r[-1]) / L)) for c in range(3)]
        todo = []
        for i in range(a[0], b[0] + 1):
            for j in range(a[1], b[1] + 1):
                for k in range(a[2], b[2] + 1):
                    c0 = np.array([i, j, k]) * L - obs
                    near = np.linalg.norm(np.clip(0, c0, c0 + L))
                    far = np.linalg.norm(np.maximum(np.abs(c0), np.abs(c0 + L)))
                    if far < r[0] or near > r[-1]:
                        continue
                    mid = c0 + L / 2
                    dm = np.linalg.norm(mid)
                    rad = L * 0.8661
                    if dm > rad and ang < np.pi:
                        if np.arccos(np.clip(mid @ cen / dm, -1, 1)) - np.arcsin(rad / dm) > ang:
                            continue
                    todo.append((i, j, k))
        tabs = [(ks, u) for u in U]
        for q, t in enumerate(todo):
            lo = np.array(t, np.int64) * tile
            vol = volumes([v - 2 for v in lo], [tile + 5] * 3, band, seed, tabs)
            _gather(out, D, obs, r, W, vol, lo, np.array([tile] * 3), h, 0, len(r))
        if say:
            say(f"band {band} h {h:g} comps {len(U)} steps {len(r)} tiles {len(todo)}")
    return out
