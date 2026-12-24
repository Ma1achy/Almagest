"""The surroundings drawn once into a stored sky, then looked up along the bent ray.

A map is six cube faces of (light in 3 bands, transmittance in 3 bands, light-weighted distance), made by
marching the real volumes from a centre O with the same marcher as the direct picture. Shells split
the distance: near shell composited over far. A lookup from a camera at O + s shifts the direction by
the stored distance (one fixed-point step), which removes the parallax error to first order.

Decision per ray, from the ray's own footprint on the sky (its smaller width): if that is below
`sharp` texels the map would show its texels, so the ray marches the real galaxy instead.
"""
import math
import numpy as np
from numba import njit, prange
import path as P
import scene as S

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})


@njit(**FM)
def face_dir(f, u, v):
    if f == 0: d = np.array([1.0, u, v])
    elif f == 1: d = np.array([-1.0, u, v])
    elif f == 2: d = np.array([u, 1.0, v])
    elif f == 3: d = np.array([u, -1.0, v])
    elif f == 4: d = np.array([u, v, 1.0])
    else: d = np.array([u, v, -1.0])
    return d / math.sqrt(1 + u * u + v * v)


@njit(**FM)
def to_face(d):
    a, b, c = abs(d[0]), abs(d[1]), abs(d[2])
    if a >= b and a >= c: return (0 if d[0] > 0 else 1), d[1] / a, d[2] / a
    if b >= c: return (2 if d[1] > 0 else 3), d[0] / b, d[2] / b
    return (4 if d[2] > 0 else 5), d[0] / c, d[1] / c


@njit(parallel=True, cache=True)
def bake(O, vols, N, r0, r1, faces, border, warp, Ecam, q):
    """Texels cover u,v in [-1,1] with `border` extra on each side so filters never cross a face edge.
    warp: texel coordinate is atan-spaced (equal angles). r0..r1: shell in scene units."""
    M = N + 2 * border
    out = np.zeros((6, M, M, 7), np.float32)
    W = S.weights(1 / Ecam)
    for fj in prange(6 * M):
        f, j = fj // M, fj % M
        if not faces[f]: continue
        I = np.empty(3); Tr = np.empty(3); cnt = np.zeros(3)
        for i in range(M):
            u = math.tan((2 * (i - border + 0.5) / N - 1) * math.pi / 4); v = math.tan((2 * (j - border + 0.5) / N - 1) * math.pi / 4)
            d = face_dir(f, u, v)
            m0 = m1 = 0.0
            for b in range(3): I[b] = 0.0; Tr[b] = 1.0
            # split in distance slices so a light-weighted distance comes out of the same march
            t = r0; k = 0
            g = 1.6
            while t < r1 and Tr[0] > 1e-3 and k < 40:
                t2 = min(max(t * g, r0 + 0.02 * (r1 - r0)), r1); a0 = I[1]; tr0 = Tr[1]
                S.march(O + d * t, d, t2 - t, vols, W, t, math.pi / 2 / N, I, Tr, cnt, q)
                w = (I[1] - a0) + 0.02 * (tr0 - Tr[1])
                m0 += w; m1 += w / (0.5 * (t + t2)); t = t2; k += 1
            for b in range(3): out[f, j, i, b] = I[b]; out[f, j, i, 3 + b] = Tr[b]
            out[f, j, i, 6] = m1 / m0 if m0 > 0 else 0.0       # mean inverse distance
    return out


@njit(**FM)
def fetch(m, N, border, d, o):
    """Cubic (Catmull-Rom) filter, 16 taps; hardware does the same in 5 to 9 bilinear fetches."""
    f, u, v = to_face(d)
    x = (math.atan(u) * 4 / math.pi + 1) * N / 2 - 0.5 + border; y = (math.atan(v) * 4 / math.pi + 1) * N / 2 - 0.5 + border
    i, j = int(math.floor(x)), int(math.floor(y))
    a, b = x - i, y - j
    for c in range(7): o[c] = 0.0
    for q in range(4):
        wy = _cr(b, q)
        for p in range(4):
            w = wy * _cr(a, p)
            t = m[f, j + q - 1, i + p - 1]
            for c in range(7): o[c] += w * t[c]
    for c in range(7): o[c] = max(o[c], 0.0)


