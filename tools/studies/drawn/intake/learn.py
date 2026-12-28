#!/usr/bin/env python3
"""
Learns the hand from the cut drawings: learn.py <out folder of sheets.py> <hand.json>

Nothing is averaged away. Every clean stroke is kept as one row of numbers (weight, length, bend, how the width runs, how the line shakes, how deep the ink is),
so what goes together in the hand stays together: a grown stroke begins from one real row, moved a little toward its neighbours. The same for dots.
Lengths are in points of the owner's sheet (1/72 inch); shapes along a stroke are in widths of that stroke.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
O, target = sys.argv[1:3]; N = 24
KIND = {'DOT': 'dots', 'DG': 'dots', 'LN': 'line', 'LC': 'curve', 'WP': 'line', 'WB': 'line', 'WS': 'line', 'WK': 'line', 'WD': 'line', 'WF': 'line', 'AT': 'arm', 'AM': 'arm', 'AL': 'arm', 'AS': 'arm', 'AF': 'arm', 'AB': 'arm', 'AE': 'arm', 'RG': 'ring', 'NR': 'ring', 'PR': 'ring', 'ER': 'ring', 'OT': 'line', 'OL': 'line', 'OI': 'line', 'OM': 'line', 'DF': 'line'}
strokes, dots, patches, rings, families = [], [], [], [], {}
def back(l, k): return [np.asarray(l[q], float) / (k if q != 'density' else 1) for q in ('x', 'y', 'width', 'density')]
def resample(s, v, at): return np.interp(at, s, v)
for f in sorted(glob.glob(os.path.join(O, 'records', 'sheet-*.json'))):
    for m in json.load(open(f))['marks']:
        k = m.get('px_per_pt') or 2.9; code = m['id'].split('-')[0]; fam = KIND.get(code, 'other'); cut = None
        # ---- strokes that stand alone: one line of its part, not touching others
        parts = {}
        for l in m['lines']: parts.setdefault(l['part'], []).append(l)
        clean = []
        for p, ls in parts.items():
            if len(ls) != 1: continue
            l = ls[0]; x, y, w, d = back(l, k); w = w + .5 / k  # distances are counted from pixel to pixel: half a pixel is missing
            s = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]; L = s[-1]; core = np.median(w[len(w) // 6:-max(1, len(w) // 6)]) if len(w) > 8 else np.median(w)
            if L < 4 * core or len(x) < 12 or core < .8: continue  # thinner than the pen: print
            closed = np.hypot(x[0] - x[-1], y[0] - y[-1]) < 1.6 * core and L > 12 * core
            u = np.linspace(0, L, N); xs, ys = resample(s, x, u), resample(s, y, u); ws = resample(s, nd.gaussian_filter1d(w, 2), u) / core; ds = resample(s, nd.gaussian_filter1d(d, 2), u)
            # The smooth way of the line, and what the hand adds to it: a curve of few bends is fitted, the rest is shake, sideways, in widths.
            t = np.linspace(-1, 1, len(x)); deg = int(min(9, 3 + L / (22 * core))); fx, fy = np.polynomial.chebyshev.chebfit(t, x, deg), np.polynomial.chebyshev.chebfit(t, y, deg); X, Y = np.polynomial.chebyshev.chebval(t, fx), np.polynomial.chebyshev.chebval(t, fy); tx, ty = np.gradient(X), np.gradient(Y); n = np.hypot(tx, ty) + 1e-9; side = ((x - X) * -ty + (y - Y) * tx) / n / core
            ang = np.unwrap(np.arctan2(ty, tx)); bend = (ang[-1] - ang[0]); path = L / core; step = np.arange(0, L, core / 2); q = np.interp(step, s, side); spec = [0.] * 5
            if len(q) >= 16:
                F = np.abs(np.fft.rfft((q - q.mean()) * np.hanning(len(q)))) ** 2 / (np.hanning(len(q)) ** 2).sum() / len(q) * 2 * 1; fr = np.fft.rfftfreq(len(q), .5); spec = [float(np.sqrt(F[(fr >= a) & (fr < b)].sum())) for a, b in ((.02, .05), (.05, .1), (.1, .2), (.2, .4), (.4, 1.01))]
            row = dict(id=m['id'], at=[round(float(x[len(x) // 2] * k), 1), round(float(y[len(y) // 2] * k), 1)], family=fam, way=np.round((np.c_[X, Y][np.linspace(0, len(X) - 1, N).astype(int)] - [X[0], Y[0]]) / core, 2).ravel().tolist(), w=round(float(core), 3), long=round(float(path), 2), bend=round(float(bend), 3), turns=round(float(np.abs(np.diff(ang)).sum()), 3), width=np.round(ws, 3).tolist(), deep=np.round(ds, 3).tolist(), rough=round(float(np.std((w / core - np.interp(s, u, ws))[2:-2])), 4), shake=round(float(side.std()), 4), spec=np.round(spec, 4).tolist(), closed=bool(closed), sure=l['start_sure'])
            (rings if closed else strokes).append(row); clean.append((x, y, core, L, ang))
        if len(clean) >= 4:  # neighbours in one patch: gap and turn between lines that run side by side
            mid = np.array([[c[0][len(c[0]) // 2], c[1][len(c[1]) // 2]] for c in clean]); a = np.array([np.arctan2(c[1][-1] - c[1][0], c[0][-1] - c[0][0]) for c in clean]); w = np.median([c[2] for c in clean]); t = cKDTree(mid); dist, who = t.query(mid, 2); da = np.angle(np.exp(2j * (a - a[who[:, 1]]))) / 2
            families.setdefault(fam, []).append(dict(id=m['id'], n=len(clean), gap=np.round(dist[:, 1] / w, 2).tolist(), turn=np.round(da, 3).tolist()))
        # ---- dots: whole parts without a line of their own
        if code in ('DOT', 'DG', 'AK', 'WK', 'K1', 'K2', 'K3') or 'dot' in ' '.join(m['tags']):
            cut = np.asarray(Image.open(os.path.join(O, 'marks', m['id'] + '.png'))).astype(np.float32) / 65535 * 2; core = cut > .45; lab, n = nd.label(core, np.ones((3, 3), int)); here = []
            for i, o in enumerate(nd.find_objects(lab), 1):
                q = lab[o] == i; A = q.sum()
                if A < 12: continue
                yy, xx = np.nonzero(q); c = np.cov(np.vstack([xx, yy])) + np.eye(2) / 12; e, v = np.linalg.eigh(c); aspect = float(np.sqrt(e[1] / e[0])); D = 2 * np.sqrt(A / np.pi) / k; per = nd.binary_dilation(q).sum() - A; full = A / (np.pi * 4 * np.sqrt(e[0] * e[1])); cy, cx = yy.mean(), xx.mean()
                if full < .82 or aspect > 3.2 or D > 16: continue
                # Outline as distance from the middle by angle, after the long axis is turned level: eight waves say how unround it is.
                b = np.linspace(0, 2 * np.pi, 49)[:-1]; turn = np.arctan2(v[1, 1], v[0, 1]); z = np.pad(cut[o] * nd.binary_dilation(q), 6); rr = np.arange(0, D * k * 1.4 + 3, .2); py = cy + 6 + rr[None] * np.sin(b + turn)[:, None]; px = cx + 6 + rr[None] * np.cos(b + turn)[:, None]; val = nd.map_coordinates(z, [py, px], order=1) > .45; edge = np.where(val.any(1), rr[len(rr) - 1 - val[:, ::-1].argmax(1)], 0) / (D * k / 2)
                if edge.min() <= 0: continue
                W = np.fft.rfft(edge) / len(edge); W[2] *= 1.12  # six waves cut the tips of a long dot: the second gives them back
                here.append((cx + o[1].start, cy + o[0].start, D)); dots.append(dict(id=m['id'], at=[int(cx + o[1].start), int(cy + o[0].start)], size=round(D, 3), aspect=round(aspect, 3), lean=round(float(np.degrees(turn) % 180), 1), waves=[[round(float(2 * w_.real), 4), round(float(2 * w_.imag), 4)] for w_ in W[1:7]], mean=round(float(W[0].real), 4), deep=round(float(np.percentile(cut[o][q], 60)), 3)))
            if len(here) >= 12:
                h = np.array(here); t = cKDTree(h[:, :2]); g = t.query(h[:, :2], 2)[0][:, 1] / k; hull = np.ptp(h[:, 0]) * np.ptp(h[:, 1]) / k / k; patches.append(dict(id=m['id'], n=len(h), size=round(float(np.median(h[:, 2])), 3), spread=round(float(np.std(np.log(h[:, 2]))), 3), gap=round(float(g.mean()), 3), gap_spread=round(float(g.std() / g.mean()), 3), even=round(float(g.mean() / (.5 * np.sqrt(hull / len(h)))), 3), size_with_neighbour=round(float(np.corrcoef(np.log(h[:, 2]), np.log(h[t.query(h[:, :2], 2)[1][:, 1], 2]))[0, 1]), 3)))
# The page needs less than is learned: the rows without their paths, evenly chosen when there are very many.
if len(sys.argv) > 3:
    few = lambda v, n, key: v if len(v) <= n else [sorted(v, key=key)[i] for i in np.linspace(0, len(v) - 1, n).astype(int)]
    json.dump(dict(unit='points of the sheet; along a stroke, widths', what="numbers learned from the owner's strokes and dots; marks grown from them are GROWN, not the owner's", strokes=[{k: (np.round(r[k], 2).tolist() if k == 'width' else r[k]) for k in ('id', 'family', 'w', 'long', 'bend', 'width', 'rough', 'shake', 'spec')} for r in few([r for r in strokes if r['shake'] < .5], 700, lambda r: r['long'])], dots=[{k: (np.round(r[k], 3).tolist() if k == 'waves' else r[k]) for k in ('id', 'size', 'aspect', 'waves', 'mean')} for r in few(dots, 900, lambda r: r['size'])]), open(sys.argv[3], 'w'), separators=(',', ':'))
json.dump(dict(unit='points of the sheet; along a stroke, widths', made_by='tools/studies/drawn/intake/learn.py', strokes=strokes, rings=rings, dots=dots, patches=patches, side_by_side=families), open(target, 'w'), separators=(',', ':'))
P = lambda v: ' '.join('%.2f' % x for x in np.percentile(v, [10, 50, 90])); S = strokes
print('strokes', len(S), 'rings', len(rings), 'dots', len(dots), 'patches', len(patches))
if S:
    W = np.array([s['w'] for s in S]); L = np.array([s['long'] for s in S]); B = np.array([abs(s['bend']) for s in S]); H = np.array([s['shake'] for s in S]); V = np.array([np.std(s['width'][3:-3]) for s in S]); a = np.array([np.mean(s['width'][1:4]) for s in S]); b = np.array([np.mean(s['width'][-4:-1]) for s in S])
    print('width pt', P(W), '| length in widths', P(L), '| bend rad', P(B), '| shake in widths', P(H), '| width change', P(V), '| start', P(a), '| end', P(b)); M = np.corrcoef(np.vstack([np.log(W), np.log(L), B, np.log(H + .01), V, a, b])); print('together (width length bend shake change start end):'); print(np.round(M, 2))
if dots: print('dot size pt', P([d['size'] for d in dots]), 'aspect', P([d['aspect'] for d in dots]))
for p in patches[:14]: print(p)
