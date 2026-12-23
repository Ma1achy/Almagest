"""Shape numbers of drawn objects, the same for ours and for any calibrated image.

    python3 tools/variety/measure.py OUT.json FRAME.f32 ...

Light: all lines added. Outline: the part of the sky brighter than 1.5 % of the bright level (99.5 %) after a blur of 1/60
of the frame. R: radius of a circle with the outline's area.
  axis     short over long axis of the outline (second moments)
  round    4 pi area / perimeter^2 of the outline after the same blur, capped at 1
  lop      distance of the light's centre from the outline's centre, over R
  p2 p3 p4 Buote & Tsai power ratios Pm/P0 x 1e7 about the light's centre, out to the whole object (Lopez et al. use them)
  p1       the same about the outline's centre: one-sidedness
  fill     share of the outline brighter than a tenth of the bright level
  half     share of the outline that holds half of the light
  rim      share of the light in the outer quarter of the outline's radius, direction by direction
  thread   median full width of bright ridges over R (upper limit: a map cannot show less than about 2 pixels)
  o3ha     [O III] 5007 over H-alpha of the whole object
"""
import json, sys
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy import ndimage as nd

def frame(f):
    a = np.fromfile(f, 'f4')
    if '/pn/' in f:
        n = round((a.size / 5) ** .5); a = a.reshape(n, n, 5).astype('f8')
        # pn.cpp counts relative to H-beta; [O III] there is both lines.
        ha = 2.85 * a[..., 2]; return ha + a[..., 1] + a[..., 3] + a[..., 4] + a[..., 0] + a[..., 2], a[..., 1].sum() / 1.336 / ha.sum(), a
    n = round((a.size / 4) ** .5); a = a.reshape(n, n, 4).astype('f8')
    ha = (a[..., 0] + a[..., 2]).sum(); return a[..., :3].sum(-1), a[..., 1].sum() / 1.336 / max(ha, 1e-99), a
