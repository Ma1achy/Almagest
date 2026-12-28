#!/usr/bin/env python3
"""
The owner's 27 drawing sheets and two doodle pages: photographs in, every drawing out at full size, ink kept as density.

  python3 -I sheets.py <folder of the archive> <out folder> [sheet numbers, or d for the doodle pages]

The archive is only read. Steps: the four black corner squares give the first placing; the dashed boxes, compared with the blank sheet, then give every
box its own small shift (the paper bends); the light on the page is fitted on bare paper only and divided out; the print is taken off as density, so that ink
over a dashed line stays whole; a mark that runs over its box is followed outside. Roles and tags are the owner's own, from manifest.json.
"""
import glob, importlib.util, json, os, sys
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as nd
_s = importlib.util.spec_from_file_location('intake', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'intake.py')); I = importlib.util.module_from_spec(_s); _s.loader.exec_module(I)

R = 4.0        # pixels a point on the straightened page; the photographs have about 2.9, so nothing is lost
PAD = 9.0      # points kept round a box, for marks that run over
EIGHT = np.ones((3, 3), int)


def photo(path):
    with Image.open(path) as im: rgb = np.asarray(ImageOps.exif_transpose(im).convert('RGB'), np.float32) / 255
    lin = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4); return (lin @ np.array([.2126, .7152, .0722])).astype(np.float32), rgb


def solve(src, dst):
    """The flat-to-flat map that takes src to dst, least squares."""
    A = []
    for (x, y), (u, v) in zip(src, dst): A += [[x, y, 1, 0, 0, 0, -u * x, -u * y, -u], [0, 0, 0, x, y, 1, -v * x, -v * y, -v]]
    A = np.array(A, float); s = np.abs(A).max(0) + 1e-12; return (np.linalg.svd(A / s)[2][-1] / s).reshape(3, 3)


def go(H, p): q = np.c_[p, np.ones(len(p))] @ H.T; return q[:, :2] / q[:, 2:]


def squares(g):
    b = nd.gaussian_filter(g, 25); lab, n = nd.label(g < .3 * b, EIGHT); out = []
    for i, o in enumerate(nd.find_objects(lab), 1):
        h, w = o[0].stop - o[0].start, o[1].stop - o[1].start
        if not (22 < h < 90 and .68 < w / h < 1.47): continue
        a = (lab[o] == i).sum()
        if a / (h * w) > .74: out.append(np.array(nd.center_of_mass(lab[o] == i))[::-1] + [o[1].start, o[0].start])
    return np.array(out).reshape(-1, 2)


def first_place(g, blank, PW, PH):
    """Tries every set of three or four squares as corners, all four turns, and keeps the one whose print agrees best with the blank sheet."""
    from itertools import combinations, permutations
    c = squares(g); m = np.array([[26, 26], [PW - 26, 26], [PW - 26, PH - 26], [26, PH - 26]], float); small = nd.zoom(blank, .5, order=1); hp = lambda a: a - nd.gaussian_filter(a, 9); t = hp(small); best = (-1, None)
    yy, xx = np.mgrid[0:t.shape[0], 0:t.shape[1]]; pts = np.c_[xx.ravel(), yy.ravel()].astype(float); gs = nd.gaussian_filter(g, 1.3); sets = []
    size = lambda q: abs(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])) / 2
    for q in combinations(range(len(c)), 4):
        p = c[list(q)]; v = p - p.mean(0); p = p[np.argsort(np.arctan2(v[:, 1], v[:, 0]))]; sets.append((size(p), p))
    for q in permutations(range(len(c)), 3) if len(c) < 9 else []:  # three squares, the fourth from them
        a, b, d = c[list(q)]; u, v = a - b, d - b
        if abs(u @ v) < .12 * np.hypot(*u) * np.hypot(*v) and u[0] * v[1] - u[1] * v[0] < 0: p = np.array([a, b, d, a + d - b]); sets.append((.97 * size(p), p))
    for area, p in sorted(sets, key=lambda s: -s[0])[:14]:
        for k in range(4):
            H = solve(m, np.roll(p, k, 0)); q = go(H, pts); s = hp(nd.map_coordinates(gs, [q[:, 1], q[:, 0]], order=1, mode='nearest').reshape(t.shape)); v = float((s * t).sum() / np.sqrt((s * s).sum() * (t * t).sum()))
            if v > best[0]: best = (v, H)
    return best


