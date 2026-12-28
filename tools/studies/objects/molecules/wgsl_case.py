"""Writes out/case.json: a small library, filter weights, queries and the answers of sheets.py for wgsl_check.mjs."""
import json, os
import numpy as np
import matter as m, solve as so, sheets as s, bands as bd
os.makedirs("out", exist_ok=True); ax = s.Axes(25, 19, rows=np.linspace(0, 12, 8), sig=np.sqrt(np.linspace(0, 6, 13))); AB = np.array([m.ORION[e] for e in m.EL]); src = s.Source(); L = s.library(src, ax, AB, spread=True)
W = bd.matrix(bd.SETS["narrow"], so.UM); on = np.flatnonzero(W.max(0) > 0); W, L = W[:, on], L[..., on]; ls = L.reshape(-1, len(on)).max(0); W = W * ls; q = np.sqrt(L / ls).astype(np.float16); P = q.astype(float) ** 2 @ W.T; scale = P.reshape(-1, 3).max(0)
n = len(on) + len(on) % 2; Q = np.zeros(q.shape[:-1] + (n,), np.float16); Q[..., :len(on)] = q; Q = np.transpose(Q, (3, 0, 2, 1, 4))            # z = spread, row; y = v; x = u
rng = np.random.default_rng(2); N = 4096; U, v, r, k = rng.uniform(-4.8, -.5, N), rng.uniform(.2, 5.8, N), rng.uniform(0, 7, N), rng.uniform(0, 6, N)
ref = s.read(P, (np.arange(8.), ax.u, ax.v, ax.sig ** 2), (r, U, v, k), "sqrt", True) * (10 ** (2 * v) * np.exp(k))[:, None]
json.dump(dict(dims=[25, 19, 8 * 13, len(on)], lines=np.frombuffer(Q.tobytes(), np.uint32).tolist(), weight=np.concatenate([W.T, 0 * W.T[:, :1]], 1).ravel().tolist(), scale=scale.tolist(), sheet=[ax.u[0], 0., 1 / (ax.u[1] - ax.u[0]), 1 / (ax.v[1] - ax.v[0]), 25, 19, 8, 13, *scale, 1, 2., 0, 0, 0],
               q=np.stack([U + v + s.LC, v, r, k], 1).ravel().tolist(), ref=ref.tolist()), open("out/case.json", "w")); print("lines with any weight", len(on), "library bytes", Q.nbytes, "palette bytes", 25 * 19 * 104 * 8)