def measure(f):
    L, o3, _ = frame(f); n = L.shape[0]; L = np.maximum(L, 0); top = np.quantile(L[L > 1e-4 * L.max()], .97)
    S = nd.gaussian_filter(L, n / 60); on = S > .015 * np.quantile(S[S > 1e-4 * S.max()], .97)
    lab, k = nd.label(on)
    if k > 1: size = nd.sum(L, lab, range(1, k + 1)); on = np.isin(lab, 1 + np.flatnonzero(size > .02 * size.max()))
    full = nd.binary_fill_holes(on); y, x = np.nonzero(full); area = len(x); R = (area / np.pi) ** .5; cx, cy = x.mean(), y.mean()
    e = np.linalg.eigvalsh(np.cov(np.stack([x, y])))
    # Perimeter by Cauchy-Crofton: crossings along four directions.
    F = np.pad(full, 1).astype(int); cross = (np.abs(np.diff(F, axis=0)).sum() + np.abs(np.diff(F, axis=1)).sum() + (np.abs(F[1:, 1:] - F[:-1, :-1]).sum() + np.abs(F[1:, :-1] - F[:-1, 1:]).sum()) / 2 ** .5) * np.pi / 8
    Y, X = np.mgrid[:n, :n]; T = L.sum(); lx, ly = (L * X).sum() / T, (L * Y).sum() / T
    def power(ox, oy):
        r = np.hypot(X - ox, Y - oy); a = np.arctan2(Y - oy, X - ox); A = r[full].max(); inside = r <= A; q = r / A; o = []
        p0 = (L[inside].sum() * np.log(A)) ** 2
        for m in (1, 2, 3, 4): c = (L * q ** m * np.cos(m * a))[inside].sum(); s = (L * q ** m * np.sin(m * a))[inside].sum(); o.append((c * c + s * s) / (2 * m * m) / p0 * 1e7)
        return o
    # The logarithm's unit is free in the definition as printed (A in what?): 1 % of the aperture's radius would be A = 100.
    k = lambda ox, oy: (np.array(power(ox, oy)) * np.log(np.hypot(X - ox, Y - oy)[full].max()) ** 2 / np.log(100) ** 2).tolist()
    pc, pg = k(lx, ly), k(cx, cy); inside = L[full]; s = np.sort(inside)[::-1]; c = np.cumsum(s)
    ang = np.arctan2(Y - cy, X - cx); rr = np.hypot(X - cx, Y - cy); b = ((ang + np.pi) / (2 * np.pi) * 72).astype(int) % 72
    edge = np.array([rr[full & (b == i)].max() if (full & (b == i)).any() else R for i in range(72)])
    # Ridge widths: along rows and columns through local maxima that stand twice above both sides within R/8.
    w = []; reach = max(4, int(R / 8))
    for G in (L, L.T):
        for r in range(2, n - 2, max(1, n // 120)):
            v = G[r]; p = np.flatnonzero((v[1:-1] > v[:-2]) & (v[1:-1] >= v[2:]) & (v[1:-1] > .15 * top)) + 1
            for i in p:
                lo, hi = v[max(0, i - reach):i], v[i + 1:i + 1 + reach]
                if len(lo) and len(hi) and lo.min() < .5 * v[i] and hi.min() < .5 * v[i]:
                    w.append(np.argmax(lo[::-1] < .5 * v[i]) + np.argmax(hi < .5 * v[i]) + 1)
    # A line crossed at a random angle looks 1.41 times wider in the middle of the distribution.
    return dict(file=f, axis=float((e[0] / e[1]) ** .5), round=float(min(1, 4 * np.pi * area / cross ** 2)), lop=float(np.hypot(lx - cx, ly - cy) / R), p1=pg[0], p2=pc[1], p3=pc[2], p4=pc[3],
        fill=float((inside > .1 * top).mean()), half=float((np.searchsorted(c, .5 * c[-1]) + 1) / area), rim=float(L[full & (rr > .75 * edge[b])].sum() / L[full].sum()),
        thread=float(np.median(w) / 1.41 / R) if len(w) > 20 else None, o3ha=float(o3), Rpx=float(R))
def alike(files):
    """How alike a set looks: mean best correlation of every pair, over 8 turns and mirrors, at 24 x 24, square root of light."""
    T = []
    for f in files:
        L = frame(f)[0]; L = nd.gaussian_filter(np.maximum(L, 0), L.shape[0] / 50); n = L.shape[0]; Y, X = np.mgrid[:n, :n]; t = L.sum(); x, y = (L * X).sum() / t, (L * Y).sum() / t
        s = (L * ((X - x) ** 2 + (Y - y) ** 2)).sum() / t; h = 2.2 * s ** .5; g = (np.arange(24) + .5) / 24 * 2 - 1
        v = nd.map_coordinates(L, np.meshgrid(y + h * g, x + h * g, indexing='ij'), order=1) ** .5; T.append(v)
    f = lambda v: (v - v.mean()).ravel() / max(np.linalg.norm(v - v.mean()), 1e-30)
    A = np.stack([f(v) for v in T]); best = np.full((len(T), len(T)), -1.)
    for k in range(8): B = np.stack([f(np.rot90(v if k < 4 else v.T, k)) for v in T]); best = np.maximum(best, A @ B.T)
    i = np.triu_indices(len(T), 1); return dict(mean=float(best[i].mean()), nearest=float(np.median([np.delete(best[j], j).max() for j in range(len(T))])))
if __name__ == '__main__':
    fs = sys.argv[2:]
    with ProcessPoolExecutor(4) as ex: rows = list(ex.map(measure, fs, chunksize=4))
    out = dict(rows=rows, alike=alike(fs)); json.dump(out, open(sys.argv[1], 'w'))
    for k in ('axis', 'round', 'lop', 'p1', 'p2', 'p3', 'p4', 'fill', 'half', 'rim', 'thread', 'o3ha'):
        v = [r[k] for r in rows if r[k] is not None]; print(f'{k:7s}', '  '.join(f'{x:8.3g}' for x in np.percentile(v, [5, 25, 50, 75, 95])) if v else '-', len(v))
    print('alike', out['alike'])