@njit(**FM)
def _cr(t, k):
    if k == 0: return 0.5 * t * (-1 + t * (2 - t))
    if k == 1: return 0.5 * (2 + t * t * (-5 + 3 * t))
    if k == 2: return 0.5 * t * (1 + t * (4 - 3 * t))
    return 0.5 * t * t * (t - 1)


@njit(**FM)
def lookup(m, N, border, x, d, O, depth, o):
    """Light and transmittance seen from x along d. depth: use the stored distance for parallax."""
    e = d
    if depth:
        for _ in range(2):
            fetch(m, N, border, e, o)
            iR = o[6]
            s = (x - O) * iR
            sd = s[0] * d[0] + s[1] * d[1] + s[2] * d[2]
            e = P.nrm(d + s - d * sd * 0.0)
    fetch(m, N, border, e, o)


@njit(**FM)
def downsample(m, N, border):
    """Next coarser level (box); border kept by reusing edge texels."""
    n2 = N // 2; M2 = n2 + 2 * border
    o = np.zeros((6, M2, M2, 7), np.float32)
    M = N + 2 * border
    for f in range(6):
        for j in range(M2):
            for i in range(M2):
                x, y = min(max(2 * (i - border) + border, 0), M - 2), min(max(2 * (j - border) + border, 0), M - 2)
                for c in range(7):
                    o[f, j, i, c] = 0.25 * (m[f, y, x, c] + m[f, y, x + 1, c] + m[f, y + 1, x, c] + m[f, y + 1, x + 1, c])
    return o


