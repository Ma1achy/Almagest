"""Views of a solved volume. `render` takes channels of light per cell and one of extinction, and gives linear pictures."""
import ctypes, os
import numpy as np
from flow import build, ptr, PB
I, F = ctypes.c_int64, ctypes.c_float
_l = None
def lib():
    global _l
    if _l is None: _l = build('march')
    return _l


def camera(eye, at, up, fov):
    """fov = full width in degrees. Everything in cells."""
    f = np.subtract(at, eye).astype(float); f /= np.linalg.norm(f); r = np.cross(f, up); r /= np.linalg.norm(r); u = np.cross(r, f); t = np.tan(np.radians(fov / 2)); return np.concatenate([eye, r * t, u * t, f]).astype(np.float32)


def flat(at, along, up, width, back=5000.):
    """Parallel rays: `along` is the direction of view, width the picture's width in cells. Returns (camera, half width)."""
    f = np.asarray(along, float) / np.linalg.norm(along); r = np.cross(f, up); r /= np.linalg.norm(r); u = np.cross(r, f); return np.concatenate([np.asarray(at) - back * f, r, u, f]).astype(np.float32), width / 2


def blocks(v, eps=0.):
    a = np.any(v > eps, -1); n = [(k + 7) // 8 for k in a.shape]; a = np.pad(a, [(0, m * 8 - k) for m, k in zip(n, a.shape)]); a = a.reshape(n[0], 8, n[1], 8, n[2], 8).any((1, 3, 5)); b = a.copy()
    for ax in range(3): b = b | np.roll(b, 1, ax) | np.roll(b, -1, ax)
    return np.ascontiguousarray(b.astype(np.uint8))


def render(vol, ext, cam, w=1600, h=900, spp=2, step=.6, cubic=False, half=0., mask=None):
    """vol [z][y][x][channels], last channel extinction. ext: factor on it for each channel. Returns [h][w][channels]; the last is the column."""
    n0 = vol.shape[3]; ext = list(ext)[:n0 - 1] + [0] * (8 - n0) + [0]
    if n0 < 8: vol = np.concatenate([vol[..., :-1], np.zeros(vol.shape[:3] + (8 - n0,), np.float32), vol[..., -1:]], -1)
    vol = np.ascontiguousarray(vol, np.float32); nz, ny, nx, nc = vol.shape; out = np.zeros((h, w, nc), np.float32); m = blocks(vol) if mask is None else mask
    lib().march(ptr(vol), I(nx), I(ny), I(nz), nc, ptr(m, PB), ptr(np.asarray(ext, np.float32)), ptr(cam), w, h, spp, F(step), int(cubic), ptr(out), os.cpu_count(), F(half)); return out if n0 == 8 else np.concatenate([out[..., :n0 - 1], out[..., 7:]], -1)


def column(rho, at, step=1.):
    rho = np.ascontiguousarray(rho, np.float32); o = np.zeros_like(rho); nz, ny, nx = rho.shape; lib().column(ptr(rho), I(nx), I(ny), I(nz), ptr(np.asarray(at, np.float32)), F(step), ptr(o), os.cpu_count()); return o
