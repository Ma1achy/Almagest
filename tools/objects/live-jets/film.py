"""The approach film: does anything pop when points become a volume?

  python3 film.py jobs JOBS.json [n=25] [from=32] [to=76] [w=160] [h=90]     then shoot.mjs JOBS.json OUT
  python3 film.py measure JOBS.json OUT SHEET.png
The camera closes in at a steady rate; the jet grows from `from` to `to` pixels, through the hand-over at 40 to 60. Each
frame is shot twice, with the jet and with its light turned off (taking it away would move the near plane, and with it
the stars in front), and the difference is the jet's own light. Light is given times range
squared, so that a steady jet is a flat line. The change between frames is taken after scaling the second frame back to
the first one's size, and is compared with what the same steps do before and after the hand-over."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture import load, D_save
KPC = 2.6 / .55  # overwritten by --kpc


def scene(o):
    kpc = float(o.get('kpc', KPC)); pc = 1e-3 / kpc; c = [float(x) for x in o.get('centre', '%r,0.4,0.02' % (8 / kpc)).split(',')]; return kpc, pc, c


def jobs(path, o):
    n, a, b, w, h = int(o.get('n', 25)), float(o.get('from', 32)), float(o.get('to', 76)), int(o.get('w', 160)), int(o.get('h', 90)); kpc, pc, c = scene(o); L = .6; fov = 20.; f = h / 2 / np.tan(np.radians(fov / 2)); u = np.array([.94, .27, .2]); u /= np.linalg.norm(u); jet = dict(piece='young-star', centre=c, seed=5, axis=[.05, .98, .17], lengthPc=L, lumLsun=float(o.get('lum', 3.)), star=0)
    out = []
    for i, px in enumerate(np.geomspace(a, b, n)):
        d = L * pc * f / px; e = (np.array(c) + u * d).tolist()
        for on in (1, 0): out.append(dict(name='f%02d%s' % (i, 'a' if on else 'b'), params=dict(flows=[jet if on else dict(jet, lumLsun=0)]), look={'from': e, 'at': c, 'fov': fov}, width=w, height=h, px=float(px), range=float(d)))
    json.dump(out, open(path, 'w'))


def zoom(im, k):
    """Scale about the centre by k, light per angle kept as brightness (linear reads)."""
    h, w = im.shape[:2]; y, x = [(np.arange(m) + .5 - m / 2) / k + m / 2 - .5 for m in (h, w)]; y, x = np.clip(y, 0, h - 1.001), np.clip(x, 0, w - 1.001); i, j = y.astype(int), x.astype(int); a, b = (y - i)[:, None, None], (x - j)[None, :, None]
    return (im[i][:, j] * (1 - b) + im[i][:, j + 1] * b) * (1 - a) + (im[i + 1][:, j] * (1 - b) + im[i + 1][:, j + 1] * b) * a


def measure(path, out, sheet):
    J = [j for j in json.load(open(path)) if j['name'].endswith('a')]; F = []
    for j in J: a, b = [load(os.path.join(out, j['name'][:-1] + k + '.f32'))[0] for k in 'ab']; F.append(a - b)
    px, r = [np.array([j[k] for j in J]) for k in ('px', 'range')]; S = np.array([f.sum((0, 1)) for f in F]) * (r**2)[:, None]; S /= S.mean(0); top = [np.percentile(f.max(-1), 99.9) for f in F]; ch = []
    for i in range(len(F) - 1): k = px[i + 1] / px[i]; d = np.abs(zoom(F[i], k) - F[i + 1]).max(-1); ch.append(d.max() / top[i])
    print(' px    light R     G     B    largest change to the next frame (share of the peak)')
    for i in range(len(F)): print('%5.1f  %6.3f %6.3f %6.3f  %s' % (px[i], *S[i], '%.3f' % ch[i] if i < len(ch) else ''))
    m = (px[:-1] >= 40) & (px[1:] <= 60); q = np.array(ch); print('light: spread %.2f%%, largest step %.2f%%' % (100 * np.ptp(S.mean(1)), 100 * np.abs(np.diff(S.mean(1))).max())); print('largest change inside the hand-over %.3f, outside %.3f' % (q[m].max(), q[~m].max()))
    e = 1.2 / np.percentile(F[-1].max(-1), 99.5); pick = np.linspace(0, len(F) - 1, 10).astype(int); h, w = F[0].shape[:2]; k = 3; g = np.concatenate([np.concatenate([np.repeat(np.repeat(F[i], k, 0), k, 1) for i in pick[a:a + 5]], 1) for a in (0, 5)], 0); D_save(g * e, sheet)


if __name__ == '__main__':
    a = sys.argv; o = dict(x.split('=', 1) for x in a[3:] if '=' in x)
    jobs(a[2], o) if a[1] == 'jobs' else measure(a[2], a[3], a[4])
