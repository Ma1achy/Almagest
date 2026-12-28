#!/usr/bin/env python3
"""Pack the solved jet of cloud/planet-discs-3 (light.py jet: both sides joined at the star) for the engine. Run in planet-discs-3 after `sh jetrun.sh`: PYTHONPATH=. python3 .../pack-jet.py
A file, gzip: 64-bit numbers nx, ny, nz, dx in units of the flow; for each slice along the axis the sum of its light; three bytes a cell, x fastest: light = (byte / 255)^4 of the most. Outer cells
whose light is all under 1e-7 of the most are left out."""
import gzip, pathlib
from light import *
v, q = jet(unit=1.0); v = v.astype(float) / v.max(); lit = v.max((0, 3)) > 1e-7; ny, nz = lit.shape; keep = max(int(np.abs(np.argwhere(lit) + .5 - ny / 2).max() + 1), 8); a, b = ny // 2 - keep, ny // 2 + keep; w = v[:, a:b, a:b]
B = np.rint(255 * w**.25).clip(0, 255).astype('u1'); back = (B / 255.)**4; nx, ny, nz = B.shape[:3]; print('cells', B.shape, 'of', v.shape, 'dx', q[0]); s = back.sum((1, 2, 3))
print('light kept', back.sum() / v.sum(), 'of each group', back.sum((0, 1, 2)) / v.sum((0, 1, 2)), 'worst slice of those over 1 % of the brightest', np.abs(s / v.sum((1, 2, 3)) - 1)[v.sum((1, 2, 3)) > .01 * v.sum((1, 2, 3)).max()].max())
# x fastest, then y, then z.
raw = np.array([nx, ny, nz, q[0]], '<f8').tobytes() + s.astype('<f8').tobytes() + B.transpose(2, 1, 0, 3).tobytes(); out = pathlib.Path(__file__).resolve().parents[3] / 'src/kinds/cosmos/planet-forming-disc/flow/jet.gz'; out.write_bytes(gzip.compress(raw, 9, mtime=0)); print(len(raw), out.stat().st_size)
