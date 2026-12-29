#!/usr/bin/env python3
"""One place inside a gas giant, for src/deep: what its old maker (cloud/giant-descent) reads of the planet there, gas, haze, decks and the weather's pages, in one small file.
deep-site.py GIANT-DESCENT SITE OUT     SITE: wake, tower, gold, blue or furnace of its stills.py. Needs numpy, scipy and that maker's own files."""
import json, pathlib, struct, sys, zlib
import numpy as np
from scipy.ndimage import map_coordinates
old = pathlib.Path(sys.argv[1]).resolve(); sys.path[:0] = [str(old)] + [str(old.parent / k) for k in ('planet-atmospheres', 'planet-giants', 'ringed-giants')]
import scene as S, model as M, stills as ST
world, lon, lat = ST.SITE[sys.argv[2]]
# What the maker hands its core, taken where it does so; nothing is built.
got = {}
class Core:
    def __getattr__(s, n): return getattr(s.lib, n)
class Stop(Exception): pass
lib = S._L; keep = {}
import ctypes as C
def read(p, n, t=np.float32): return np.ctypeslib.as_array(C.cast(p, C.POINTER(C.c_float if t is np.float32 else C.c_double)), (n,)).copy()
class Take(Core):
    lib = lib
    def scene_new(s, h, e, bolt, nr, rows, nd, dk, sp, nring, rr, rt):
        got.update(h=read(h, 15, np.float64), e=read(e, 8), bolt=read(bolt, 8), rows=read(rows, nr * 50), decks=read(dk, nd * 6), sp=read(sp, 72), ring=np.concatenate([read(rr, 2, np.float64).astype('f4'), read(rt, nring)]) if nring else np.zeros(0, 'f4'), nr=nr, nd=nd, nring=nring); return 1
    def scene_level(s, h, n, cell, nz, zs, page, ln, lnz, lzs): got.setdefault('levels', []).append((n, cell)); return 0
    def scene_light(s, h, r): return 0.
    def scene_free(s, h): pass
S._L = Take(); s = S.Scene(world, lon, lat, sun=(25, 100), blocks=S.NEAR, verbose=False); u = s.u; parts = []; pages = []
def packed(a, bits):
    """A page, its eight numbers each between its own least and most, along rows as steps from the last."""
    n = a.shape[0]; lo, hi = a.min((0, 1)), a.max((0, 1)); q = np.round((a - lo) / np.maximum(hi - lo, 1e-9) * (2**bits - 1)).astype('<u2' if bits > 8 else 'u1').transpose(2, 0, 1); d = np.diff(q, axis=2, prepend=q.dtype.type(0)); b = d.tobytes()
    if bits > 8: b = np.frombuffer(b, 'u1').reshape(-1, 2).T.tobytes()
    pages.append(dict(n=n, bits=bits, lo=lo.astype(float).round(7).tolist(), hi=hi.astype(float).round(7).tolist())); parts.append(b)
for (n, cell, *_), p, step, bits in zip(S.NEAR, s.pg, (8, 2, 1, 1), (12, 11, 8, 8)):
    if step > 1:      # smoother than its cells (scene.py, page): fewer places say it all
        c = (np.arange(n // step) + .5) * step - .5; p = np.stack([map_coordinates(p[..., k].astype(float), np.meshgrid(c, c, indexing='ij'), order=3, mode='nearest') for k in range(8)], -1)
    packed(p, bits); pages[-1].update(step=step, cells=n, cell=cell)
num = np.concatenate([got[k].astype('f4') for k in ('e', 'bolt', 'rows', 'decks', 'sp', 'ring')])
# The gas changes slowly from row to row: floats, their bytes side by side.
parts.insert(0, np.frombuffer(num.tobytes(), 'u1').reshape(-1, 4).T.tobytes()); h = got['h']
head = json.dumps(dict(world=world, lon=lon, lat=lat, u=h[0], radiusKm=h[1], storm=int(h[2]), seed=int(h[3]), hazeG=h[4], z0=h[5], dz=h[6], zb=h[7], zt=h[8], pole=s.pole.tolist(), top=s.top, deep=s.deep, rows=got['nr'], decks=got['nd'], ring=got['nring'], numbers=len(num), pages=pages, lam=S.LAM.tolist())).encode()
z = zlib.compressobj(9, zlib.DEFLATED, -15); body = z.compress(b''.join(parts)) + z.flush(); out = pathlib.Path(sys.argv[3]); out.write_bytes(b'deep' + struct.pack('<I', len(head)) + head + body); print(out, round(out.stat().st_size / 1e6, 2), 'MB', [len(p) for p in parts])
