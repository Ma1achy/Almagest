"""One sheet of clumpy ionised gas: every pixel exact, then seen by samples 32 pixels wide with three rules. Writes out/clumps.npz."""
import numpy as np
import matter as m, solve as so, sheets as s, bands as bd, scene as S
W, H, B = 1024, 576, 32; px = 1.2 / W
L, _ = S.gas(.0, W, H, px, .1, .1, 8); _, t = S.gas(.31, W, H, px * 1.7, .1, .1, 8)
d = t - t.mean(); d = d / d.std() * 1.5; n = 260 * np.exp(d - 1.125); y, x = np.mgrid[:H, :W] * px; phi = S.Q0 / (4 * np.pi * ((x + .55) ** 2 + (y + .4) ** 2) * S.PC ** 2); row = np.full(n.shape, 4.)
AB = S.AB; src = S.SRC; w = np.concatenate([bd.matrix(bd.SETS["narrow"], so.UM), bd.matrix(bd.SETS["miri"], so.UM)]).T
ex = so.nebula(phi.ravel().copy(), n.ravel().copy(), row.ravel().copy(), src.G, src.Q, AB, so.NL)[0] @ w
blk = lambda a: a.reshape(H // B, B, W // B, B, -1).mean((1, 3))
nb, pb = blk(n)[..., 0], blk(phi)[..., 0]; s2 = np.log(np.maximum(blk(n * n)[..., 0] / nb ** 2, 1)); truth = blk(ex)
f = lambda n_, p_: s.exact(src, np.log10(p_ / n_ / m.C), np.log10(n_), 4., AB)[0] @ w
mean = f(nb, pb) * (nb ** 2)[..., None]; fac = mean * np.exp(s2)[..., None]; ax = s.Axes(25, 19, rows=(3., 4., 5.), sig=np.sqrt(np.linspace(0, 6, 13))); P = s.library(src, ax, AB, spread=True) @ w
spread = s.read(P, (ax.rows, ax.u, ax.v, ax.sig ** 2), (np.full(nb.shape, 4.).ravel(), np.log10(pb / nb / m.C).ravel(), np.log10(nb).ravel(), s2.ravel()), "sqrt", True).reshape(truth.shape) * (nb ** 2 * np.exp(s2))[..., None]
np.savez_compressed("out/clumps.npz", exact=ex.reshape(H, W, 6).astype(np.float32), truth=truth, mean=mean, factor=fac, spread=spread, s2=s2)
for k, v in (("mean density", mean), ("clumping factor", fac), ("spread axis", spread)): print(k, "total light / truth by band", (v.sum((0, 1)) / truth.sum((0, 1))).round(3), "median error per block", np.median(np.abs(v / truth - 1), (0, 1)).round(3))
print("s", np.sqrt(np.percentile(s2, [5, 50, 95])))
