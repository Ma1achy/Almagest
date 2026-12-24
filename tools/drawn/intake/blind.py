#!/usr/bin/env python3
"""
Can the grown marks be told from the owner's? blind.py real <cut folder> <hand.json> <work folder>, then blind.ts, then blind.py judge <work folder>
Both sorts come as the same small pictures, 4 pixels a point. Judges: a forest on measured shape, a line through the pixels themselves, and nearest look-alikes. 50 % is guessing.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
E8 = np.ones((3, 3), int)
def graded(d): deep = np.percentile(d[d > .2], 85) if (d > .2).any() else 1; t = d / deep; return np.clip((t - .24) / .42, 0, 1) * (.7 + .3 * np.clip(t, 0, 1))
def real(O, hand, T):
    os.makedirs(T, exist_ok=True); H = json.load(open(hand)); cache = {}; out = {'stroke': [], 'dot': []}; info = {'stroke': [], 'dot': []}
    def get(i):
        if i not in cache: cache.clear(); d = np.asarray(Image.open(os.path.join(O, 'marks', i + '.png'))).astype(np.float32) / 65535 * 2; cache[i] = (d, nd.label(d > .3, E8)[0])
        return cache[i]
    for kind, rows, S in (('stroke', H['strokes'], 160), ('dot', H['dots'], 48)):
        for r in rows:
            d, lab = get(r['id'])
            if kind == 'dot': j = lab[r['at'][1], r['at'][0]]
            else:
                m = r['at']; j = lab[int(np.clip(m[1], 0, d.shape[0] - 1)), int(np.clip(m[0], 0, d.shape[1] - 1))]
            if not j: continue
            o = nd.find_objects(lab, j)[j - 1]; q = lab[o] == j; h, w = q.shape
            if max(h, w) > S - 6: continue
            c = np.zeros((S, S), np.float32); y, x = (S - h) // 2, (S - w) // 2; c[y:y + h, x:x + w] = graded(np.where(nd.binary_dilation(q, E8, 1), d[o], 0)); out[kind].append(np.round(255 * c).astype(np.uint8)); info[kind].append(dict(size=r.get('size', r.get('w')), row={k: r[k] for k in ('w', 'long', 'bend', 'way') if k in r}))
        np.array(out[kind]).tofile(os.path.join(T, kind + '-real.bin')); json.dump(info[kind], open(os.path.join(T, kind + '-real.json'), 'w')); print(kind, 'real', len(out[kind]))
def features(a):
    f = []
    for c in a:
        t = c / 255.; m = t > .5; A = m.sum() + 1e-6
        if A < 8: f.append(np.zeros(20)); continue
        e = m ^ nd.binary_erosion(m); P = e.sum(); yy, xx = np.nonzero(m); C = np.cov(np.vstack([xx, yy])) + np.eye(2) / 12; w = np.sqrt(np.linalg.eigvalsh(C)); dist = nd.distance_transform_edt(m); ridge = dist[(dist >= nd.maximum_filter(dist, 3)) & m]; gy, gx = np.gradient(nd.gaussian_filter(t, .7)); g = np.hypot(gx, gy); s1, s2 = nd.gaussian_filter(m.astype(float), 1.5), nd.gaussian_filter(m.astype(float), 3); inner = nd.binary_erosion(m, iterations=2)
        f.append([A, P, P * P / A, w[1], w[0], w[1] / w[0], A / (4 * np.pi * w[0] * w[1]), ridge.mean(), ridge.std() / ridge.mean(), ridge.max() / ridge.mean(), g[e].mean(), g[e].std(), np.percentile(g, 99), t[inner].mean() if inner.any() else 1, t[inner].std() if inner.any() else 0, np.abs(m - s1)[e].mean(), np.abs(s1 - s2)[e].mean(), t.sum() / A, len(ridge) / P, ((t > .1) & (t < .5)).sum() / P])
    return np.nan_to_num(np.array(f, float))
NAMES = 'area edge edge2/area long wide long/wide fullness half-width width-change widest edge-sharpness sharpness-change sharpest inside-depth inside-change edge-roughness edge-waves ink/area ridge-breaks soft-edge'.split()
def camera(b, rng, blur, vary, size):
    """The owner's marks were seen by a phone: a little blur, ink of uneven depth. The grown ones are seen the same way, or the judge would only find the camera."""
    out = []
    for c in b:
        t = c / 255.; n = nd.gaussian_filter(rng.normal(size=t.shape), size); n /= n.std() + 1e-9; d = nd.gaussian_filter(t * (1 - vary * np.abs(n)), blur * rng.uniform(.8, 1.25)); out.append(np.round(255 * graded(d)).astype(np.uint8))
    return np.array(out)