@njit(parallel=True, cache=True)
def render(eye, B, p, w, h, L, T, vols, maps, Ns, border, O, depth, sharp, Ecam, opt, q, ntile):
    """Stored-sky picture. maps = list of levels (one shell). Returns image, class (0 map, 1 marched,
    2 captured), marched volume samples, a tile-use mask per level for the memory count, and the
    footprint (narrow, wide) of every ray in texels."""
    im = np.zeros((h, w, 3)); cl = np.zeros((h, w), np.int8); foot = np.zeros((h, w, 2)); cnts = np.zeros(h)
    nl = len(maps)
    used = np.zeros((nl, 6, 64, 64), np.uint8)
    W = S.weights(1 / Ecam)
    for y in prange(h):
        o = np.empty(7); o2 = np.empty(7); I = np.empty(3); Tr = np.empty(3); cnt = np.zeros(3)
        for x in range(w):
            st, a, d, _, _ = P.final(eye, S.pixel_dir(B, p, w, h, x + 0.5, y + 0.5), L, T, opt)
            if st: cl[y, x] = 2; continue
            _, _, dx, _, _ = P.final(eye, S.pixel_dir(B, p, w, h, x + 0.6, y + 0.5), L, T, opt)
            _, _, dy, _, _ = P.final(eye, S.pixel_dir(B, p, w, h, x + 0.5, y + 0.6), L, T, opt)
            gx, gy = (dx - d) * 10, (dy - d) * 10
            E = gx[0] ** 2 + gx[1] ** 2 + gx[2] ** 2; G = gy[0] ** 2 + gy[1] ** 2 + gy[2] ** 2
            F = gx[0] * gy[0] + gx[1] * gy[1] + gx[2] * gy[2]
            disc = math.sqrt(max((E - G) ** 2 / 4 + F * F, 0.0))
            big = math.sqrt((E + G) / 2 + disc); small = math.sqrt(max((E + G) / 2 - disc, 0.0))
            tex = math.pi / 2 / Ns[0]
            foot[y, x, 0] = small / tex; foot[y, x, 1] = big / tex
            if small < sharp * tex:
                for b in range(3): I[b] = 0.0; Tr[b] = 1.0
                S.march(a, d, 1e30, vols, W, 0.0, max(small, 1e-9), I, Tr, cnt, q)
                for b in range(3): im[y, x, b] = I[b]
                cl[y, x] = 1; continue
            # narrow side picks the level; samples along the wide side (anisotropic filter, up to 16)
            lod = min(max(math.log2(max(small / tex, big / tex / 16)), 0.0), nl - 1.0)
            l0 = int(lod); fr = lod - l0
            n = int(min(max(math.ceil(big / max(small, big / 16)), 1), 16))
            ax = gx * 1.0 if E >= G else gy * 1.0
            if disc > 0:
                th = 0.5 * math.atan2(2 * F, E - G); ax = gx * math.cos(th) + gy * math.sin(th)
            for k in range(n):
                e = P.nrm(d + ax * ((k + 0.5) / n - 0.5))
                for z in range(2):
                    wt = 1 - fr if z == 0 else fr
                    if wt == 0: continue
                    lv = min(l0 + z, nl - 1)
                    lookup(maps[lv], Ns[lv], border, a, e, O, depth, o)
                    f, u, v = to_face(e)
                    nt = max(Ns[lv] // ntile, 1)
                    used[lv, f, min(int((v * 0.5 + 0.5) * nt), 63), min(int((u * 0.5 + 0.5) * nt), 63)] = 1
                    for b in range(3): im[y, x, b] += o[b] * wt / n
        cnts[y] = cnt[0]
    return im, cl, cnts.sum(), used, foot


@njit(parallel=True, cache=True)
def direct(eye, B, p, w, h, ss, L, T, vols, Ecam, opt, q):
    """The same bent rays with the real galaxy marched: the truth for the picture above."""
    im = np.zeros((h, w, 3)); cnts = np.zeros(h)
    W = S.weights(1 / Ecam)
    for y in prange(h):
        I = np.empty(3); Tr = np.empty(3); cnt = np.zeros(3)
        for x in range(w):
            for k in range(ss * ss):
                st, a, d, _, _ = P.final(eye, S.pixel_dir(B, p, w, h, x + (k % ss + 0.5) / ss, y + (k // ss + 0.5) / ss), L, T, opt)
                if st: continue
                for b in range(3): I[b] = 0.0; Tr[b] = 1.0
                S.march(a, d, 1e30, vols, W, 0.0, p, I, Tr, cnt, q)
                for b in range(3): im[y, x, b] += I[b] / (ss * ss)
        cnts[y] = cnt[0]
    return im, cnts.sum()


class Sky:
    def __init__(s, O, vols, N, r0=0.0, r1=1e30, Ecam=1.0, faces=(1,) * 6, levels=5, q=1.0):
        s.O = np.asarray(O, float); s.border = 4; s.N = N
        far = max(np.linalg.norm(v[1:4] - s.O) + v[13] * v[16] for v in vols)
        s.maps = [bake(s.O, np.array(vols), N, r0, min(r1, far), np.array(faces), s.border, 1, Ecam, q)]
        s.Ns = [N]
        for _ in range(levels - 1):
            s.maps.append(downsample(s.maps[-1], s.Ns[-1], s.border)); s.Ns.append(s.Ns[-1] // 2)
    def picture(s, cam, lens, vols, depth=True, sharp=0.6, opt=P.FAST, q=1.0, Ecam=1.0, ntile=64):
        from numba.typed import List
        eye, B, p, w, h = cam
        L, T = lens.arrays()
        ml = List()
        for m in s.maps: ml.append(m)
        return render(eye, B, p, w, h, L, T, np.array(vols), ml, np.array(s.Ns), s.border, s.O, depth, sharp, Ecam, opt, q, ntile)
