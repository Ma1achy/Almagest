"""Samples per ray against picture error. python cost.py OUT [view]. Error: root mean square of ln(brightness) after a 3x3 mean, over disc
pixels, against a fine march of the same rays."""
import sys, time, json
import numpy as np
from scipy.ndimage import uniform_filter
import link, shots as S, model as M, march as X, develop as V


def main(out, view='hero', w=320):
    h = w * 9 // 16; sc = X.Scene(M.Disc(**S.HERO), nr=128, npn=512, nq=56); v = dict(S.VIEWS[view]); eye = X.orbit_eye(v['dist'], v['inc']); rows = []; P = []
    def go(step, dtau, err=.005, space=.01, ss=1, t=0., octaves=None, baked=False):
        X.OPT[6] = space; o = sc.F[3]
        if octaves: sc.F[3] = octaves
        k = time.time(); _, (im, tr, D, rec, cn) = sc.shoot(eye * (1 + t), fov=v['fov'], w=w, h=h, ss=ss, step=step, dtau=dtau, err=err, baked=baked); X.OPT[6] = .01; sc.F[3] = o; return im, cn[:, 0].sum() / (w * h * ss * ss), cn[:, 1].sum() / (w * h * ss * ss), time.time() - k
    ref, n, kn, s = go(.07, .06, 10.); L = lambda i: np.log(uniform_filter(i @ V.LUMA, 3) + 1e-3 * np.percentile(ref @ V.LUMA, 99)); k = (ref @ V.LUMA) > 2e-3 * np.percentile(ref @ V.LUMA, 99); print('reference', n, 'samples', kn, 'knots', flush=True)
    for name, a in (('sheets', (.24, .3)), ('coarser', (.4, .5, 6.)), ('coarse', (.7, .8, 5.)), ('coarser still', (1.1, 1.2, 4.)), ('cheapest', (1.8, 1.6, 3.)), ('knots 4x closer', (.24, .3, 8., .0025)), ('knots 6x wider', (.24, .3, 8., .06)), ('5 octaves', (.24, .3, 8., .01, 1, 0., 5)), ('3 octaves', (.24, .3, 8., .01, 1, 0., 3)), ('grid only', (.24, .3, 8., .01, 1, 0., None, True)), ('grid only, coarse', (.7, .8, 5., .06, 1, 0., None, True)), ('grid only, coarser still', (1.1, 1.2, 4., .06, 1, 0., None, True))):
        im, n, kn, s = go(*a); e = float(np.sqrt(np.mean((L(im) - L(ref))[k]**2))); b = float(np.mean((L(im) - L(ref))[k])); rows.append(dict(name=name, set=a, samples=round(n, 1), knots=round(kn, 1), rms=round(e, 3), mean=round(b, 3), sec=round(s, 1))); print(rows[-1], flush=True); P.append(V.develop(im, None, ev=.8)[0])
    json.dump(rows, open(f'{out}/cost-{view}.json', 'w'), indent=1); S.grid(out, 'cost-' + view, P, 4)


if __name__ == '__main__': main(*sys.argv[1:])
