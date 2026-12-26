"""Reference formula for shells broken by a light gas pushing a heavy one (pulsar nebulae; wind bubbles once they speed up).

One net, connected by construction. Seeds scattered over directions make cells; each cell is the head of one light bubble.
  walls     between two cells hang inward from the skin (a curtain of gas), a little way everywhere and deeper toward the joints
  joints    where three cells meet a finger hangs deepest and is densest at its tip
  heads     each cell's skin bulges outward: thin, faint film
A second, smaller set of cells splits every big cell; its walls end on the big walls because a point only looks at small seeds
that belong to its own big cell. Nothing is drawn as a free line, so no thread can float loose.
Density is a function of (direction, radius, seed, age): evaluate it anywhere, no history. Exact where it says so; the shape
constants are fitted to the 3D runs (sim/runs.cpp pwn)."""
import numpy as np, numba as nb
def seeds(count, seed, spread=.55):
    """`count` directions, evenly spread then jittered by `spread` of their spacing."""
    r = np.random.default_rng(seed); i = np.arange(count) + .5; z = 1 - 2 * i / count; ph = i * 2.399963 + 6.28 * r.random(); p = np.c_[np.sqrt(1 - z * z) * np.cos(ph), np.sqrt(1 - z * z) * np.sin(ph), z]; p += r.standard_normal(p.shape) * spread * np.sqrt(4 * np.pi / count) * .6; p /= np.linalg.norm(p, axis=1)[:, None]; A = np.linalg.qr(r.standard_normal((3, 3)))[0]; return p @ A
def dirgrid(n):
    u = (np.arange(n) + .5) / n * 2 - 1; x, y = np.meshgrid(u, u); z = 1 - abs(x) - abs(y); a = np.where(z < 0, (1 - abs(y)) * np.where(x < 0, -1, 1), x); b = np.where(z < 0, (1 - abs(x)) * np.where(y < 0, -1, 1), y); d = np.stack([a, b, z], -1); return d / np.linalg.norm(d, axis=-1, keepdims=True)
def bend(d, seed, amp, waves):
    r = np.random.default_rng(seed + 991); o = d.copy()
    for m in range(6): k = r.standard_normal((3, 3)); k *= waves * (1 + .5 * m) / np.linalg.norm(k, axis=1)[:, None]; o = o + amp / (1 + .5 * m) * np.sin(d @ k.T + 6.28 * r.random(3))
    return o / np.linalg.norm(o, axis=-1, keepdims=True)
def cells(d, big, small, owner):
    """Exact: distance to the nearest wall and joint of the big net and of the small net inside each big cell (radians). KD trees here; the
    renderer looks at the 27 neighbouring grid cells instead and gets the same numbers."""
    from scipy.spatial import cKDTree
    f = d.reshape(-1, 3); dist, idx = cKDTree(big).query(f, 4)
    def walls(P, dist, idx):          # distance to the plane midway to each rival seed, along the sphere
        a = P[idx[:, :1]]; b = P[idx[:, 1:]]; g = b - a; return -np.einsum('nki,ni->nk', g, f) / np.maximum(np.linalg.norm(g, axis=2), 1e-9)
    w = np.sort(walls(big, dist, idx), 1); wall, joint = w[:, 0], np.hypot(w[:, 0], w[:, 1]); K = min(24, len(small)); ds, js = cKDTree(small).query(f, K); same = owner[js] == idx[:, :1]
    ds = np.where(same, ds, 9.); o = np.argsort(ds, 1)[:, :4]; js = np.take_along_axis(js, o, 1); ds = np.take_along_axis(ds, o, 1); v = walls(small, ds, js); v = np.where(ds[:, 1:] < 9, v, 9.); v = np.sort(v, 1); sw = np.where(ds[:, 0] < 9, v[:, 0], 9.); sj = np.minimum(np.hypot(sw, v[:, 1]), np.hypot(sw, wall)); s = d.shape[:-1]
    return wall.reshape(s), joint.reshape(s), sw.reshape(s), sj.reshape(s), idx[:, 0].reshape(s)