def straighten(g, H, shape, shift=None):
    h, w = shape; out = np.empty(shape, np.float32); f = nd.spline_filter(g, 3, output=np.float32)
    for y in range(0, h, 256):
        yy, xx = np.mgrid[y:min(h, y + 256), 0:w].astype(np.float32); X, Y = (xx + .5) / R, (yy + .5) / R
        if shift is not None: X = X + shift[0][y:y + 256]; Y = Y + shift[1][y:y + 256]
        q = go(H, np.c_[X.ravel(), Y.ravel()]); out[y:y + 256] = nd.map_coordinates(f, [q[:, 1] - .5, q[:, 0] - .5], order=3, prefilter=False, mode='nearest').reshape(yy.shape)
    return np.clip(out, 1e-4, 1)


def bend(page, blank, boxes, PH):
    """Shift of each box corner against the blank sheet, in points, spread smoothly over the page."""
    hp = lambda a: a - nd.gaussian_filter(a, 6); p, t = hp(np.log(page)), hp(np.log(np.maximum(blank, .02))); p = np.clip(p, -.35, .2); t = np.clip(t, -.35, .2); k, s = int(9 * R), int(4 * R); at, d, ok = [], [], []
    for _, x, y, w, h in boxes:
        for u in (x, x + w / 2, x + w):
            for v in (PH - y - h, PH - y - h / 2, PH - y):
                cx, cy = int(u * R), int(v * R)
                if cy - k - s < 0 or cx - k - s < 0 or cy + k + s >= p.shape[0] or cx + k + s >= p.shape[1]: continue
                a = t[cy - k:cy + k, cx - k:cx + k]
                if (a < -.08).sum() < 60: continue
                b = p[cy - k - s:cy + k + s, cx - k - s:cx + k + s]; top = np.fft.irfft2(np.fft.rfft2(b) * np.conj(np.fft.rfft2(a, b.shape)), b.shape)[:2 * s + 1, :2 * s + 1]
                e = nd.uniform_filter(b * b, 2 * k)[k:k + 2 * s + 1, k:k + 2 * s + 1] * 4 * k * k; c = top / np.sqrt(np.maximum(e, 1e-9) * (a * a).sum()); j, i = np.unravel_index(c.argmax(), c.shape)
                at.append((cx, cy)); d.append(((i - s) / R, (j - s) / R)); ok.append(float(c[j, i]))
    at, d, ok = np.array(at, float), np.array(d), np.array(ok); X = np.c_[np.ones(len(at)), at / 1000, (at / 1000) ** 2, at[:, :1] * at[:, 1:] / 1e6]; w = np.where(ok > .25, ok, 0)
    for _ in range(6):  # a smooth bend first; corners that disagree with it (covered with ink) lose their say
        c = np.linalg.lstsq(X * w[:, None], d * w[:, None], rcond=None)[0]; r = np.hypot(*(d - X @ c).T); w = np.where(ok > .25, ok, 0) * np.exp(-(r / .8) ** 2)
    good = w > .1; q = d - X @ c; H, W = page.shape; g = 48; yy, xx = np.mgrid[0:H // g + 2, 0:W // g + 2] * float(g); F = np.stack([np.ones_like(xx), xx / 1000, yy / 1000, (xx / 1000) ** 2, (yy / 1000) ** 2, xx * yy / 1e6], -1) @ c; n, m = np.zeros(xx.shape + (2,)), np.full(xx.shape, .15)
    for a, e, v in zip(at[good], q[good], w[good]): k_ = v * np.exp(-((xx - a[0]) ** 2 + (yy - a[1]) ** 2) / (2 * (28 * R) ** 2)); n += k_[..., None] * e; m += k_
    F += n / m[..., None]; Y, Xx = np.meshgrid(np.arange(H) / g, np.arange(W) / g, indexing='ij'); S = [nd.map_coordinates(F[..., i], [Y, Xx], order=1).astype(np.float32) for i in (0, 1)]; left = np.hypot(*(d[good] - np.array([[S[0][int(y), int(x)], S[1][int(y), int(x)]] for x, y in at[good]])).T) if good.any() else np.zeros(1)
    return S, float(np.sqrt((left ** 2).mean())), int(good.sum())


def paper(page, busy):
    """Light on the page from bare paper only: a mean over what is not ink, not print."""
    s = 8; h, w = page.shape[0] // s * s, page.shape[1] // s * s; free = ~nd.binary_dilation(busy, EIGHT, 6); a = np.where(free, page, 0)[:h, :w].reshape(h // s, s, w // s, s).sum((1, 3)); n = free[:h, :w].reshape(h // s, s, w // s, s).sum((1, 3)).astype(np.float32); out, left = np.zeros_like(a), np.ones_like(a)
    for r in (3, 8, 20, 60): b, m = nd.gaussian_filter(a, r), nd.gaussian_filter(n, r); k = left * np.clip(m / (.25 * s * s), 0, 1); out += k * b / np.maximum(m, 1e-6); left -= k
    out /= np.maximum(1 - left, 1e-3); yy, xx = np.meshgrid((np.arange(page.shape[0]) + .5) / s - .5, (np.arange(page.shape[1]) + .5) / s - .5, indexing='ij'); return nd.map_coordinates(out, [yy, xx], order=1, mode='nearest').astype(np.float32)


def lines_of(cut):
    if not (cut > .12).any(): return []
    deep = np.percentile(cut[cut > .12], 85); z = nd.zoom(cut, 2, order=1); core = z > .5 * deep; lab, n = nd.label(core, EIGHT); out = []; dist = nd.distance_transform_edt(np.pad(core, 1))[1:-1, 1:-1]
    for i, o in enumerate(nd.find_objects(lab), 1):
        m = lab[o] == i
        if m.sum() < 24: continue
        off = np.array([o[0].start, o[1].start]); mine = 0
        for r in I.paths(I.thin(m))[:160]:
            l = I.line_of(r + off, dist, z); q = {k: [round(v / 2, 2) for v in l[k]] for k in ('x', 'y', 'width')}; q['density'] = l['density']; q['length'] = round(l['length'] / 2, 2); w = float(np.median(q['width']))
            if q['length'] < 1.1 * w and mine: continue
            # Which end is the start: the pen lands heavy and lifts thin (the habit of the clean strokes). Only a likely order.
            k = max(2, len(q['width']) // 8); a, b = np.mean(q['width'][1:1 + k]) * np.mean(q['density'][1:1 + k]), np.mean(q['width'][-1 - k:-1]) * np.mean(q['density'][-1 - k:-1]); sure = abs(a - b) / max(a + b, 1e-6) * 2
            if b > a:
                for s in ('x', 'y', 'width', 'density'): q[s] = q[s][::-1]
            q['start_sure'] = round(float(min(1, sure * 2)), 2); q['part'] = i; out.append(q); mine += 1
    return out


def save(folder, name, cut, rec):
    Image.fromarray((np.clip(cut / 2, 0, 1) * 65535).astype(np.uint16)).save(os.path.join(folder, name + '.png')); rec['lines'] = lines_of(cut); w = [np.median(l['width']) for l in rec['lines'] if l['length'] > 5 * np.median(l['width'])]; rec['pen_px'] = round(float(np.median(w)), 2) if w else None; rec['deepest'] = round(float(np.percentile(cut[cut > .12], 95)), 3) if (cut > .12).any() else 0; rec['size'] = list(cut.shape[::-1]); return rec


def tidy(d, noise, least=.085):
    """Ink that is sure, with the faint ink that touches it; the paper's own grain goes."""
    low, high = max(least, 4.5 * noise), max(.24, 9 * noise); lab, n = nd.label(d > low, EIGHT)
    if not n: return np.zeros_like(d), lab, 0
    ids = np.arange(1, n + 1); keep = (nd.maximum(d, lab, ids) > high) & (nd.sum(d > high * .8, lab, ids) >= 5); mask = np.concatenate([[False], keep])[lab]; soft = nd.binary_dilation(mask, EIGHT, 1); return np.where(soft, np.maximum(d - .4 * low, 0), 0).astype(np.float32), np.where(mask, lab, 0), n


def sheet(D, out, k, L, parts):
    PW, PH = L['W'], L['H']; S = L['sheets'][k - 1]; g, _ = photo(os.path.join(D, '1-raw-scans', 'IMG_%d.jpeg' % (5853 + k))); blank = np.asarray(Image.open(os.path.join(out, 'blank', 't-%02d.png' % (k + 1))).convert('L'), np.float32) / 255; blank = blank ** 2.2
    agree, H = first_place(g, blank, PW, PH); shape = (int(PH * R), int(PW * R)); B = np.clip(nd.zoom(blank, (shape[0] / blank.shape[0], shape[1] / blank.shape[1]), order=1), .01, 1); soft = nd.gaussian_filter(B, 1.2); page = straighten(g, H, shape); shift, left, n = bend(page, soft, S['boxes'], PH); page = straighten(g, H, shape, shift); shift2, left, n2 = bend(page, soft, S['boxes'], PH)
    shift = [shift[i] + shift2[i] for i in (0, 1)]; page = straighten(g, H, shape, shift)
    c = go(H, np.array([[300., 400], [310, 400], [300, 410]])); px = float(np.sqrt(abs(np.linalg.det((c[1:] - c[0]) / 10))))
    pr = nd.gaussian_filter(-np.log10(B), .9 * R / px); rough = nd.gaussian_filter(page, 30); light = paper(page, (page < .8 * rough) | (pr > .05)); light = paper(page, (page < .88 * light) | (pr > .05)); d = np.clip(-np.log10(page / light), -.1, 3)
    free = ~nd.binary_dilation((d > .2) | (pr > .03), EIGHT, 5); noise = 1.4826 * float(np.median(np.abs(d[free] - np.median(d[free]))))
    # Print as density: how strong it came out, from printed places that carry no ink; ink over it is far deeper and stays as it is.
    inside = np.zeros(shape, bool)
    for _, x, y, w, h in S['boxes']: inside[int((PH - y - h - 3) * R):int((PH - y + 3) * R), int((x - 3) * R):int((x + w + 3) * R)] = True
    thin = inside & (pr > .1); bare = d[thin] / pr[thin]; q = float(np.clip(np.median(bare[d[thin] < .5]), .7, 1.2)) if thin.any() else 1.; over = nd.maximum_filter(pr, int(2 * 1.4 * R) | 1) * max(q, .5) * 1.25 + .06; near = nd.maximum_filter(pr, int(2 * .9 * R) | 1) > .04; e = np.where(near & (d <= np.minimum(1.25 * over, .72)), 0, d); e = np.where(near & (e > 0) & (d < .5), np.clip((d - .25) / .25, 0, 1) * d, e)
    print_out = ~nd.binary_dilation(inside, EIGHT, int(PAD * R)) & ((nd.maximum_filter(pr, int(6 * R)) > .03) | (nd.maximum_filter(pr, int(44 * R)) > .45)); e[print_out] = 0; edge = int(16 * R); e[:edge] = e[-edge:] = 0; e[:, :edge] = e[:, -edge:] = 0; ink, lab, n = tidy(e, noise)
    # Whose ink: a mark goes whole to the box that holds most of it.
    objs = nd.find_objects(lab); own = {}; boxes = [(b[0], int((PH - b[2] - b[4]) * R), int((PH - b[2]) * R), int(b[1] * R), int((b[1] + b[3]) * R)) for b in S['boxes']]; which = np.zeros(shape, np.int16)
    for i, (_, y0, y1, x0, x1) in enumerate(boxes, 1): which[y0:y1, x0:x1] = i
    tag = np.zeros(shape, bool)
    for _, y0, y1, x0, x1 in boxes: tag[y0:y0 + int(11 * R), x0:x0 + int(32 * R)] = True
    for i, o in enumerate(objs, 1):
        if o is None: continue
        m = lab[o] == i; c = np.bincount(which[o][m], minlength=len(boxes) + 1); j = int(c[1:].argmax()) + 1 if c[1:].any() else 0
        # Specks, and what is left of a printed letter or dash: it lies on print and is nowhere as deep as ink.
        if j and (m.sum() < 14 or near[o][m].mean() > .55 and np.percentile(d[o][m], 90) < .85 or near[o][m].mean() > .9 and m.sum() < 90 or near[o][m].mean() > .75 and tag[o][m].mean() > .9 and m.shape[0] < 8 * R): j = -1
        own.setdefault(j, []).append(i)
    # Two drawings that touch are one piece of ink. If the piece leaves a box with nothing of its own, it is cut where the box begins.
    held = {j: sum(int((lab[objs[i - 1]] == i).sum()) for i in v) for j, v in own.items()}; top = len(objs)
    for i, o in enumerate(objs, 1):
        if o is None: continue
        m = lab[o] == i; c = np.bincount(which[o][m], minlength=len(boxes) + 1); c[0] = 0; first = int(c.argmax())
        for j in np.nonzero(c > .25 * m.sum())[0]:
            if j == first or held.get(j, 0) > .3 * c[j]: continue
            _, y0, y1, x0, x1 = boxes[j - 1]; yy, xx = np.nonzero(m & (which[o] == j)); top += 1; lab[yy + o[0].start, xx + o[1].start] = top; own.setdefault(int(j), []).append(top)
    folder = os.path.join(out, 'marks'); os.makedirs(folder, exist_ok=True); recs = []; pad = int(PAD * R)
    for j, (name, y0, y1, x0, x1) in enumerate(boxes, 1):
        a, b, c, f = max(0, y0 - pad), min(shape[0], y1 + pad), max(0, x0 - pad), min(shape[1], x1 + pad); m = np.isin(lab[a:b, c:f], own.get(j, [])); near_ = nd.binary_dilation(m, EIGHT, 1) & (m | (lab[a:b, c:f] == 0)); cut = np.where(near_, ink[a:b, c:f], 0); runs = bool(m[:pad - 2].any() or m[-pad + 2:].any() or m[:, :pad - 2].any() or m[:, -pad + 2:].any()); p = parts.get(name, {})
        recs.append(save(folder, name, cut, dict(id=name, sheet=k, made=False, role=p.get('role'), tags=p.get('tags', []), box=[pad, pad, x1 - x0, y1 - y0], px_per_pt=R, runs_over=runs)))
    # Drawn outside every box, away from print.
    m = np.isin(lab, own.get(0, [])); group, n0 = nd.label(nd.binary_dilation(m, EIGHT, int(2.2 * R)), EIGHT); extra = 0
    for i, o in enumerate(nd.find_objects(group), 1):
        z = m[o] & (group[o] == i)
        if z.sum() < 90 or max(z.shape) < 4 * R: continue
        extra += 1; name = 'EXTRA%d-%d' % (k, extra); recs.append(save(folder, name, np.where(z, ink[o], 0), dict(id=name, sheet=k, made=False, role=None, tags=['drawn outside the boxes'], at=[o[1].start, o[0].start], px_per_pt=R, runs_over=False)))
    Image.fromarray((255 * 10 ** -np.clip(ink, 0, 2)).astype(np.uint8)).resize((shape[1] // 2, shape[0] // 2), Image.LANCZOS).save(os.path.join(out, 'pages', 'sheet-%02d.png' % k))
    print('sheet %d: agrees %.2f, photo %.2f px a point, box corners used %d, left over %.2f pt, grain %.3f, print strength %.2f, boxes %d, outside %d' % (k, agree, px, n2, left, noise, q, len(boxes), extra), flush=True)
    return recs, dict(sheet=k, agrees=round(agree, 3), photo_px_per_pt=round(px, 3), left_pt=round(left, 3), grain=round(noise, 4))


def doodles(D, out):
    recs = []; folder = os.path.join(out, 'marks'); os.makedirs(folder, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(D, '1-raw-scans', 'doodle-pages', '*.jp*g'))):
        g, rgb = photo(f); tag = 'D' + os.path.basename(f)[4:8]
        # Sharp shadows lie on these pages: the paper's light is what is left when everything narrower than a drawn core is filled in.
        light = nd.gaussian_filter(nd.grey_closing(nd.gaussian_filter(g, .8), 71), 2.5); d = np.clip(-np.log10(np.maximum(g, 1e-4) / np.maximum(light, 1e-4)), 0, 3); warm = nd.gaussian_filter(rgb[..., 0] - rgb[..., 2], 2) / np.maximum(nd.gaussian_filter(rgb.sum(-1), 2), .02); leaf = np.repeat(np.repeat(nd.gaussian_filter(rgb[..., 2], 14)[::8, ::8] > .27, 8, 0), 8, 1); leaf = np.pad(leaf, [(0, max(0, g.shape[0] - leaf.shape[0])), (0, max(0, g.shape[1] - leaf.shape[1]))], mode='edge')[:g.shape[0], :g.shape[1]]
        lab, n = nd.label(nd.binary_closing(leaf, EIGHT, 12)); big = np.bincount(lab.ravel())[1:].argmax() + 1; leaf = nd.binary_erosion(nd.binary_fill_holes(lab == big), EIGHT, 22); free = leaf & ~nd.binary_dilation(d > .15, EIGHT, 6); noise = 1.4826 * float(np.median(np.abs(d[free] - np.median(d[free])))); ink, lab, n = tidy(np.where(leaf, d, 0), max(noise, .018), .16); m = lab > 0
        # Holes in the paper show the table, which is brown; ink is not. A shadow's edge is pale all over.
        for i, o in enumerate(nd.find_objects(lab), 1):
            if o is None: continue
            q = lab[o] == i
            if (q.sum() > 300 and np.median(warm[o][q]) > .14) or np.percentile(d[o][q], 90) < .42 or q.sum() < 20: m[o] &= ~q
        group, n = nd.label(nd.binary_dilation(m, nd.generate_binary_structure(2, 1), 26), EIGHT); k = 0
        for i, o in enumerate(nd.find_objects(group), 1):
            q = m[o] & (group[o] == i)
            if q.sum() < 250: continue
            k += 1; name = '%s-%d' % (tag, k); y, x = np.nonzero(q); a, b, c, e = max(0, y.min() - 6), y.max() + 7, max(0, x.min() - 6), x.max() + 7; soft = nd.binary_dilation(q, EIGHT, 1); recs.append(save(folder, name, np.where(soft, ink[o], 0)[a:b, c:e], dict(id=name, sheet=tag, made=False, role=None, tags=['doodle page'], at=[o[1].start + int(c), o[0].start + int(a)], runs_over=False)))
        Image.fromarray((255 * 10 ** -np.clip(np.where(m, ink, 0), 0, 2)).astype(np.uint8)).resize((g.shape[1] // 2, g.shape[0] // 2), Image.LANCZOS).save(os.path.join(out, 'pages', tag + '.png')); print(tag, 'drawings', k, 'grain %.3f' % noise, flush=True)
    return recs


if __name__ == '__main__':
    D, out = sys.argv[1:3]; ask = sys.argv[3:]; os.makedirs(os.path.join(out, 'pages'), exist_ok=True); os.makedirs(os.path.join(out, 'records'), exist_ok=True); L = json.load(open(os.path.join(D, '3-cutting-code', 'sheet_layout.json'))); parts = {p['id']: p for p in json.load(open(os.path.join(D, '2-cut-drawings', 'manifest.json')))['parts']}
    for a in ask or [str(i) for i in range(1, 28)] + ['d']:
        if a == 'd': r, info = doodles(D, out), dict(sheet='doodles')
        else: r, info = sheet(D, out, int(a), L, parts)
        json.dump(dict(info=info, marks=r), open(os.path.join(out, 'records', 'sheet-%s.json' % a.zfill(2)), 'w'))
