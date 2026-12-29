"""Counts what a jet costs the march: the stepping rule of volume/flow.wgsl walked over the real block map and texels.

  python3 cost.py PIECE.flow [every=6]     operation counts, not timings
A march texel covers 2x2 pixels. `reads`: linear reads of the flow texture; `looks`: reads of the block map."""
import json, struct, sys, zlib
import numpy as np
STEP, FOOT, MAP_LEVEL, SMALL = 1.5, .5, 2., 75.  # flow.wgsl FL_STEP, FL_FOOT, FL_MAP_LEVEL, FL_SMALL


def read(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); d = np.frombuffer(zlib.decompress(b[8 + n:], -15), np.uint8); at = 0; L = []
    for l in range(h['levels']):
        nx, ny, nz = [k >> l for k in h['dims']]; bx, by, bz = [-(-k // 8) for k in (nx, ny, nz)]; m = bx * by * bz; k = -(-m // 8); full = np.unpackbits(d[at:at + k], bitorder='little')[:m].astype(bool); at += k; f = full.sum(); q = d[at:at + f * 2048].reshape(4, f, 8, 8, 8).copy(); at += f * 2048
        q[:, :, :, 0, 0] = np.cumsum(q[:, :, :, 0, 0], 2, dtype=np.uint8); q[:, :, :, :, 0] = np.cumsum(q[:, :, :, :, 0], 3, dtype=np.uint8); q = np.cumsum(q, 4, dtype=np.uint8)
        a = np.zeros((m, 8, 8, 8, 4), np.uint8); a[full] = q.transpose(1, 2, 3, 4, 0); L.append(a.reshape(bz, by, bx, 8, 8, 8, 4).transpose(0, 3, 1, 4, 2, 5, 6).reshape(bz * 8, by * 8, bx * 8, 4)[:nz, :ny, :nx])
    return h, L


def blockmap(a):
    """As flow.ts reach and clearance: distance in blocks to one a fine read can touch, and to a neighbour of a filled one."""
    z, y, x = [k // 8 for k in a.shape[:3]]; on = a.any(3); near = on.copy()
    for ax in range(3):
        n = near.copy()
        for s in (1, 2, 3): i = np.arange(near.shape[ax]); n |= np.take(near, np.maximum(i - s, 0), ax) | np.take(near, np.minimum(i + s, near.shape[ax] - 1), ax)
        near = n
    B = lambda m: m.reshape(z, 8, y, 8, x, 8).any((1, 3, 5))
    def dist(m):
        d = np.where(m, 0, 99)
        for _ in range(16):
            e = d.copy()
            for ax in range(3): i = np.arange(d.shape[ax]); e = np.minimum(e, np.minimum(np.take(e, np.maximum(i - 1, 0), ax), np.take(e, np.minimum(i + 1, d.shape[ax] - 1), ax)))
            d = np.minimum(d, e + 1)
        return np.minimum(d, 15)
    return dist(B(near)), np.maximum(dist(B(on)) - 1, 0)


def walk(h, maps, o, d, texel, every_block=False):
    """Rays o + d t in cells (d of length 1), a texel of the march `texel` cells wide. Reads and looks per ray."""
    N = np.array(h['dims'], float); inv = 1 / np.where(np.abs(d) < 1e-9, 1e-9, d); a, b = -o * inv, (N - o) * inv; t = np.minimum(a, b).max(1); e = np.maximum(a, b).min(1); reads, looks = np.zeros(len(o), int), np.zeros(len(o), int); small = np.clip(2 - N[0] / (texel * SMALL), 0, 1); lod = np.clip(np.log2(max(texel * (FOOT + (1.25 - FOOT) * small), 1)), 0, h['levels'] - 1); M = maps[0] if lod <= 1 else maps[1]; live = np.nonzero(e > t)[0]; hit = e > t
    while len(live):
        q = o[live] + d[live] * t[live, None]; step = np.full(len(live), STEP * (1 - .5 * small) * 2**lod); skip = np.zeros(len(live), bool)
        if lod <= MAP_LEVEL and not every_block:
            looks[live] += 1; b = np.clip((q // 8).astype(int), 0, (N / 8).astype(int) - 1); k = M[b[:, 2], b[:, 1], b[:, 0]]; skip = k > 0; face = np.where(d[live] > 0, b + k[:, None], b - k[:, None] + 1) * 8.; run = np.where(np.abs(d[live]) < 1e-9, 1e9, (face - q) * inv[live]).min(1); step = np.where(skip, np.maximum(run, 0) + .02, step)
        reads[live] += ~skip; t[live] += step; live = live[t[live] < e[live]]
    return reads, looks, hit


def view(h, along, up, px, w, hgt, every):
    """Parallel rays: the box `px` pixels long at the centre of a w x hgt screen. Returns origins, direction, texel size in cells and one weight."""
    f = np.array(along, float); f /= np.linalg.norm(f); r = np.cross(f, up); r /= np.linalg.norm(r); u = np.cross(r, f); cell = h['dims'][0] / px; X, Y = np.meshgrid(np.arange(1, w, 2 * every), np.arange(1, hgt, 2 * every)); X, Y = (X.ravel() - w / 2) * cell, (Y.ravel() - hgt / 2) * cell
    o = np.array(h['dims']) / 2 - 2000 * f + X[:, None] * r + Y[:, None] * u; return o, np.broadcast_to(f, o.shape), 2 * cell, every**2


if __name__ == '__main__':
    h, L = read(sys.argv[1]); o = dict(x.split('=') for x in sys.argv[2:]); E = int(o.get('every', 6)); maps = blockmap(L[0]); print('blocks a fine read can skip %.2f, a level-2 read %.2f' % ((maps[0] > 0).mean(), (maps[1] > 0).mean()))
    print('%-26s %9s %8s %8s %8s %8s %10s %10s' % ('view (3024x1890)', 'texels', 'mean', '95%', 'looks', 'no map', 'reads', 'bytes'))
    for name, px, every, n in (('filling the view', 2870, E, 1), ('300 px long', 300, 1, 1), ('thirty of 100 px', 100, 1, 30)):
        ray, d, texel, wt = view(h, (.25, 1, .3), (0, 0, 1), px, 3024, 1890, every); r, k, hit = walk(h, maps, ray, d, texel); r0 = walk(h, maps, ray, d, texel, True)[0]; m = hit.sum() * wt * n
        print('%-26s %9d %8.1f %8.0f %8.1f %8.1f %9.2fM %9.0fM' % (name, m, r[hit].mean(), np.percentile(r[hit], 95), k[hit].mean(), r0[hit].mean(), r[hit].sum() * wt * n / 1e6, r[hit].sum() * wt * n * 4 / 1e6))
