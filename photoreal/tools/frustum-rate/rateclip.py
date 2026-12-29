"""rateclip.py <capture> <n> <x,y,w,h> [truth kind] [extinction scale]: a rate map per 32x32 tile and depth layer, chosen from past ordinary moving frames, over a clip.
Each frame's layer light is carried to the next by the layer's distance and averaged; the contrast of coarse rays against their neighbours, in that history, sets the next frame's rate."""
import sys, json, numpy as np, study as S
from scipy import ndimage as ndi
v, n = sys.argv[1], int(sys.argv[2]); S.CROP = [int(a) for a in sys.argv[3].split(',')]; kind = sys.argv[4] if len(sys.argv) > 4 else 'exact'; so = float(sys.argv[5]) if len(sys.argv) > 5 else 1.
m = S.meta(v); R = np.array(m['radii']) * S.KPC; kx = np.array(m['camera'][0]['kext'][:3], 'f4') * so; kv = float(kx.mean()); cut = [0] + [int(np.argmin(abs(R - d))) + 1 for d in (1, 2.9, 8)] + [S.K]; n_l = 4; TILE = 32; ww, hh = S.CROP[2:]
mid = [.5] + [float(np.sqrt(R[cut[i] - 1] * R[cut[i + 1] - 1])) if cut[i + 1] < S.K else 1.5 * float(R[cut[i] - 1]) for i in range(1, 4)]
tile = lambda a: a.reshape(hh // TILE, TILE, ww // TILE, TILE).mean((1, 3))
spread = lambda c: S.resample(c.astype('f4'), (np.arange(hh) + .5) / TILE - .5, (np.arange(ww) + .5) / TILE - .5)
def light(g):
    """Per layer, its own detail only: light it sends plus smooth light from behind through its dust. Shadows of nearer dust slide at another speed and are drawn finer anyway, so they count only as a mean."""
    q = [None]; flat_ = lambda a: spread(tile(a))
    for i in range(1, n_l):
        near = S.compose(g, kx, 0, cut[i])[1]; e, t = S.compose(g, kx, cut[i], cut[i + 1]); far = S.compose(g, kx, cut[i + 1], S.K)[0].mean(-1) if i < n_l - 1 else np.zeros_like(near)
        q.append(flat_(np.exp(-kv * near)) * (e.mean(-1) + np.exp(-kv * t) * flat_(far)))
    return q
def contrast(c, b, lum): return 100 * tile(detail(c, b) ** 2) ** .5 / lum
def detail(c, b):
    p = c[b // 2::b, b // 2::b]; d = p - ndi.convolve(p, np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]]) / 4, mode='nearest'); return np.repeat(np.repeat(d, b, 0), b, 1)[:hh, :ww]
def carry(a, i, k):
    """Straight track, fixed aim: a layer slides by its parallax."""
    e0, e1, M, f = np.array(m['camera'][k]['eye']), np.array(m['camera'][k + 1]['eye']), np.array(m['camera'][k]['m']).reshape(3, 3), m['camera'][k]['focal'] / 2
    d = (e1 - e0) * S.UNIT if hasattr(S, 'UNIT') else (e1 - e0) * 4.7272727; right = d @ M[0]; up = d @ M[1]; return ndi.shift(a, (-up * f / mid[i], -right * f / mid[i]), order=1, mode='nearest')
def choose(q, old, lim):
    """Block size per tile, with a gap between raising and lowering the rate so tiles do not flip."""
    out = [None]
    for i in range(1, n_l):
        s = np.ones((hh // TILE, ww // TILE), int); keep = lambda b: 1.0 if old is None else np.where(old[i] >= b, 1.3, .77)
        s[q[i][2] < lim * keep(2)] = 2; s[(q[i][4] < lim * keep(4)) & (q[i][2] < lim * keep(2))] = 4; out.append(s)
    return out
def draw(g, size):
    a = S.compose(g, kx, 0, cut[1])
    for i in range(1, n_l):
        L = S.compose(g, kx, cut[i], cut[i + 1]); E, T = 0, 0
        for b in (1, 2, 4):
            w = spread(size[i] == b)
            if w.max() > 0: e, t = S.share(*L, b, kv, corner=S.CROP[:2], order=3); E = E + e * w[..., None]; T = T + np.exp(-kv * t) * w
        a = S.over(a, (E, -np.log(np.maximum(T, 1e-30)) / kv), kx)
    return a[0]
def work(st, size): s = [tile(st[cut[i]:cut[i + 1]].sum(0)) for i in range(n_l)]; return float((s[0].sum() + sum((s[i] / size[i] ** 2).sum() for i in range(1, n_l))) / sum(x.sum() for x in s))
flat = lambda *b: [None] + [np.full((hh // TILE, ww // TILE), x) for x in b]
disp = None; hist = None; old = {}; last = {}; tot = {}; past = None
for k in range(n):
    sc = S.scale(m, k); ref, one, st = (S.load(v, k, x) for x in (kind, 'seg1', 'steps')); now = S.compose(one, kx)[0]
    if disp is None:
        if so == 1: disp = S.Display(S.upsample(S.tent(now * sc)), S.rgba(v, k))
        else: w0 = float(np.median(S.compose(ref, kx)[0] * sc)); disp = lambda U: 255 * np.clip(.4 * U / w0, 0, 1) ** (1 / 2.2)
    D = lambda E, t=False: disp(S.upsample(S.tent(E * sc) if t else E * sc)); X = D(S.compose(ref, kx)[0]); arms = {'1:2,8:4': flat(2, 2, 4), '1,2.9:2,8:4': flat(1, 2, 4), '1,2.9:2,8:2': flat(1, 2, 2)}
    lum = tile(now.mean(-1)); q0 = [None] + [{b: contrast(c, b, lum) for b in (2, 4)} for c in light(ref)[1:]]
    if k > 1:
        qh = [None] + [{b: contrast(hist[i], b, lum) for b in (2, 4)} for i in range(1, 4)]
        print(f'  frame {k}: log correlation with the true signal', [round(float(np.corrcoef(np.log(qh[i][b].ravel() + .1), np.log(q0[i][b].ravel() + .1))[0, 1]), 2) for i in range(1, 4) for b in (2, 4)], 'median ratio', [round(float(np.median(qh[i][b] / q0[i][b])), 2) for i in range(1, 4) for b in (2, 4)], flush=True)
        for lim in (4, 6, 9): old[lim] = arms[f'history < {lim}%'] = choose(qh, old.get(lim), lim)
        for lim in (4, 8): old['t', lim] = arms[f'true, last frame < {lim}%'] = choose(past, old.get(('t', lim)), lim)
    past = q0; c = light(one); hist = [None] + [carry(c[i] if hist is None else hist[i] + (c[i] - hist[i]) / min(k + 1, 16), i, min(k, n - 2)) for i in range(1, 4)]
    if k < 2: continue
    pics = {'today': (D(now, True), 1.)}
    for q, size in arms.items(): w = work(st, size); pics[q + ' shape'] = (D(draw(ref, size)), w); pics[q + ' frame'] = (D(draw(one, size), True), w)
    for q, (x, w) in pics.items():
        e = (x - X).astype('f4'); t = tot.setdefault(q, dict(flicker=[], p99=[], over2=[], texture=[], work=[])); s = S.score(x, X); t['p99'].append(s['p99']); t['over2'].append(s['over2']); t['texture'].append(float(S.bands(x, X)[0])); t['work'].append(w)
        if q in last: t['flicker'].append(float(np.sqrt(((e - last[q]) ** 2).mean())))
        last[q] = e
for q, t in tot.items(): print(f"{q:32s} work {np.mean(t['work']):.3f} flicker {np.mean(t['flicker']):.2f} p99 {np.mean(t['p99']):.1f} over2 {100*np.mean(t['over2']):.1f}% texture {np.mean(t['texture']):.2f}", flush=True)
json.dump(tot, open(f'{S.ROOT}raw/rateclip-{v}-{so}.json', 'w'))
