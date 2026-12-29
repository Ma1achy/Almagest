"""tiles.py <capture> <frame> <x,y,w,h> [kind] [extinction scale]: ray rate per tile and depth layer, chosen before marching from tile means only.
Layers: four, cut at 1, 2.9 and 8 kpc. The near one is always full. Loss predicted for a layer = light it can remove or add x how uneven its dust is below the block size."""
import sys, json, numpy as np, study as S
from scipy import ndimage as ndi
v, k = sys.argv[1], int(sys.argv[2]); S.CROP = [int(a) for a in sys.argv[3].split(',')]; kind = sys.argv[4] if len(sys.argv) > 4 else 'exact'; s = float(sys.argv[5]) if len(sys.argv) > 5 else 1.
m = S.meta(v); kx = np.array(m['camera'][k]['kext'][:3], 'f4') * s; kv = float(kx.mean()); sc = S.scale(m, k); ref, one, st = (S.load(v, k, x) for x in (kind, 'seg1', 'steps')); R = np.array(m['radii']) * S.KPC
cut = [0] + [int(np.argmin(abs(R - d))) + 1 for d in (1, 2.9, 8)] + [S.K]; n = len(cut) - 1; TX, TY = 32, 32; hh, ww = ref.shape[1:3]
if s == 1: disp = S.Display(S.upsample(S.tent(S.compose(one, kx)[0] * sc)), S.rgba(v, k)); D = lambda E: disp(S.upsample(E * sc))
else: w0 = np.median(S.compose(ref, kx)[0]); D = lambda E: 255 * np.clip(.4 * S.upsample(E) / w0, 0, 1) ** (1 / 2.2)
def layers(g): return [S.compose(g, kx, cut[i], cut[i + 1]) for i in range(n)]
def build(L, rate):
    """rate[i] = block size map per texel (1, 2, 4), bilinearly blended between tiles so no tile edge draws."""
    a = L[0]
    for i in range(1, n):
        E, T = 0, 0
        for b in (1, 2, 4):
            q = rate[i][b]
            if q.max() == 0: continue
            e, t = S.share(*L[i], b, kv, corner=S.CROP[:2], order=3); E = E + e * q[..., None]; T = T + np.exp(-kv * t) * q
        a = S.over(a, (E, -np.log(np.maximum(T, 1e-30)) / kv), kx)
    return a[0]
