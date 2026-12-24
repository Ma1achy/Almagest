#!/usr/bin/env python3
"""
Last pass over the cut marks: clean.py <out folder of sheets.py>. Takes away what is left of the print: bits thinner than the pen ever is (1.15 points; the owner's
thinnest dot is 2.5 across) that lie on a box's frame or in its label, and, outside the boxes, the hair lines round printed photographs. Everything taken is counted.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
# Struck out by the owner, or under the note "I don't like these" on sheet 18: kept in the archive, used nowhere. The notes themselves are writing, not marks.
REFUSED = {'NR', 'PR'}; NOTES = {'EXTRA18'}; FOLDS = {'D5835-1', 'D5835-14'}  # the last two are the fold of a doodle page
O = sys.argv[1]; E8 = np.ones((3, 3), int); gone = {}; refused = []
for f in sorted(glob.glob(os.path.join(O, 'records', 'sheet-*.json'))):
    j = json.load(open(f)); keep = []
    for m in j['marks']:
        if m['id'].split('-')[0] in REFUSED | NOTES or m['id'] in FOLDS: refused.append(m['id']); os.remove(os.path.join(O, 'marks', m['id'] + '.png')); continue
        k = m.get('px_per_pt') or 0
        if not k: keep.append(m); continue
        p = os.path.join(O, 'marks', m['id'] + '.png'); raw = np.asarray(Image.open(p)); d = raw.astype(np.float32) / 65535 * 2; lab, n = nd.label(d > .2, E8); bad = np.zeros(d.shape, bool); box = m.get('box')
        for i, o in enumerate(nd.find_objects(lab), 1):
            q = lab[o] == i; thick = 2 * nd.distance_transform_edt(np.pad(q, 1)).max() / k; h, w = q.shape; cy, cx = (o[0].start + o[0].stop) / 2, (o[1].start + o[1].stop) / 2
            if box:
                x, y, W, H = box; frame = min(abs(cx - x), abs(cx - x - W), abs(cy - y), abs(cy - y - H)) < 2.6 * k; label = cx < x + 34 * k and cy < y + 13 * k; end = cy > y + H - 11 * k and (cx < x + 22 * k or cx > x + W - 16 * k) and W > 2 * H
                if thick < 1.15 and (frame and min(h, w) < 1.8 * k or label and max(h, w) < 26 * k or end and max(h, w) < 20 * k): bad[o] |= q
            elif thick < 1.4 and max(h, w) > 6 * min(h, w) or thick < 1.0: bad[o] |= q
        if bad.any():
            wide = nd.binary_dilation(bad, E8, 2) & ~nd.binary_dilation((lab > 0) & ~bad, E8, 1); raw = np.where(wide, 0, raw).astype(np.uint16); Image.fromarray(raw).save(p); gone[m['id']] = int(bad.sum()); m['lines'] = [l for l in m['lines'] if not wide[int(np.clip(l['y'][len(l['y']) // 2], 0, d.shape[0] - 1)), int(np.clip(l['x'][len(l['x']) // 2], 0, d.shape[1] - 1))]]
        if box or (raw > 9000).sum() > 60: keep.append(m)
        else: os.remove(p)
    j['marks'] = keep; json.dump(j, open(f, 'w'))
print('left out at the owner\'s wish', len(refused)); print('marks cleaned', len(gone), 'pixels taken', sum(gone.values()))