def net(d, seed, count=130, split=5, age=1.0, warp_amp=.06):
    """Per direction: outer skin, tip (lowest radius with cooled gas), wall and tip widths. Radii over the mean radius. age: ln(time / time the push began) / 7, 0..1.
    count: big cells over the whole sphere; split: small cells per big one."""
    B = seeds(count, seed); S = seeds(count * split, seed + 1, .7); from scipy.spatial import cKDTree; own = cKDTree(B).query(S)[1]; e = bend(d, seed, warp_amp, 5.); w, j, sw, sj, c = cells(e, B, S, own)
    a = np.sqrt(4 * np.pi / count); b = a / np.sqrt(split); g = np.clip(age, 0, 1); full = .34 * min(1., (1 - np.exp(-2.6 * g)) / .92)       # head-to-tip length over R (3D runs)
    r = np.random.default_rng(seed + 5); hh = (r.random(count) - .5)[c]
    skin = 1 + .40 * full * (1 - 2 * np.exp(-w / (.16 * a))) * (1 + .5 * hh) + .10 * full * (1 - 2 * np.exp(-np.minimum(sw, 1) / (.16 * b)))
    big = np.exp(-(j / (.13 * a)) ** 1.3); small = np.exp(-(sj / (.14 * b)) ** 1.3); hang = full * (.45 + .45 * big); hang2 = full * (.22 + .28 * small)
    return dict(skin=skin, wall=w, joint=j, swall=sw, sjoint=sj, tip=skin - hang, tip2=skin - hang2, a=a, b=b, full=full, big=big, small=small)
KEYS = ('skin', 'wall', 'tip', 'big', 'swall', 'tip2', 'small')
@nb.njit(inline='always', fastmath=True)
def rope(r, skin, tip, wall, joint, width, late):
    """One wall at radius r: a thin curtain from the skin inward, its gas gathered in a rope along the inner edge, thickest at the joints."""
    L = skin - tip; x = (skin - r) / (L if L > 1e-4 else 1e-4)
    if x < -.3 or x > 1.35 or wall > 5 * width: return 0.
    curtain = .16 * (1 / (1 + np.exp(-(1 - x) / .05))) * (1 / (1 + np.exp(-x / .05))); core = np.exp(-((x - .92) / .085) ** 2) * ((.75 - .55 * late) + 1.9 * joint); w = width * (.8 + .8 * joint * np.exp(-((x - .9) / .2) ** 2)); return np.exp(-.5 * (wall / w) ** 2) * (curtain + core)
@nb.njit(inline='always', fastmath=True)
def density(r, q, a, b, L, late):
    """Cooled gas (relative density) at radius r (over the mean radius); q: KEYS in one direction, a, b: big and small spacing, L: finger length."""
    return rope(r, q[0], q[2], q[1], q[3], .030 * a, late) + .55 * rope(r, q[0], q[5], q[4], q[6], .034 * b, late) + .07 * np.exp(-.5 * ((r - q[0]) / (.010 + .015 * L)) ** 2)
def maps(seed, n=1400, **k):
    """The seven numbers per direction on an n x n octahedral map. Everything else is a formula in radius."""
    N = net(dirgrid(n), seed, **k); return np.stack([np.minimum(N[x], 9.) for x in KEYS], -1).astype(np.float32), (N['a'], N['b'], N['full'], max(0., min(1., (k.get('age', 1.) - .5) / .5)))
@nb.njit(parallel=True, fastmath=True)
def picture(M, par, W, half, A, B, F, axis, stretch, steps=700):
    """Light (density squared) summed along each ray: rows of [low, high ions]. High ions: gas thinner than the ropes' cores."""
    n = M.shape[0]; out = np.zeros((W, W, 2), np.float32); ds = 2 * half / steps
    for j in nb.prange(W):
        q = np.empty(7)
        for i in range(W):
            u = ((i + .5) / W * 2 - 1) * half; v = (1 - (j + .5) / W * 2) * half
            for k in range(steps):
                t = -half + (k + .5) * ds; x = u * A[0] + v * B[0] + t * F[0]; y = u * A[1] + v * B[1] + t * F[1]; z = u * A[2] + v * B[2] + t * F[2]; s = (x * axis[0] + y * axis[1] + z * axis[2]) * (1 / stretch - 1); x += s * axis[0]; y += s * axis[1]; z += s * axis[2]; r = (x * x + y * y + z * z) ** .5
                if r < .5 or r > 1.32: continue
                c = 1 / (abs(x) + abs(y) + abs(z)); px, py = x * c, y * c
                if z < 0: px, py = (1 - abs(py)) * (1 if px >= 0 else -1), (1 - abs(px)) * (1 if py >= 0 else -1)
                gx = min(max((px + 1) / 2 * n - .5, 0.), n - 1.001); gy = min(max((py + 1) / 2 * n - .5, 0.), n - 1.001); i0, j0 = int(gx), int(gy); p, o = gx - i0, gy - j0
                for a in range(7): q[a] = (1 - o) * ((1 - p) * M[j0, i0, a] + p * M[j0, i0 + 1, a]) + o * ((1 - p) * M[j0 + 1, i0, a] + p * M[j0 + 1, i0 + 1, a])
                d = density(r, q, par[0], par[1], par[2], par[3]); hi = 1 / (1 + (d / .55) ** 2); out[j, i, 0] += d * d * (1 - hi) * ds; out[j, i, 1] += d * d * hi * ds
    return out
