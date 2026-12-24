"""How well one stored read stands in for the noise. python stored.py OUT view:tx,ty[,tz] name ... Crops at the pixel size of a 1600 px picture, same rays, same steps:
only the pattern or the stepping differs. rms and mean are of ln(brightness) after a 3x3 mean, on lit gas."""
import sys, time, json
import numpy as np
from scipy.ndimage import uniform_filter
import link, shots as S, model as M, march as X, develop as V

SETS = {'noise, leaping': dict(leap=1), '9 heights of 5 octaves': dict(nz=9), '9 of 4 + 4 fine': dict(nz=9, fine=4, nr=512, npn=512), '5 of 3 + 5 fine': dict(nz=5, fine=3, nr=512, npn=512), 'the first, leaping, coarser': dict(leap=1, step=.7, dtau=.6, skin=.2, err=.02), '9 of 4, leaping': dict(nz=9, fine=4, nr=512, npn=512, leap=1), '9 of 4, leaping, coarser': dict(nz=9, fine=4, nr=512, npn=512, leap=1, step=.7, dtau=.6, skin=.2, err=.02), '9 of 4, leaping, coarse': dict(nz=9, fine=4, nr=512, npn=512, leap=1, step=1., dtau=.8, skin=.25, err=.02)}


def main(out, view, at, names=None, w=320, whole=0, step=.4, dtau=.45):
    h = w * 9 // 16; v = dict(S.VIEWS[view]); eye = X.orbit_eye(v['dist'], v['inc']); look = np.array((list(map(float, at.split(','))) + [0.])[:3]) - eye; fov = np.degrees(2 * np.arctan(np.tan(np.radians(v['fov'] / 2)) * (1 if whole else w / 1600))); sc = X.Scene(M.Disc(**S.HERO), nr=112, npn=512, nq=64); rows = []; P = []
    def go(leap=0, step=step, dtau=dtau, skin=.12, err=.005): k = time.time(); _, (im, tr, D, rec, cn) = sc.shoot(eye, look=look, fov=fov, w=w, h=h, step=step, dtau=dtau, skin=skin, err=err, leap=bool(leap)); return im, cn.sum(0) / (w * h), time.time() - k
    go(); ref, n, s = go(); l = ref @ V.LUMA; top = np.percentile(l, 99); L = lambda i: np.log(uniform_filter(i @ V.LUMA, 3) + 1e-3 * top); k = l > 1e-2 * top; e = V.meter(ref, .8); P.append(V.develop(ref, None, exposure=e)[0]); print('noise', n.round(1), f'{s:.1f}s lit {k.mean():.2f}', flush=True)
    for name in names or SETS:
        q = dict(SETS[name]); g = {b: q.pop(b) for b in ('leap', 'step', 'dtau', 'skin', 'err') if b in q}; t = time.time(); sc.store(**q) if q else setattr(sc, 'map', X.NOMAP); t = time.time() - t; im, n, s = go(**g); d = (L(im) - L(ref))[k]; rows.append(dict(name=name, rms=round(float(np.sqrt((d**2).mean())), 3), mean=round(float(np.log(im[k].mean() / ref[k].mean())), 3), samples=n.round(1).tolist(), lay=round(t, 1), sec=round(s, 1))); print(rows[-1], flush=True); P.append(V.develop(im, None, exposure=e)[0])
        S.grid(out, 'stored-' + view, P, 3); json.dump(rows, open(f'{out}/stored-{view}.json', 'w'), indent=1)


if __name__ == '__main__': main(sys.argv[1], *sys.argv[2].split(':'), sys.argv[3:] or None)
