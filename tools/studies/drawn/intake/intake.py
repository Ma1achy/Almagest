#!/usr/bin/env python3
"""
Page scans in, single marks out, at full size with their real ink (docs/drawn-modes.md, part 8).

  python3 -I intake.py <page image or folder> <out folder> [--dpi N] [--least AREA]
  python3 -I intake.py --test          pages made from known marks: what comes back is compared with what went in

Pages are untrusted: only pictures are read (PNG, JPEG, TIFF, WebP), by Pillow, with a size limit; nothing in them is run and no path is taken from them.
For every mark: ink density (minus log10 of the light sent back), cut out with its soft edge; its middle line with width and density along it; its place.
Speed is not measured. "quick" is a guess from a line being thin, pale and smooth, and is called a guess in the record.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

Image.MAX_IMAGE_PIXELS = 250_000_000
KINDS = ('.png', '.jpg', '.jpeg', '.tif', '.tiff', '.webp')
EIGHT = np.ones((3, 3), int)


def read_page(path):
    with Image.open(path) as im:
        if im.format not in ('PNG', 'JPEG', 'TIFF', 'WEBP'): raise ValueError('not a picture kind that is read: %s' % im.format)
        dpi = im.info.get('dpi', (0, 0))[0]; rgb = np.asarray(im.convert('RGB'), np.float32) / 255
    return np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4).astype(np.float32), float(dpi or 0)


def paper_light(g, cell=48):
    """The bare paper as a smooth field: the light part of each cell, cells that are all ink filled from their neighbours."""
    h, w = g.shape; ny, nx = max(2, h // cell), max(2, w // cell); ys, xs = np.linspace(0, h, ny + 1).astype(int), np.linspace(0, w, nx + 1).astype(int)
    p = np.array([[np.percentile(g[ys[j]:ys[j + 1]:2, xs[i]:xs[i + 1]:2], 80) for i in range(nx)] for j in range(ny)], np.float32)
    base = nd.median_filter(p, 5, mode='nearest'); bad = p < .82 * base
    if bad.any(): p = np.where(bad, base, p)
    p = nd.gaussian_filter(nd.median_filter(p, 3, mode='nearest'), .8, mode='nearest')
    yy = np.clip((np.arange(h) + .5) / h * ny - .5, 0, ny - 1); xx = np.clip((np.arange(w) + .5) / w * nx - .5, 0, nx - 1)
    return nd.map_coordinates(p, np.meshgrid(yy, xx, indexing='ij'), order=1, mode='nearest').astype(np.float32)


def slant(ink):
    """Turn of the sheet in degrees, from ruled or written rows. 0 when nothing on the page has rows."""
    s = max(1, max(ink.shape) // 900); a = ink[::s, ::s]; best = []
    for t in np.arange(-6, 6.01, .5): best.append((np.var(nd.rotate(a, t, reshape=False, order=1).sum(1)), t))
    v = np.array([b[0] for b in best]); k = int(v.argmax()); return float(best[k][1]) if v[k] > 1.25 * np.median(v) else 0.


def find_ink(d):
    """Two thresholds from the page's own noise: sure ink, and faint ink that touches it."""
    flat = d[::3, ::3]; mid = np.median(flat); noise = 1.4826 * np.median(np.abs(flat - mid)) + 1e-4
    low, high = max(.05, mid + 5 * noise), max(.16, mid + 11 * noise)
    lab, n = nd.label(d > low, EIGHT)
    if not n: return lab, 0, low, high
    top = nd.maximum(d, lab, np.arange(1, n + 1)); keep = np.concatenate([[0], np.where(top > high, 1, 0)]); keep[keep > 0] = np.arange(1, keep.sum() + 1)
    return keep[lab], int(keep.max()), low, high


