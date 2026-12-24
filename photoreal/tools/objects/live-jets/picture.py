"""Linear shots of shoot.mjs -> pictures, developed as a camera would: glare, exposure, film curve (../jets-2/develop.py).

  python3 picture.py SHOT.f32 OUT.png [expo=E] [pct=99.5] [without=OTHER.f32] [crop=x,y,w,h] [wing=.08] [gain=1]
without: subtract another shot (the same view without its flow) to see or measure the flow's light alone."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'jets-2'))
WHITE = np.array([.828, 1.009, 1.291], np.float32)  # spectra.ts VISIBLE_WEIGHTS: a 5900 K black body is neutral


def load(path):
    m = json.load(open(path[:-4] + '.json')); return np.fromfile(path, np.float32).reshape(m['shape']).transpose(1, 2, 0), m


def D_save(rgb, path):
    import develop as D; D.save(np.maximum(rgb * WHITE, 0), path)


def main(a):
    import develop as D
    o = dict(x.split('=', 1) for x in a[2:]); im, m = load(a[0])
    if 'without' in o: im = im - load(o['without'])[0]
    print(os.path.basename(a[0]), 'sum', im.sum((0, 1)), 'peak', im.max((0, 1)), 'median', np.median(im, (0, 1)))
    if 'crop' in o: x, y, w, h = map(int, o['crop'].split(',')); im = im[y:y + h, x:x + w]
    im = np.maximum(im * WHITE, 0); lum = im.max(-1); e = float(o.get('expo', 0)) or 1.2 / np.percentile(lum[lum > 0], float(o.get('pct', 99.5))); print('exposure', e)
    D.save(D.glare(im, wing=float(o.get('wing', .08))) * e * float(o.get('gain', 1)), a[1])


if __name__ == '__main__': main(sys.argv[1:])