tile = lambda a: a[:hh // TY * TY, :ww // TX * TX].reshape(hh // TY, TY, ww // TX, TX, *a.shape[2:]).mean((1, 3))
LR = layers(ref); X = D(S.compose(ref, kx)[0]); steps = [tile(st[cut[i]:cut[i + 1]].sum(0)) for i in range(n)]; total = sum(x.sum() for x in steps)
# tile means stand in for the smooth model; distances are the layers' own
Tm = [tile(np.exp(-kv * t)) for _, t in LR]; Em = [tile(e.mean(-1)) for e, _ in LR]; tm = [tile(t) for _, t in LR]; mid = [.5, 1.8, 5, 12]
front = np.ones_like(Tm[0]); behind = [0] * n; acc = np.zeros_like(front)
for i in reversed(range(n)): behind[i] = acc; acc = Em[i] + Tm[i] * acc
light = acc; pred = {}
for i in range(n):
    # half-resolution texel at the layer's distance (pc) against the dust's correlation length: variance left below a block of b texels ~ (b texel / L)^(2/3)
    px = mid[i] * 1000 * 2 / m['camera'][k]['focal']; swing = front * np.abs(behind[i] - Em[i] / np.maximum(1 - Tm[i], 1e-3) * (Tm[i] < .999)) * (1 - Tm[i])
    for b in (2, 4): pred[i, b] = swing / light * min(1, (b * px / 100) ** (1 / 3)) / np.sqrt(1 + tm[i] * 3)
    front = front * Tm[i]
def spread(c): # tile choice to texel weights, widened by one tile so detail is never entered late
    z = np.pad(c.astype('f4'), ((0, 1), (0, 1)), mode='edge')[:-(-hh // TY), :-(-ww // TX)]
    return S.resample(z, (np.arange(hh) + .5) / TY - .5, (np.arange(ww) + .5) / TX - .5)
def pick(q2, q4):
    """q2, q4: predicted or true loss maps per layer; keep the coarsest whose loss is under the limit."""
    rate, work = [None], steps[0].sum()
    for i in range(1, n):
        c4 = q4[i]; c2 = q2[i] & ~c4; c1 = ~c2 & ~c4; rate.append({1: spread(c1), 2: spread(c2), 4: spread(c4)}); work += (steps[i] * (c1 + c2 / 4 + c4 / 16)).sum()
    return rate, float(work / total)
one_layer = {}
for i in range(1, n):
    for b in (2, 4):
        r = [None] + [{1: np.ones((hh, ww), 'f4') * (j != i), 2: np.ones((hh, ww), 'f4') * (j == i and b == 2), 4: np.ones((hh, ww), 'f4') * (j == i and b == 4)} for j in range(1, n)]
        e = np.abs(D(build(LR, r)) - X).max(-1); one_layer[i, b] = tile(ndi.uniform_filter(e ** 2, 2)[::2, ::2]) ** .5
# measured signal: what a ray marched at the coarse spacing sees against the average of its neighbours, in one moving frame (noisy) or converged
def measured(g):
    L = layers(g); full = S.compose(g, kx)[0]; q = {}; lum = tile(full.mean(-1))
    for i in range(1, n):
        near = S.compose(g, kx, 0, cut[i])[1]; far = S.compose(g, kx, cut[i + 1], S.K)[0].mean(-1) if i + 1 < n else 0
        c = np.exp(-kv * near) * (L[i][0].mean(-1) + np.exp(-kv * L[i][1]) * far)
        for b in (2, 4):
            p = c[b // 2::b, b // 2::b]; d = np.abs(p - ndi.convolve(p, np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]]) / 4)); f = np.repeat(np.repeat(d, b, 0), b, 1)
            f = np.pad(f, ((0, max(0, hh - f.shape[0])), (0, max(0, ww - f.shape[1]))), mode='edge')[:hh, :ww]; q[i, b] = 100 * tile(f ** 2) ** .5 / lum
    return q
sig = {'coarse rays, converged': measured(ref), 'coarse rays, one frame': measured(one)}
for nm, q in sig.items(): print('  correlation', nm, np.round([np.corrcoef(np.log(q[i, b].ravel() + 1e-4), np.log(one_layer[i, b].ravel() + 1e-3))[0, 1] for i in range(1, n) for b in (2, 4)], 2))
out = []
def report(name, q2, q4):
    rate, w = pick(q2, q4); a = D(build(LR, rate)); q = dict(name=name, work=w, shape=S.score(a, X), texture=S.bands(a, X)); out.append(q); print(f"  {name:26s} work {w:.3f} | {S.show(q['shape'])} texture {np.round(q['texture'], 2)}", flush=True)
print(v, k, S.CROP, 'extinction x', s, 'layer shares', [round(float(x.sum() / total), 2) for x in steps])
c = [np.corrcoef(np.log(pred[i, b].ravel() + 1e-6), np.log(one_layer[i, b].ravel() + 1e-3))[0, 1] for i in range(1, n) for b in (2, 4)]; print('  log correlation of predicted and true loss, layer x block', np.round(c, 2))
for th in (.15, .3, .6, 1., 1.5): report(f'true loss < {th}', {i: one_layer[i, 2] < th for i in range(1, n)}, {i: one_layer[i, 4] < th for i in range(1, n)})
for nm, q in sig.items():
    for th in (.3, .6, 1., 2., 4., 8.): report(f'{nm} < {th}%', {i: q[i, 2] < th for i in range(1, n)}, {i: q[i, 4] < th for i in range(1, n)})
one2 = {(i, b): np.random.default_rng(1).permutation(one_layer[i, b].ravel()).reshape(one_layer[i, b].shape) for i in range(1, n) for b in (2, 4)}
report('control: shuffled < 0.3', {i: one2[i, 2] < .3 for i in range(1, n)}, {i: one2[i, 4] < .3 for i in range(1, n)})
json.dump(out, open(f'{S.ROOT}raw/tiles-{v}-{k}-{sys.argv[3]}-{s}.json', 'w'))