def thin(m):
    """Zhang and Suen's thinning, whole array at a time."""
    m = np.pad(m, 1).astype(np.uint8)
    while True:
        gone = 0
        for odd in (0, 1):
            p = [np.roll(m, s, (0, 1)) for s in ((1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1))]
            b = sum(p); a = sum(((p[i] == 0) & (p[(i + 1) % 8] == 1)).astype(np.uint8) for i in range(8)); n, e, s, w = p[0], p[2], p[4], p[6]
            c = (m == 1) & (b >= 2) & (b <= 6) & (a == 1) & ((n * e * s == 0) & (e * s * w == 0) if not odd else (n * e * w == 0) & (n * s * w == 0))
            gone += int(c.sum()); m[c] = 0
        if not gone: break
    # Corners of stairs: a point is taken out when its two straight neighbours touch each other by a corner and nothing else hangs on it.
    for y, x in np.argwhere(m):
        n, s_, w, e = m[y - 1, x], m[y + 1, x], m[y, x - 1], m[y, x + 1]
        for a, b, far in ((n, e, m[y + 1, x - 1]), (e, s_, m[y - 1, x - 1]), (s_, w, m[y - 1, x + 1]), (w, n, m[y + 1, x + 1])):
            if a and b and not far and n + s_ + w + e == 2: m[y, x] = 0; break
    return m[1:-1, 1:-1].astype(bool)


def paths(sk):
    """The middle line cut into runs between ends and crossings, then joined through a crossing where two runs go straightest on."""
    pts = set(map(tuple, np.argwhere(sk))); near = lambda p: [(p[0] + a, p[1] + b) for a in (-1, 0, 1) for b in (-1, 0, 1) if (a or b) and (p[0] + a, p[1] + b) in pts]
    knots = {p for p in pts if len(near(p)) != 2}; seen, runs = set(), []
    for k in knots:
        for q in near(k):
            if (k, q) in seen: continue
            r = [k, q]; seen.add((k, q))
            while r[-1] not in knots:
                nx = [x for x in near(r[-1]) if x != r[-2]]
                if not nx: break
                r.append(nx[0])
            seen.add((r[-1], r[-2])); runs.append(r)
    used = {p for r in runs for p in r}; left = pts - used
    while left:  # closed rings
        s = left.pop(); r = [s]; cur = s
        while True:
            nx = [x for x in near(cur) if x in left]
            if not nx: break
            cur = nx[0]; left.discard(cur); r.append(cur)
        if len(r) > 5: runs.append(r + [s])
    runs = [np.array(r, float) for r in runs if len(r) > 3]
    changed = True
    while changed and len(runs) > 1:
        changed = False; best = (.80, None)
        for i in range(len(runs)):
            for j in range(i + 1, len(runs)):
                for a in (0, 1):
                    for b in (0, 1):
                        p, q = runs[i][::-1] if a == 0 else runs[i], runs[j] if b == 0 else runs[j][::-1]
                        if np.abs(p[-1] - q[0]).max() > 3: continue
                        u, v = p[-1] - p[max(-9, -len(p))], q[min(8, len(q) - 1)] - q[0]; c = float(u @ v / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9))
                        if c > best[0]: best = (c, (i, j, p, q))
        if best[1]: i, j, p, q = best[1]; runs = [r for k, r in enumerate(runs) if k not in (i, j)] + [np.vstack([p, q])]; changed = True
    return sorted(runs, key=len, reverse=True)


def line_of(run, dist, dens):
    y, x = run.T; k = min(2., len(y) / 6); ys, xs = (nd.gaussian_filter1d(v, k, mode='nearest') for v in (y, x)); at = np.array([ys, xs])
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(ys), np.diff(xs)))])
    return dict(x=np.round(xs, 2).tolist(), y=np.round(ys, 2).tolist(), length=round(float(s[-1]), 2),
                width=np.round(2 * nd.map_coordinates(dist, at, order=1, mode='nearest'), 2).tolist(), density=np.round(nd.map_coordinates(dens, at, order=1, mode='nearest'), 3).tolist())


