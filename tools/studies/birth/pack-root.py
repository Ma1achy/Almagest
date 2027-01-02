#!/usr/bin/env python3
"""The solved jet of cloud/planet-discs-3 (jet.gz of pack-jet.py) as a stored flow (makers/cosmos/jets/stored-flow.ts), the root of the flow of a young star.
Kept of light.py: the throat, .35 as wide at the star and as wide as solved some 80 au out, and no light within 3 au. OURS: past 300 au the light falls by e in 150 au and ends softly at 600 au,
at the level of the long flow there; a thirtieth of the dimmest slice within 90 au is taken off, so that the gas about the jet has a soft edge. Run: python3 pack-root.py JET.GZ OUT.FLOW"""
import gzip, json, sys, zlib, numpy as np
UNIT, NEAR, THROAT, WHOLE, FALL, END, DECADES, LEVELS = 10.0, 80.0, .35, 300.0, 150.0, 600.0, 7.0, 5
raw = gzip.open(sys.argv[1]).read(); nx, ny, nz = (int(n) for n in np.frombuffer(raw, '<f8', 3)); dx = np.frombuffer(raw, '<f8', 4)[3] * UNIT
V = (np.frombuffer(raw, 'u1', offset=32 + 8 * nx).reshape(nz, ny, nx, 3) / 255.).astype('f4')**4; cut = int(nx / 2 - END / dx + .5); V = V[:, :, cut:nx - cut]; nx = V.shape[2]; x = (np.arange(nx) + .5 - nx / 2) * dx; far = np.abs(x)
def squeezed(slab, s):
    def line(a, n):
        at = (np.arange(n) + .5 - n / 2) / s + n / 2 - .5; i = np.floor(at).astype(int); f = (at - i).reshape(-1, *[1] * (a.ndim - 1)).astype('f4'); ok = ((i >= 0) & (i < n - 1)).reshape(f.shape); i = i.clip(0, n - 2)
        return ok * ((1 - f) * a[i] + f * a[i + 1]) / s
    return line(line(slab, nz).transpose(1, 0, 2), ny).transpose(1, 0, 2)
out = np.empty_like(V); peak = V.max((0, 1, 3)); low = np.array([peak[max(k - 42, 0):k + 43].min() for k in range(nx)]) / 30; V = np.maximum(V - low[None, None, :, None], 0)
for k in range(nx):
    s = 1 - (1 - THROAT) * np.exp(-far[k] / NEAR); slab = squeezed(V[:, :, k], s); was, now = V[:, :, k].sum(), slab.sum()
    out[:, :, k] = slab * (was / now if now > 0 else 0) * min(far[k] / 3, 1) * np.exp(-max(far[k] - WHOLE, 0) / FALL) * (lambda e: 1 - e * e * (3 - 2 * e))(np.clip((far[k] - .75 * END) / (.25 * END), 0, 1))
inside = out[:, :, far < WHOLE].sum() / out.sum(); lines = out.sum((0, 1, 2)) / out.sum(); most = out.max((0, 1, 2)); print('within 300 au', inside, 'lines', lines)
most *= 4; code = lambda v: np.where(v > 0, np.rint(255 * (1 + np.log10(np.maximum(v / most, 1e-30)) / DECADES)), 0).clip(0, 255).astype('u1')
decode = lambda c: np.where(c > 0, 10**((c / 255. - 1) * DECADES), 0)
def read(c):
    """The light of a level as it is read, between the cells too; the codes are mixed there and not the light."""
    total = np.zeros(3)
    for o in range(8):
        w = c.astype('f4')
        for axis in range(3): w = .75 * w + .25 * np.take(w, (np.arange(w.shape[axis]) + (1 if o >> axis & 1 else -1)).clip(0, w.shape[axis] - 1), axis)
        total += decode(w).sum((0, 1, 2)) / 8
    return total * most
levels, v, whole = [], out, out.sum((0, 1, 2))
for l in range(LEVELS):
    k = np.ones(3)
    for _ in range(3): k *= whole / 8**l / read(code(v * k))
    levels.append(code(v * k)); print(l, v.shape, 'made brighter by', k.round(2))
    if l + 1 < LEVELS: n = [m // 2 for m in v.shape[:3]]; v = v[:2 * n[0], :2 * n[1], :2 * n[2]].reshape(n[0], 2, n[1], 2, n[2], 2, 3).mean((1, 3, 5))
body, filled = b'', []
for c in levels:
    Z, Y, X = c.shape[:3]; b = [-(-n // 8) for n in (Z, Y, X)]; full = np.zeros((b[0] * 8, b[1] * 8, b[2] * 8, 4), 'u1'); full[:Z, :Y, :X, :3] = c
    full = full.reshape(b[0], 8, b[1], 8, b[2], 8, 4).transpose(0, 2, 4, 1, 3, 5, 6).reshape(-1, 8, 8, 8, 4); on = full.any((1, 2, 3, 4)); filled.append(int(on.sum())); d = full[on].copy()
    first = d.copy(); d[:, :, :, 1:] = first[:, :, :, 1:] - first[:, :, :, :-1]; d[:, :, 1:, 0] = first[:, :, 1:, 0] - first[:, :, :-1, 0]; d[:, 1:, 0, 0] = first[:, 1:, 0, 0] - first[:, :-1, 0, 0]
    body += np.packbits(on, bitorder='little').tobytes() + b''.join(d[..., k].tobytes() for k in range(4))
head = json.dumps(dict(name='young-star-root', spectrum='shock', star=[nx / 2, ny / 2, nz / 2], cellPc=dx / 206264.806, lines=[round(float(n), 4) for n in lines], dims=[nx, ny, nz], levels=LEVELS, decades=DECADES,
  filled=filled, share=[float(n) for n in most / whole], dust=0, points=[]), separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
deflate = zlib.compressobj(9, zlib.DEFLATED, -15); packed = deflate.compress(body) + deflate.flush(); open(sys.argv[2], 'wb').write(b'RFLW' + len(head).to_bytes(4, 'little') + head + packed); print('bytes', len(packed), 'filled', filled)
