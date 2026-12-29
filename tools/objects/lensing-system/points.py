"""Point stars as exact points: every image found, none baked or smeared.

A coarse mesh of rays is traced once. Each ray keeps only its last straight leg (x, d). A star at X
is seen where the leg's direction d equals the direction from x to X, so in each mesh triangle the
mismatch d - unit(X - x) is a small vector, and an image lies inside when the three mismatches
surround zero. Newton steps on the real path then place it, and the flux is
    F = L / (4 pi) * |d Omega_screen / d A_perp at the star|,
which contains distance, magnification and finite distances together (no thin-lens assumption).
A star's own disc caps the flux: near a caustic the mean over the disc is used.
"""
import math
import numpy as np
from numba import njit, prange
import path as P
from scene import pixel_dir

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})


@njit(parallel=True, cache=True)
def mesh(eye, B, p, w, h, step, L, T, opt, margin):
    nx = int(math.ceil((w + 2 * margin) / step)) + 1; ny = int(math.ceil((h + 2 * margin) / step)) + 1
    M = np.empty((ny, nx, 9))
    for j in prange(ny):
        for i in range(nx):
            px, py = i * step - margin, j * step - margin
            st, x, d, ns, E = P.final(eye, pixel_dir(B, p, w, h, px, py), L, T, opt)
            M[j, i, 0] = px; M[j, i, 1] = py; M[j, i, 2:5] = x; M[j, i, 5:8] = d; M[j, i, 8] = st
    return M


@njit(**FM)
def miss(x, d, X, e1, e2):
    """Perpendicular offset of the star from the leg, over its distance, in the star's sky plane."""
    r = X - x
    R = math.sqrt(r[0] ** 2 + r[1] ** 2 + r[2] ** 2)
    m = d - r / R
    c = d[0] * r[0] + d[1] * r[1] + d[2] * r[2]
    return m[0] * e1[0] + m[1] * e1[1] + m[2] * e1[2], m[0] * e2[0] + m[1] * e2[1] + m[2] * e2[2], c / R, R


@njit(**FM)
def images(eye, B, p, w, h, M, L, T, opt, X, rad, out):
    """Images of one star: rows (px, py, area gain dOmega/dA_perp, parity, energy). Returns count."""
    r = X - eye
    z = r / math.sqrt(r[0] ** 2 + r[1] ** 2 + r[2] ** 2)
    t = np.array([1.0, 0, 0]) if abs(z[0]) < 0.9 else np.array([0, 1.0, 0])
    e1 = P.nrm(np.cross(t, z)); e2 = np.cross(z, e1)
    n = 0
    ny, nx = M.shape[0], M.shape[1]
    row0 = np.empty((nx, 3)); row1 = np.empty((nx, 3))
    for j in range(ny):
        for i in range(nx):
            if M[j, i, 8] == 1: row1[i, 2] = -9
            else:
                a, b, c, R = miss(M[j, i, 2:5], M[j, i, 5:8], X, e1, e2)
                row1[i, 0] = a; row1[i, 1] = b; row1[i, 2] = c
        if j > 0:
            for i in range(nx - 1):
                for k in range(2):
                    if k == 0: A, C, D = row0[i], row0[i + 1], row1[i]
                    else: A, C, D = row1[i + 1], row1[i], row0[i + 1]
                    if A[2] < 0.5 and C[2] < 0.5 and D[2] < 0.5: continue
                    if min(A[2], C[2], D[2]) < -2: continue
                    s0 = A[0] * C[1] - A[1] * C[0]; s1 = C[0] * D[1] - C[1] * D[0]; s2 = D[0] * A[1] - D[1] * A[0]
                    if (s0 >= 0 and s1 >= 0 and s2 >= 0) or (s0 <= 0 and s1 <= 0 and s2 <= 0):
                        s = s0 + s1 + s2
                        if s == 0: continue
                        ax, ay = (i, j - 1) if k == 0 else (i + 1, j)
                        cx, cy = (i + 1, j - 1) if k == 0 else (i, j)
                        dx, dy = (i, j) if k == 0 else (i + 1, j - 1)
                        px = (M[ay, ax, 0] * s1 + M[cy, cx, 0] * s2 + M[dy, dx, 0] * s0) / s
                        py = (M[ay, ax, 1] * s1 + M[cy, cx, 1] * s2 + M[dy, dx, 1] * s0) / s
                        n = refine(eye, B, p, w, h, L, T, opt, X, e1, e2, px, py, rad, out, n)
        row0, row1 = row1, row0
    return n