def sort_of(m, lines, holes):
    h, w = m.shape; area = int(m.sum()); yx = np.argwhere(m); c = np.cov(yx.T) + np.eye(2) / 12 if len(yx) > 2 else np.eye(2); e = np.sqrt(np.linalg.eigvalsh(c)); long = float(e[1] / max(e[0], 1e-6)); size = max(h, w); wide = 2 * area / max(1, sum(l['length'] for l in lines)) / 2 if lines else size
    n = len(lines); full = area / (h * w)
    if holes and n <= 2 and size > 4 * wide * .6: return 'ring', long
    if n <= 1 and long < 2.3 and size < 3.2 * wide: return 'dot', long
    if n >= 3 and size < 26 * wide and long < 2: return 'star' if n >= 3 else 'cross', long
    if n == 2 and long < 2.2: return 'cross', long
    if n == 1:
        l = lines[0]; ends = np.hypot(l['x'][-1] - l['x'][0], l['y'][-1] - l['y'][0]); turn = np.unwrap(np.arctan2(np.gradient(nd.gaussian_filter1d(l['y'], 2)), np.gradient(nd.gaussian_filter1d(l['x'], 2)))) if len(l['x']) > 9 else np.zeros(2)
        if abs(turn[-1] - turn[0]) > 5.5 and ends < .5 * l['length']: return 'spiral', long
        return ('dash' if l['length'] < 7 * wide else 'stroke'), long
    return ('tangle' if full > .12 else 'drawing'), long


