"""GPU picture against the Python one, same rays. python gpu/match.py DATA/VIEW [name before the tag, gpu-]"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter
import develop as V, shots as S

if __name__ == '__main__':
    d = sys.argv[1]; name = sys.argv[2] if len(sys.argv) > 2 else 'gpu-'; P = []
    for q in json.load(open(d + '/meta.json'))['refs']:
        if not os.path.exists(f"{d}/{name}{q['tag']}.bin"): continue
        s = (q['h'], q['w']); a = np.fromfile(f"{d}/ref-{q['tag']}.bin", '<f4').reshape(*s, 3); b = np.fromfile(f"{d}/{name}{q['tag']}.bin", '<f4').reshape(*s, 4)[..., :3]; la, lb = a @ V.LUMA, b @ V.LUMA; t = np.nanpercentile(la, 99); k = la > 1e-2 * t; e = V.high(a, S.TONES['thin']['at'])
        for n in (1, 3): L = lambda x: np.log(uniform_filter(np.nan_to_num(x), n) + 1e-3 * t); x = (L(lb) - L(la))[k]; print(q['tag'], f'{n}x{n}', 'rms', x.std().round(3), 'median abs', np.median(abs(x)).round(4), 'light', (b[k].mean() / a[k].mean()).round(4), 'nan', int(np.isnan(b).sum()))
        P.append(np.concatenate([V.develop(i, None, exposure=e, **S.TONE)[0] for i in (a, np.nan_to_num(b))], 1)); Image.fromarray(P[-1]).save(f"{d}/match-{name}{q['tag']}.png")
