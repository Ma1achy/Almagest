"""The same piece seen by a CPU march of the engine's own texels, to judge a shot against and to try a look without the wait.

  python3 twin.py PIECE.flow OUT.png [along=x,y,z] [up=x,y,z] [width=cells] [w=1600] [h=900] [rows=JSON] [linear=1]
Parallel rays, one light per line group. `rows`: band flux of the three groups (spectra.ts flowLineRows); the default is
the opening view's F625W, F555W, F475W. linear=1 reads as the engine does, else a smooth cubic."""
import json, os, sys
import numpy as np
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'jets-2')]
from cost import read
ROWS = [.4791, .1146, .1432, 0, .6058, .01426, .0228, 0, 0, .6099, .4763, 0]


def light(h, L): v = L[0][..., :3].astype(np.float32) / 255; return np.where(v > 0, 10**((v - 1) * h['decades']), 0) * np.array(h['share'], np.float32) * np.array(h['lines'], np.float32)


def shot(path, along=(.25, 1, .3), up=(0, 0, 1), width=None, w=1600, h=900, rows=ROWS, cubic=False, spp=2, step=1.):
    from march import flat, render
    head, L = read(path); v = light(head, L); nz, ny, nx = v.shape[:3]; v = np.concatenate([v, np.zeros(v.shape[:3] + (1,), np.float32)], -1); cam, half = flat([nx / 2, ny / 2, nz / 2], along, up, width or nx * 1.12); im = render(v, (0, 0, 0), cam, w, h, spp, step, cubic, half); return im[..., :3] @ np.array(rows, np.float32).reshape(3, 4)[:, :3]


if __name__ == '__main__':
    from picture import D_save
    import develop as D
    a = sys.argv; o = dict(x.split('=', 1) for x in a[3:]); V = lambda k, d: tuple(float(x) for x in o[k].split(',')) if k in o else d
    im = shot(a[1], V('along', (.25, 1, .3)), V('up', (0, 0, 1)), float(o['width']) if 'width' in o else None, int(o.get('w', 1600)), int(o.get('h', 900)), json.loads(o['rows']) if 'rows' in o else ROWS, 'linear' not in o)
    lum = im.max(-1); D_save(D.glare(im, wing=.08) * 1.2 / np.percentile(lum[lum > lum.max() * 1e-4], 98.5), a[2])
