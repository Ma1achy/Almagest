"""Solved flows -> one library piece for the engine's stored-flow primitive (src/photometric/volume/flow.ts).

  python3 bake.py OUT.flow LOBE_A.npz LOBE_B.npz [NAME]
  python3 bake.py OUT.flow front SNAPSHOT.npz

File: 'RFLW', u32 header length, header JSON, then a deflate stream: a bit per 8^3 block (has it anything), then the
filled blocks' codes for level 0, then the same for each coarser level. Four channels: three line strengths and own dust.

Code: 0 nothing, else 1 + 254 (1 + log10(v / full) / decades). The engine reads it linearly and decodes afterwards, which
interpolates the logarithm; the sum of light is therefore measured on exactly that reading, and every level is scaled to
the sum of level 0, so the light does not depend on the distance."""
import json, os, struct, sys, zlib
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'jets-2'))

LEVELS = 6    # level 5: a cell of 32, a texel of the march when the jet is 48 pixels long
BLOCK = 8
DECADES = 4.2  # of light kept below the brightest cell
HAZE = 10**-4.  # taken off every cell, in units of its line's brightest: a thin glow over the whole box would leave no block empty


def decode(c, decades): return np.where(c > 0, 10**((c - 1) * decades), 0).astype(np.float32)


def encode(v, full, decades):
    """v [channel][z][y][x] -> u8 codes. Below the last decade: nothing."""
    with np.errstate(divide='ignore'): q = 1 + np.log10(np.maximum(v, 0) / np.reshape(full, (-1, 1, 1, 1))) / decades
    return np.where(q > 0, np.clip(np.round(q * 255), 1, 255), 0).astype(np.uint8)


def total(code, decades):
    """Integral of what the engine reads (linear in the code, then decoded), two points an axis in every cell, in cells of this level."""
    out = []
    for c in code:
        c = c.astype(np.float32) / 255; s = 0.
        for k in range(8):
            q = c
            for ax in range(3): m = q.shape[ax]; q = .75 * q + .25 * np.take(q, np.clip(np.arange(m) + (1 if k >> ax & 1 else -1), 0, m - 1), ax)  # clamped at the faces, as the sampler does
            s += float(decode(q, decades).sum(dtype=np.float64))
        out.append(s / 8)
    return np.array(out)