@njit(**FM)
def refine(eye, B, p, w, h, L, T, opt, X, e1, e2, px, py, rad, out, n):
    q = 0.02
    for it in range(12):
        st, x, d, _, E = P.final(eye, pixel_dir(B, p, w, h, px, py), L, T, opt)
        if st != 0: return n
        a, b, c, R = miss(x, d, X, e1, e2)
        s1, xx, dx, _, _ = P.final(eye, pixel_dir(B, p, w, h, px + q, py), L, T, opt)
        s2, xy, dy, _, _ = P.final(eye, pixel_dir(B, p, w, h, px, py + q), L, T, opt)
        if s1 + s2 != 0: return n
        a1, b1, _, _ = miss(xx, dx, X, e1, e2); a2, b2, _, _ = miss(xy, dy, X, e1, e2)
        J00, J01, J10, J11 = (a1 - a) / q, (a2 - a) / q, (b1 - b) / q, (b2 - b) / q
        det = J00 * J11 - J01 * J10
        if det == 0: return n
        ux, uy = -(a * J11 - b * J01) / det, -(b * J00 - a * J10) / det
        l = math.hypot(ux, uy)
        k = min(1.0, 6.0 / l) if l > 0 else 1.0
        px += ux * k; py += uy * k
        if l < 1e-5: break
    if not (l <= 1e-2) or not (c > 0): return n
    for i in range(n):
        if (out[i, 0] - px) ** 2 + (out[i, 1] - py) ** 2 < 1e-4: return n
    if n >= out.shape[0]: return n
    cs = 1 / math.sqrt(1 + p * p * ((px - 0.5 * w) ** 2 + (py - 0.5 * h) ** 2))
    dom = p * p * cs ** 3                          # solid angle of a pixel
    c = max(c, 1e-3)
    out[n, 0] = px; out[n, 1] = py
    out[n, 2] = dom / (abs(det) / c * R * R)        # screen solid angle per area facing the ray
    out[n, 3] = 1 if det > 0 else -1; out[n, 4] = E
    return n + 1


@njit(parallel=True, cache=True)
def solve(eye, B, p, w, h, M, L, T, opt, stars, cap):
    """stars rows: x,y,z,L,T,radius. Returns (n, cap, 5) images and counts."""
    n = stars.shape[0]
    out = np.zeros((n, cap, 5)); c = np.zeros(n, np.int64)
    for i in prange(n):
        c[i] = images(eye, B, p, w, h, M, L, T, opt, stars[i, :3].copy(), stars[i, 5], out[i])
    return out, c


def extended_flux(cam, L, T, opt, X, rad, px, py, half, n):
    """Flux of the same star drawn as a small bright ball: ray count over a patch of n x n rays."""
    eye, B, p, w, h = cam
    return _ext(eye, B, p, w, h, L, T, opt, np.asarray(X, float), rad, px, py, half, n)


@njit(parallel=True, cache=True)
def _ext(eye, B, p, w, h, L, T, opt, X, rad, px, py, half, n):
    s = np.zeros(n)
    for j in prange(n):
        for i in range(n):
            u, v = px + half * (2 * (i + 0.5) / n - 1), py + half * (2 * (j + 0.5) / n - 1)
            st, x, d, _, _ = P.final(eye, pixel_dir(B, p, w, h, u, v), L, T, opt)
            if st: continue
            r = X - x; S = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]
            if S > 0 and r[0] ** 2 + r[1] ** 2 + r[2] ** 2 - S * S < rad * rad:
                s[j] += p * p / (1 + p * p * ((u - w / 2) ** 2 + (v - h / 2) ** 2)) ** 1.5
    return s.sum() * (2 * half / n) ** 2 / (math.pi * rad * rad)


def deposit(img, im, cnt, stars, planck, size=0.75, gain=1.0, g=1.0, halo=0.0):
    """Draw images through a pixel-integrated Gaussian of rms `size` px, plus a faint wide halo."""
    h, w, _ = img.shape
    for i in range(len(stars)):
        col = np.array([planck(stars[i, 4] * g, b) for b in range(3)])
        for k in range(cnt[i]):
            x, y, a = im[i, k, :3]
            F = gain * stars[i, 3] * a
            for s, f in ((size, 1 - halo), (size * 4, halo)):
                if f == 0: continue
                r = int(5 * s + 2)
                x0, x1 = max(int(x) - r, 0), min(int(x) + r + 1, w); y0, y1 = max(int(y) - r, 0), min(int(y) + r + 1, h)
                if x0 >= x1 or y0 >= y1: continue
                gx = np.exp(-0.5 * ((np.arange(x0, x1) + 0.5 - x) / s) ** 2); gy = np.exp(-0.5 * ((np.arange(y0, y1) + 0.5 - y) / s) ** 2)
                img[y0:y1, x0:x1] += (F * f / (2 * math.pi * s * s)) * (gy[:, None] * gx[None])[..., None] * col
    return img
