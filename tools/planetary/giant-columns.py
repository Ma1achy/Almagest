#!/usr/bin/env python3
"""Light of the solved columns of giants for the engine: src/photometric/body/giants/maps/columns.bin (columns.ts reads it).
  giant-columns.py light OLD OUT kind [kind ...]   OLD: a checkout of photoreal/tools/objects of cloud/ringed-giants, its columns solved (solve.sh there, about 7 minutes on four cores)
  giant-columns.py pack OUT FILE kind [kind ...]   sums of products, 16 bits a number
The light is that of globe.py `light` there, before it is summed to X, Y, Z, on 80 by 32 places of the disc."""
import json, sys, numpy as np
from pathlib import Path
NU, NV = 80, 32
def light(old, out, kinds):
    sys.path.insert(0, str(Path(old) / 'ringed-giants')); import globe as G; C = G.C
    u, v = np.meshgrid(np.sin(np.linspace(-np.pi / 2, np.pi / 2, NU)), np.sin(np.linspace(0, np.pi / 2, NV))); r = np.hypot(u, v); k = np.minimum(1, .988 / np.maximum(r, 1e-9)); u, v = u * k, v * k; z = np.sqrt(np.maximum(1 - u * u - v * v, 0))
    for kind in kinds:
        _, D, Y = C.MAKE[kind]; R = np.empty((len(G.LAM), len(G.PHASES), len(D), len(Y), NV, NU), np.float32)
        for i in range(len(D)):
            for j in range(len(Y)):
                for l, lam in enumerate(G.LAM):
                    q = C.sky(kind, i, j, lam); o = np.stack([u * q.r[0], v * q.r[0], np.full(u.shape, 3 * q.r[-1])], -1).reshape(-1, 3)
                    for a, ph in enumerate(np.radians(G.PHASES)): s = np.array([np.sin(ph), 0., np.cos(ph)]); R[l, a, i, j] = np.minimum(np.maximum(np.pi / q.E * q.radiance(o, np.array([0., 0., -1.]), s)[0].reshape(u.shape), 0) / C.soft(u * s[0] + z * s[2]), 8.)
        np.save(f'{out}/lam-{kind}.npy', R); print(kind, R.shape, flush=True)
def pack(out, file, kinds, r=6):
    """For each angle between star and eye `r` terms, those that keep the light itself nearest: what falls on the disc is `soft` times these numbers."""
    PHASES = np.radians([0., 6, 16, 30, 48, 66, 84, 102, 120, 135, 150, 162, 171, 177, 180]); u, v = np.meshgrid(np.sin(np.linspace(-np.pi / 2, np.pi / 2, NU)), np.sin(np.linspace(0, np.pi / 2, NV))); q = np.hypot(u, v); k = np.minimum(1, .988 / np.maximum(q, 1e-9)); u, v = u * k, v * k; z = np.sqrt(np.maximum(1 - u * u - v * v, 0))
    head, data, at = {}, [], 0
    for kind in kinds:
        R = np.load(f'{out}/lam-{kind}.npy').astype(float); sa, sb, far, mean = [], [], 0., 0.; first = at
        for p, ph in enumerate(PHASES):
            A = R[:, p].reshape(-1, NU * NV); soft = (.025 * np.logaddexp(0, (u * np.sin(ph) + z * np.cos(ph)) / .025)).ravel(); W = soft + .01; U, S, V = np.linalg.svd(A * W, full_matrices=False); n = min(r, len(S)); l, m = np.zeros((len(A), r)), np.zeros((r, NU * NV)); l[:, :n] = U[:, :n] * S[:n]; m[:n] = V[:n] / W
            a, b = np.maximum(np.abs(l).max(0), 1e-30), np.maximum(np.abs(m).max(1), 1e-30); L, M = np.round(l / a * 32767).astype('<i2'), np.round(m / b[:, None] * 32767).astype('<i2'); sa += [float(f'{x:.7g}') for x in a]; sb += [float(f'{x:.7g}') for x in b]; data += [L.ravel(), M.ravel()]; at += L.size + M.size
            far = max(far, np.abs(((L / 32767 * a) @ (M / 32767 * b[:, None]) - A) * soft).max())
        head[kind] = dict(rank=r, depths=R.shape[2], dyes=R.shape[3], at=first, left=sa, right=sb); print(kind, 'light is nowhere farther off than', far.round(4), 'of a white face turned to the star')
    text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-(4 + len(text)) % 4)
    with open(file, 'wb') as f: f.write(np.uint32(len(text)).tobytes() + text + np.concatenate(data).tobytes())
    print(Path(file).stat().st_size, 'bytes')
if __name__ == '__main__': {'light': lambda a: light(a[0], a[1], a[2:]), 'pack': lambda a: pack(a[0], a[1], a[2:])}[sys.argv[1]](sys.argv[2:])