def intake(path, out, dpi=0, least=6):
    rgb, own = read_page(path); g = rgb @ np.array([.2126, .7152, .0722], np.float32); bare = paper_light(g); dens = np.clip(-np.log10(np.clip(g / np.maximum(bare, 1e-3), 1e-3, 1)), 0, 3)
    t = slant(np.clip(dens - .1, 0, .6)); dens = nd.rotate(dens, t, reshape=False, order=1) if t else dens
    lab, n, low, high = find_ink(dens); base = os.path.splitext(os.path.basename(path))[0]; name = ''.join(c if c.isalnum() or c in '-_' else '_' for c in base)[:60]; folder = os.path.join(out, name); os.makedirs(folder, exist_ok=True)
    page = dict(page=name, pixels=list(dens.shape[::-1]), dpi=dpi or own or None, turned=t, faint=round(low, 3), sure=round(high, 3), marks=[]); H, W = dens.shape
    for i, box in enumerate(nd.find_objects(lab), 1):
        if box is None: continue
        y0, y1, x0, x1 = box[0].start, box[0].stop, box[1].start, box[1].stop; m = lab[box] == i
        if m.sum() < least: continue
        # The cut keeps two pixels round the mark, and hides its neighbours' ink.
        a, b, c, d = max(0, y0 - 2), min(H, y1 + 2), max(0, x0 - 2), min(W, x1 + 2); cut = dens[a:b, c:d].copy(); own_ = nd.binary_dilation(lab[a:b, c:d] == i, EIGHT, 2) & ((lab[a:b, c:d] == i) | (lab[a:b, c:d] == 0)); cut[~own_] = 0
        # Middle line and width from where the ink is over half its own depth, so that a soft edge does not widen it.
        deep = np.percentile(cut[cut > low], 90); f = np.pad(np.kron(cut, np.ones((1, 1))), 0); core = f > .5 * deep; big = core.sum() > 2.5e6
        up = 2 if core.sum() < 4e4 else 1; z = nd.zoom(f, up, order=1) if up > 1 else f; core = z > .5 * deep; dist = nd.distance_transform_edt(core) / up; lines = []
        if not big and core.any():
            for r in paths(thin(core))[:200]:
                l = line_of(r, dist, z)
                l['x'] = [round(v / up, 2) for v in l['x']]; l['y'] = [round(v / up, 2) for v in l['y']]; l['length'] = round(l['length'] / up, 2)
                if l['length'] > 1.2 * max(l['width']) or not lines: lines.append(l)
        holes = int(nd.label(~np.pad(core, 1))[1] - 1); kind, long = sort_of(cut > .5 * deep, lines, holes); edge = x0 <= 1 or y0 <= 1 or x1 >= W - 1 or y1 >= H - 1
        rec = dict(id='%s-%04d' % (name, len(page['marks'])), kind=kind, at=[c, a], size=[d - c, b - a], ink=round(float(cut.sum()), 2), deepest=round(float(cut.max()), 3), long=round(long, 2), holes=holes, touches_edge=bool(edge), lines=lines)
        if lines and kind in ('stroke', 'dash'):
            l = lines[0]; w_, q = np.array(l['width']), np.array(l['density']); cut_ = slice(max(1, len(w_) // 8), -max(1, len(w_) // 8)); mw, md = float(np.median(w_[cut_])), float(np.median(q[cut_]))
            k = max(2, len(w_) // 12); rec['pen'] = dict(width=round(mw, 2), start=round(float(np.mean(w_[1:1 + k]) / mw), 2), end=round(float(np.mean(w_[-1 - k:-1]) / mw), 2), pressure=[round(float(v), 2) for v in (w_ / mw * q / max(md, 1e-3))[::max(1, len(w_) // 32)]], vary=round(float(np.std(w_[cut_]) / mw), 3))
        rec['doubt'] = [s for s, v in (('cut by the edge of the page', edge), ('many lines in one: perhaps several marks', len(lines) > 12), ('too large for a middle line', big)) if v]
        Image.fromarray((np.clip(cut / 2, 0, 1) * 65535).astype(np.uint16)).save(os.path.join(folder, rec['id'] + '.png')); page['marks'].append(rec)
    quick(page); json.dump(page, open(os.path.join(folder, 'marks.json'), 'w'), indent=0); sheet(page, folder); return page


def quick(page):
    p = [m for m in page['marks'] if 'pen' in m]
    if len(p) < 4: return
    order = lambda v: np.argsort(np.argsort(v)) / (len(v) - 1); s = (2 - order([m['pen']['width'] for m in p]) - order([m['deepest'] for m in p]) + (1 - order([m['pen']['vary'] for m in p]))) / 3
    for m, v in zip(p, s): m['pen']['quick_guess'] = round(float(v), 2)


def sheet(page, folder, side=96, across=16):
    ms = sorted(page['marks'], key=lambda m: (m['kind'], -m['ink']))[:across * 40]
    if not ms: return
    rows = -(-len(ms) // across); a = np.full((rows * side, across * side), 238, np.uint8)
    for k, m in enumerate(ms):
        q = np.asarray(Image.open(os.path.join(folder, m['id'] + '.png'))).astype(np.float32) / 65535 * 2; s = min(1, (side - 8) / max(q.shape)); im = Image.fromarray((238 * 10 ** -q).astype(np.uint8)); im = im.resize((max(1, round(q.shape[1] * s)), max(1, round(q.shape[0] * s))), Image.LANCZOS) if s < 1 else im
        y, x = k // across * side + (side - im.height) // 2, k % across * side + (side - im.width) // 2; a[y:y + im.height, x:x + im.width] = np.asarray(im)
    Image.fromarray(a).save(os.path.join(folder, 'contact.png'))


def test():
    """Known strokes and dots on a paper with grain, uneven light and a stain, saved as a camera would."""
    import tempfile; rng = np.random.default_rng(4); H, W = 1500, 2100; yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); dens = np.zeros((H, W), np.float32); truth = []
    def lay(px, py, w, d):
        x0, x1, y0, y1 = int(px.min() - 14), int(px.max() + 15), int(py.min() - 14), int(py.max() + 15); X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]; best = np.zeros(X.shape, np.float32)
        for a, b, r, q in zip(px, py, w / 2, d): best = np.maximum(best, q * np.clip(r + .5 - np.hypot(X - a, Y - b), 0, 1))
        dens[y0:y1, x0:x1] = np.maximum(dens[y0:y1, x0:x1], best)
    for i in range(60):
        cx, cy = 130 + (i % 10) * 200, 120 + (i // 10) * 230
        if i % 3 == 0: w = rng.uniform(5, 14); d = rng.uniform(.5, 1.2); lay(np.array([cx]), np.array([cy]), np.array([w]), np.array([d])); truth.append(('dot', cx, cy, w, d, 0))
        else:
            t = np.linspace(0, 1, 400); L = rng.uniform(70, 150); a = rng.uniform(0, 3.1); bend = rng.uniform(-30, 30); u, v = (t - .5) * L, bend * (4 * t * (1 - t) - .5); w0 = rng.uniform(4, 9); d0 = rng.uniform(.4, 1.1); w = w0 * (1.15 - .5 * t); lay(cx + u * np.cos(a) - v * np.sin(a), cy + u * np.sin(a) + v * np.cos(a), w, np.full(400, d0)); truth.append(('stroke', cx, cy, w0 * .9, d0, float(np.hypot(np.diff(u), np.diff(v)).sum())))
    light = .82 * (1 - .22 * (xx / W) - .12 * (yy / H) ** 2) * (1 - .16 * np.exp(-((xx - 1500) ** 2 + (yy - 500) ** 2) / 2 / 260 ** 2)); g = light * 10 ** -nd.gaussian_filter(dens, .7) * (1 + .015 * nd.gaussian_filter(rng.normal(size=(H, W)), 1) * 3) + rng.normal(size=(H, W)) * .004
    s = np.clip(g, 0, 1); s = np.where(s <= .0031308, 12.92 * s, 1.055 * s ** (1 / 2.4) - .055); page = (np.clip(s, 0, 1) * 255).astype(np.uint8)
    with tempfile.TemporaryDirectory() as t:
        Image.fromarray(np.stack([page] * 3, -1)).save(t + '/page.png'); got = intake(t + '/page.png', t + '/out')
    ok = 0; ew, ed, el, kinds = [], [], [], 0
    for kind, x, y, w, d, L in truth:
        m = min(got['marks'], key=lambda m: abs(m['at'][0] + m['size'][0] / 2 - x) + abs(m['at'][1] + m['size'][1] / 2 - y), default=None)
        if m is None or abs(m['at'][0] + m['size'][0] / 2 - x) > 45: continue
        ok += 1; kinds += m['kind'] == kind or kind == 'stroke' and m['kind'] == 'dash'; ed.append(m['deepest'] / d - 1)
        if kind == 'stroke' and m['lines']: ew.append(float(np.median(m['lines'][0]['width'])) / w - 1); el.append((m['lines'][0]['length'] + w) / L - 1)
    r = dict(put_in=len(truth), came_out=len(got['marks']), found=ok, right_kind=kinds, width_error=round(float(np.sqrt(np.mean(np.square(ew)))), 3), density_error=round(float(np.sqrt(np.mean(np.square(ed)))), 3), length_error=round(float(np.sqrt(np.mean(np.square(el)))), 3)); print(json.dumps(r))
    assert r['came_out'] == r['put_in'] == r['found'] and kinds >= .95 * len(truth) and r['width_error'] < .12 and r['density_error'] < .15 and r['length_error'] < .08, r


if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('page', nargs='?'); p.add_argument('out', nargs='?'); p.add_argument('--dpi', type=float, default=0); p.add_argument('--least', type=int, default=6); p.add_argument('--test', action='store_true'); a = p.parse_args()
    if a.test: test(); sys.exit()
    if not a.page or not a.out: p.error('a page and an out folder are needed')
    for f in ([a.page] if os.path.isfile(a.page) else sorted(os.path.join(a.page, f) for f in os.listdir(a.page) if f.lower().endswith(KINDS))):
        r = intake(f, a.out, a.dpi, a.least); c = {}
        for m in r['marks']: c[m['kind']] = c.get(m['kind'], 0) + 1
        print(r['page'], 'turned', r['turned'], 'marks', len(r['marks']), c)
