"""Gas flow with magnetic field on a grid. The loops are in flow.cpp, built once with the system C++ compiler and called here.
Arrays are [variable][z][y][x], float32; variables RHO U V W P BX BY BZ PSI then scalars. Works in code units; `Units` gives the physical ones."""
import ctypes, hashlib, os, pathlib, platform, subprocess, tempfile
import numpy as np
RHO, U, V, W, P, BX, BY, BZ, PSI, TR, LOSS, L0, L1, L2 = range(14); YLD = L0  # YLD: share of shining gas, in radio scenes only
HERE = os.path.dirname(os.path.abspath(__file__)); I = ctypes.c_int64; F = ctypes.c_float; PF = ctypes.POINTER(F); PB = ctypes.POINTER(ctypes.c_uint8)


def build(name='flow'):
    src = os.path.join(HERE, name + '.cpp'); h = hashlib.sha1(pathlib.Path(src).read_bytes()).hexdigest()[:12]; d = os.path.join(tempfile.gettempdir(), 'almagest-jets-%d' % os.getuid()); os.makedirs(d, mode=0o700, exist_ok=True); so = os.path.join(d, name + h + '.so')
    if not os.path.exists(so):
        t = so + str(os.getpid()); subprocess.run([os.environ.get('CXX', 'c++'), '-O3', '-march=native', '-ffast-math', '-fopenmp-simd', *(['-mprefer-vector-width=512'] if platform.machine() == 'x86_64' else []), '-std=c++17', '-shared', '-fPIC', '-pthread', src, '-o', t], check=True); os.replace(t, so)
    return ctypes.CDLL(so)


class Src(ctypes.Structure): _fields_ = [(n, F) for n in 'Tu kc Tfl tmin gc grc cx cy cz loss0 reacc'.split()]


_lib = None
def lib():
    global _lib
    if _lib is None: _lib = build(); _lib.speed.restype = F
    return _lib


def ptr(a, t=PF): return None if a is None else a.ctypes.data_as(t)


class Flow:
    """bc: six faces x0 x1 y0 y1 z0 z1, 0 outflow only, 3 free both ways, 1 fixed plane (self.plane[face], [var][c][b]), 2 mirror."""
    def __init__(s, shape, ns=2, dx=1., gam=5 / 3, cfl=.32, quiet=None, threads=None, bc=(0,) * 6, vmax=1e9, rhomin=1e-6, pmin=1e-6):
        s.nz, s.ny, s.nx = shape; s.ns = ns; s.nv = 9 + ns; s.q = np.zeros((s.nv,) + tuple(shape), np.float32); s.q[RHO] = 1; s.q[P] = 1; s.dx, s.gam, s.cfl = dx, gam, cfl; s.bc = list(bc); s.plane = [None] * 6; s.t = 0.; s.n = 0
        s.shk = np.zeros(shape, np.uint8); s.quiet = quiet; s.act = np.ones(tuple((k + 15) // 16 for k in shape), np.uint8); s.threads = threads or os.cpu_count(); s.vmax, s.rhomin, s.pmin = vmax, rhomin, pmin; s.src = Src(Tfl=1, Tu=1); s.light = None; s.local = False; s.eps = 1e-3; s.keep = None  # keep: blocks never skipped, where gas enters

    def dt_max(s):
        c = lib().speed(I(s.nx), I(s.ny), I(s.nz), ptr(s.q), F(s.gam), s.threads, ptr(s.act, PB), F(-1. if s.quiet is None else s.quiet), F(s.eps)); s.ch = max(c, 1e-6)
        if s.keep is not None: s.act |= s.keep
        for p in s.plane:
            if p is not None: s.ch = max(s.ch, float(np.abs(p[U:W + 1]).max()) * 1.1)
        return s.cfl * s.dx / s.ch

    def step(s, dt=None, cmin=0.):
        m = s.dt_max(); s.ch = max(s.ch, cmin); m = min(m, s.cfl * s.dx / s.ch); dt = m if dt is None else min(dt, m); pl = (PF * 6)(*[ptr(p) if p is not None else PF() for p in s.plane]); bc = (ctypes.c_int * 6)(*s.bc)
        lib().step(I(s.nx), I(s.ny), I(s.nz), s.ns, ptr(s.q), F(dt), F(s.dx), F(s.ch), F(s.gam), F(s.rhomin), F(s.pmin), F(s.vmax), s.threads, bc, pl, ptr(s.act, PB) if s.quiet is not None else None, ptr(s.shk, PB), s.n)
        if s.local: lib().sources(I(s.nx), I(s.ny), I(s.nz), s.ns, ptr(s.q), F(dt), F(s.dx), F(s.gam), ctypes.byref(s.src), ptr(s.light), ptr(s.act, PB) if s.quiet is not None else None, s.threads)
        s.t += dt; s.n += 1; return dt

    def totals(s):
        q = s.q.astype(np.float64); k = .5 * q[RHO] * (q[U]**2 + q[V]**2 + q[W]**2); return q[RHO].sum(), (q[P] / (s.gam - 1) + k + .5 * (q[BX]**2 + q[BY]**2 + q[BZ]**2)).sum()

    def refine(s):
        """Twice the cells, same box: linear for the flow; used to let a coarse run grow finer detail in its last part."""
        q = s.q
        for ax in (1, 2, 3):
            a = np.moveaxis(q, ax, -1); d = np.zeros_like(a); l, r = a[..., 1:-1] - a[..., :-2], a[..., 2:] - a[..., 1:-1]; d[..., 1:-1] = np.where(l * r > 0, np.where(np.abs(l) < np.abs(r), l, r), 0); o = np.empty(a.shape[:-1] + (2 * a.shape[-1],), np.float32); o[..., ::2] = a - .25 * d; o[..., 1::2] = a + .25 * d; q = np.moveaxis(o, -1, ax)
        s.q = np.ascontiguousarray(q); s.nz, s.ny, s.nx = s.q.shape[1:]; s.dx /= 2; s.shk = np.zeros(s.q.shape[1:], np.uint8); s.act = np.ones(tuple((k + 15) // 16 for k in s.q.shape[1:]), np.uint8)
        s.keep = None if s.keep is None else np.ones_like(s.act) * 0
        if s.light is not None: s.light = np.zeros((3,) + s.q.shape[1:], np.float32)