def outline(a):
    """Only the outline: both sorts softened alike and cut at half, so that no camera is left in them. Size, bend, ends, width and how the edge shakes."""
    f = []
    for c in a:
        m = nd.gaussian_filter((c > 127).astype(float), 1.) > .5; A = m.sum()
        if A < 8: f.append(np.zeros(17)); continue
        yy, xx = np.nonzero(m); C = np.cov(np.vstack([xx, yy])) + np.eye(2) / 12; w = np.sqrt(np.linalg.eigvalsh(C)); P = (m ^ nd.binary_erosion(m)).sum(); dist = nd.distance_transform_edt(m); r = dist[(dist >= nd.maximum_filter(dist, 3)) & m]; lab, n = nd.label(~np.pad(m, 1)); g = [np.abs(m - nd.gaussian_filter(m.astype(float), q)).sum() / P for q in (1, 2, 3.5, 6)]; v, _ = np.linalg.eigh(C)[1].T[::-1]; u = (xx - xx.mean()) * v[0] + (yy - yy.mean()) * v[1]; side = (yy - yy.mean()) * v[0] - (xx - xx.mean()) * v[1]; lo, hi = np.percentile(u, [18, 82]); e1, e2 = sorted(np.ptp(q) if len(q) else 0 for q in (side[u < lo], side[u > hi]))
        f.append([A, P * P / A, w[1], w[0], w[1] / w[0], A / (4 * np.pi * w[0] * w[1]), r.mean(), r.std() / r.mean(), r.max() / r.mean(), n - 1, *g, e1 / r.mean(), e2 / r.mean(), abs(np.mean(u ** 3)) / w[1] ** 3])
    return np.nan_to_num(np.array(f, float))