def half(v): c, z, y, x = v.shape; return v.reshape(c, z // 2, 2, y // 2, 2, x // 2, 2).mean((2, 4, 6))


def levels(v, decades=DECADES, n=LEVELS):
    """Codes of every level and the sum of light of level 0 per channel."""
    full = v.max((1, 2, 3)) * 1.2; full[full == 0] = 1; out = [encode(v, full, decades)]; want = total(out[0], decades); a = v
    for l in range(1, n):
        a = half(a); g = np.ones(len(v))
        for _ in range(4):
            c = encode(a * g.reshape(-1, 1, 1, 1), full, decades); got = total(c, decades) * 8**l; g *= np.where(got > 0, want / np.maximum(got, 1e-30), 1)
        out.append(encode(a * g.reshape(-1, 1, 1, 1), full, decades))
    return out, full, want


def pack(codes):
    """Filled blocks of one level, each channel apart, as differences from the neighbour before: x, then y, then z."""
    codes = np.pad(codes, [(0, 0)] + [(0, -k % BLOCK) for k in codes.shape[1:]])  # coarse levels are padded to whole blocks, the loader trims them
    c, z, y, x = codes.shape; b = codes.reshape(c, z // BLOCK, BLOCK, y // BLOCK, BLOCK, x // BLOCK, BLOCK).transpose(1, 3, 5, 0, 2, 4, 6); full = b.any((3, 4, 5, 6)); b = b[full]
    d = b.copy(); d[..., 1:] = b[..., 1:] - b[..., :-1]; d[..., 1:, 0] = b[..., 1:, 0] - b[..., :-1, 0]; d[..., 1:, 0, 0] = b[..., 1:, 0, 0] - b[..., :-1, 0, 0]
    return np.packbits(full.ravel(), bitorder='little').tobytes() + d.transpose(1, 0, 2, 3, 4).tobytes(), full


def strings(v, n=64, seed=0):
    """The far view: n points (cells) with their share of each line. Weighted k-means, so the points carry the light's own centroid."""
    a = v[:3] / v[:3].sum((1, 2, 3), keepdims=True); k = 4; c, z, y, x = a.shape; w = a.reshape(c, z // k, k, y // k, k, x // k, k); s = w.sum((2, 4, 6)); g = [(np.arange(m) + .5) * k for m in (x // k, y // k, z // k)]
    # the centroid inside each group is kept too
    ax = (np.arange(x) + .5, np.arange(y) + .5, np.arange(z) + .5); t = a.sum(0); f = t.reshape(z // k, k, y // k, k, x // k, k)
    m = f.sum((1, 3, 5)); keep = m > m.sum() * 1e-7; P = []
    for i, q in enumerate(ax): sh = [1, 1, 1]; sh[2 - i] = -1; P.append((t * q.reshape(sh)).reshape(z // k, k, y // k, k, x // k, k).sum((1, 3, 5))[keep] / m[keep])
    P = np.stack(P, 1); m = m[keep]; S = s[:, keep].T; r = np.random.default_rng(seed); C = [P[np.argmax(m)]]; d = np.full(len(P), 1e30)
    for _ in range(n - 1): d = np.minimum(d, ((P - C[-1])**2).sum(1)); C.append(P[r.choice(len(P), p=(q := m**.6 * d) / q.sum())])
    C = np.array(C)
    for _ in range(25):
        L = np.argmin(((P[:, None] - C[None])**2).sum(2), 1); W = np.bincount(L, m, n); C = np.where(W[:, None] > 0, np.stack([np.bincount(L, m * P[:, i], n) for i in range(3)], 1) / np.maximum(W, 1e-30)[:, None], C)
    T = np.stack([np.bincount(L, S[:, i], n) for i in range(3)], 1); T /= T.sum(0) ; return np.concatenate([C, T], 1)[T.sum(1) > 0]


def write(path, v, meta, decades=DECADES):
    """v [4][z][y][x], light per volume and dust (tau_V a cell); sides multiples of 32."""
    cs, full, sums = levels(v, decades); body = b''; filled = []
    for c in cs: b, f = pack(c); body += b; filled.append(int(f.sum()))
    z = zlib.compressobj(9, zlib.DEFLATED, -15); data = z.compress(body) + z.flush(); share = [float(1 / s) if s > 0 else 0. for s in sums[:3]]
    head = dict(meta, dims=[v.shape[3], v.shape[2], v.shape[1]], levels=len(cs), decades=decades, filled=filled, share=share, dust=float(full[3]), points=np.round(strings(v), 6).tolist()); h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    open(path, 'wb').write(b'RFLW' + struct.pack('<I', len(h)) + h + data); return head, len(h) + 8 + len(data)


def lift(v, haze=HAZE):
    """Take the haze off softly (no edge where it ends). The light it held goes back to the rest when the piece is normalised."""
    f = haze * v[:3].max((1, 2, 3), keepdims=True); return np.concatenate([np.maximum(v[:3] - f, 0) * (v[:3] > 0), v[3:]])


def crop(v, star, keep=1e-5):
    """Smallest box that holds the light, sides multiples of 32. Returns it and the star's place in it."""
    m = v[:3] > v[:3].max((1, 2, 3), keepdims=True) * keep; out = []; at = []
    for ax, s in zip((3, 2, 1), star):
        q = np.nonzero(m.any(tuple(i for i in range(4) if i != ax)))[0]; lo, hi = q.min(), q.max() + 1; n = int(np.ceil((hi - lo) / 32) * 32); lo -= (n - (hi - lo)) // 2; out.append((lo, n)); at.append(float(s - lo))
    (x, nx), (y, ny), (z, nz) = out; w = np.zeros((4, nz, ny, nx), np.float32); g = [slice(max(0, a), min(a + n, m)) for (a, n), m in zip((out[2], out[1], out[0]), v.shape[1:])]; w[(slice(None),) + tuple(slice(s.start - a, s.stop - a) for s, (a, n) in zip(g, (out[2], out[1], out[0])))] = v[(slice(None),) + tuple(g)]; return w, at


def young_star(a, b, kappa=.06, rim=.3):
    """Two solved lobes joined at the star: light of three line groups per volume and own dust per cell."""
    import scenes
    A, B = [np.load(p) for p in (a, b)]; lobes = []; dx = float(A['dx']); assert abs(dx - float(B['dx'])) < 1e-6
    for side, s in enumerate((A, B)):
        L = scenes.lines(s['light'].astype(np.float32) * float(s['scale'])); ny, nx = L.shape[2:]; r = np.abs(np.arange(ny) + .5 - ny / 2) / (ny / 2); r = (r[:, None]**5 + r[None, :]**5)**.2
        # a wide lobe reaches the sides of the solver's box: let it end on a rounded, uneven surface, not on four planes
        edge = .97 - .13 * np.clip(1.1 + scenes.noise3((ny, ny, nx), 71 + side, slope=-5.5, kmin=2.2), 0, 2.4); f = np.clip((edge - r[..., None]) / rim + .35, 0, 1).astype(np.float32); f = f * f * (3 - 2 * f)
        e = np.clip((nx - np.arange(nx) - .5) / 24, 0, 1).astype(np.float32); d = kappa * dx * s['rho'].astype(np.float32) * (1 - np.clip(s['tr'].astype(np.float32), 0, 1)); x = np.arange(nx) + .5; R = np.hypot(np.arange(ny) + .5 - ny / 2, (np.arange(ny) + .5 - ny / 2)[:, None])
        # each lobe met its own cloud, so their outer gas does not match at the star: it ends softly before the plane they share, where the dense core hides it anyway. The beam itself goes on.
        ss = lambda t: np.clip(t, 0, 1)**2 * (3 - 2 * np.clip(t, 0, 1)); beam = 1 - ss((R - 7) / 8); near = np.maximum(beam[..., None], ss((x - 6) / 60)).astype(np.float32) * ss(x / 7).astype(np.float32)  # and the first cells are the inlet, not flow
        lobes.append(np.concatenate([L * f * e * near, (d * f * e)[None]]))
    v = np.concatenate([lobes[1][..., ::-1], lobes[0]], -1); return v, (lobes[1].shape[-1], v.shape[2] / 2, v.shape[1] / 2), dx


def front(path):
    """A jet's front alone (jets-2/views.py front): lines with the fine structure hung on the gas, ending softly before the box does. No star and no dust of its own."""
    import scenes, yso
    from detail import sharpen
    z = np.load(path); S = yso.load(path); L = sharpen(scenes.lines(S['light']), [z[k].astype(np.float32) for k in ('l0', 'l1', 'l2')], S['dx'], 1, size=1.1, amp=.9); nz, ny, nx = L.shape[1:]
    w = np.clip(np.arange(nx) / nx / .13, 0, 1)**2; e = [np.clip(np.minimum(np.arange(m) + .5, m - np.arange(m) - .5) / m / .1, 0, 1)**1.5 for m in (nz, ny)]; L = L * (w * e[0][:, None, None] * e[1][None, :, None]).astype(np.float32)
    return np.concatenate([L, 0 * L[:1]]), (nx / 2, ny / 2, nz / 2), S['dx']


if __name__ == '__main__':
    if sys.argv[2] == 'front':
        v, at, dx = front(sys.argv[3]); q = v[:3].sum((1, 2, 3)); v = lift(v); print('light taken off as haze', (1 - v[:3].sum((1, 2, 3)) / q).round(3)); w, at = crop(v, at)
        head, size = write(sys.argv[1], w, dict(name='jet-front', spectrum='shock', star=at, cellPc=dx * 100 / 206265, lines=(q / q.sum()).round(4).tolist())); print('box', head['dims'], 'line shares', head['lines'], 'file %.2f MB' % (size / 1e6), 'on the card %.1f MB' % (np.prod(head['dims']) * 4 * 8 / 7 / 1e6)); sys.exit()
    out, a, b = sys.argv[1:4]; name = sys.argv[4] if len(sys.argv) > 4 else 'young-star'; v, star, dx = young_star(a, b); q = v[:3].sum((1, 2, 3)); print('line shares', (q / q.sum()).round(3))
    v[3] = 0  # the parent cloud's dust is the engine's own; a second copy here would count it twice
    v = lift(v); print('light taken off as haze', (1 - v[:3].sum((1, 2, 3)) / q).round(3))
    w, at = crop(v, star); lost = 1 - w[:3].sum((1, 2, 3)) / q; head, size = write(out, w, dict(name=name, spectrum='shock', source=dict(lumLsun=.15, logAge=10., logZ=.2), star=at, cellPc=dx * 100 / 206265, lines=(q / q.sum()).round(4).tolist()))
    n = np.prod(head['dims']); print('box', head['dims'], 'star', at, 'lost by the crop', lost.round(5), 'blocks filled %.2f' % (head['filled'][0] / (n / 512)), 'file %.2f MB' % (size / 1e6), 'texture %.1f MB' % (n * 4 * 8 / 7 / 1e6), 'points', len(head['points']))