SHAPE = 'area edge2/area long wide long/wide fullness half-width width-change widest holes edge-1 edge-2 edge-3 edge-6 thin-end thick-end lopsided'.split()
def judge(T):
    from sklearn.ensemble import RandomForestClassifier; from sklearn.linear_model import LogisticRegression; from sklearn.neighbors import KNeighborsClassifier; from sklearn.model_selection import cross_val_predict; from sklearn.preprocessing import StandardScaler; from sklearn.pipeline import make_pipeline; from sklearn.decomposition import PCA; from sklearn.metrics import roc_auc_score
    rng = np.random.default_rng(7); lines = []
    for kind, S in (('stroke', 160), ('dot', 48)):
        if '--stroke' in sys.argv and kind == 'dot': continue
        a, b = (np.fromfile(os.path.join(T, '%s-%s.bin' % (kind, w)), np.uint8).reshape(-1, S, S) for w in ('real', 'grown')); n = min(len(a), len(b), 500); a, b = a[rng.permutation(len(a))[:n]], b[rng.permutation(len(b))[:n]]; fa = np.median(features(a[:160]), 0); best = None
        for blur in (.7, .9, 1.1, 1.3, 1.5):
            for vary in (.05, .1, .16, .22):
                fb = np.median(features(camera(b[:60], np.random.default_rng(3), blur, vary, 1.6)), 0); e = sum(((fb[i] - fa[i]) / (abs(fa[i]) + .02)) ** 2 for i in (10, 13, 14, 19)); best = min(best or (9e9,), (e, blur, vary))
        lines.append('%s: seen through the fitted camera, blur %.1f px, ink uneven by %.2f' % (kind, best[1], best[2])); print(lines[-1]); b = camera(b, rng, best[1], best[2], 1.6); X = np.concatenate([a, b]); y = np.r_[np.zeros(n), np.ones(n)]; F = features(X) if '--all' in sys.argv else 0; small = 0 if '--all' not in sys.argv else np.array([np.asarray(Image.fromarray(c).resize((24, 24), Image.BOX)).ravel() for c in X]) / 255.
        G = outline(X); r = RandomForestClassifier(250, min_samples_leaf=3, random_state=1, n_jobs=2); p = cross_val_predict(r, G, y, cv=8, method='predict_proba')[:, 1]; lines.append('%s, %d each, THE HAND ALONE (outline only): right %.0f %%, area under curve %.2f' % (kind, n, 100 * ((p > .5) == y).mean(), roc_auc_score(y, p))); print(lines[-1]); r.fit(G, y); lines.append('  told by: ' + ', '.join('%s %.2f (real %.2f, grown %.2f)' % (SHAPE[i], r.feature_importances_[i], np.median(G[:n, i]), np.median(G[n:, i])) for i in np.argsort(-r.feature_importances_)[:7])); print(lines[-1])
        if '--all' in sys.argv:
         for nm, clf, Z in (('measured shape', RandomForestClassifier(400, min_samples_leaf=3, random_state=1, n_jobs=2), F), ('pixels', make_pipeline(PCA(30, random_state=1), StandardScaler(), LogisticRegression(max_iter=2000)), small), ('look-alikes', make_pipeline(StandardScaler(), KNeighborsClassifier(9)), F)):
             p = cross_val_predict(clf, Z, y, cv=8, method='predict_proba')[:, 1]; lines.append('%s, %d each, judge by %s: right %.0f %%, area under curve %.2f' % (kind, n, nm, 100 * ((p > .5) == y).mean(), roc_auc_score(y, p))); print(lines[-1])
         r = RandomForestClassifier(400, min_samples_leaf=3, random_state=1, n_jobs=2).fit(F, y); top = np.argsort(-r.feature_importances_)[:6]; lines.append('  told by: ' + ', '.join('%s %.2f (real %.2f, grown %.2f)' % (NAMES[i], r.feature_importances_[i], np.median(F[:n, i]), np.median(F[n:, i])) for i in top)); print(lines[-1])
        # The sheet for a person: mixed, numbered, key kept apart.
        k = 60 if kind == 'stroke' else 120; pick = np.r_[rng.permutation(n)[:k // 2], n + rng.permutation(n)[:k // 2]]; rng.shuffle(pick); cols = 12 if kind == 'stroke' else 20; s = Image.new('RGB', (cols * (S + 10), -(-k // cols) * (S + 26)), '#e6dece'); dr = ImageDraw.Draw(s)
        for i, j in enumerate(pick): x0, y0 = i % cols * (S + 10) + 5, i // cols * (S + 26) + 20; s.paste((29, 27, 25), (x0, y0, x0 + S, y0 + S), Image.fromarray(X[j])); dr.text((x0, y0 - 14), str(i + 1), fill='#8a8172')
        s.save(os.path.join(T, 'blind-%s.png' % kind)); json.dump({str(i + 1): 'grown' if j >= n else 'owner' for i, j in enumerate(pick)}, open(os.path.join(T, 'blind-%s-KEY.json' % kind), 'w'))
    open(os.path.join(T, 'blind.txt'), 'w').write('\n'.join(lines) + '\n')
if sys.argv[1] == 'real': real(*sys.argv[2:5])
else: judge(sys.argv[2])
