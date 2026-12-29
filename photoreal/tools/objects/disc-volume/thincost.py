"""Samples a ray against error for the thin hero, noise and stored pattern. python thincost.py [width]. Error: rms of ln(brightness) after a 3x3 mean, on lit gas.
Light delay is off in all of them, so that every row shows the same moment."""
import sys
import numpy as np
from scipy.ndimage import uniform_filter
import link, shots as S, model as M, march as X, develop as V


def main(w=320):
    w = int(w); h = w * 9 // 16; sc = X.Scene(M.Disc(**S.HERO), light=False, nr=128, npn=512, nq=48); T = lambda i: uniform_filter(i @ V.LUMA, 3)
    for view in ('v30', 'v5'):
        v = dict(S.VIEWS[view]); eye = X.orbit_eye(v.pop('dist'), v.pop('inc')); sc.map = X.NOMAP; ref = None
        for name, st, k in (('fine', None, dict(step=.4, dtau=.15, err=.005)), ('coarse', None, dict(step=1.6, dtau=.8, err=.02, skin=.4)), ('coarser', None, dict(step=2.6, dtau=1.2, err=.02, skin=.7)), 
                            ('stored 5 heights, coarser', dict(nz=5, nr=1024, npn=3072, fine=99, shear=6., gas=True), dict(step=2.6, dtau=1.2, err=.02, skin=.7)), ('stored 1 height, coarser', dict(nz=1, nr=1024, npn=3072, fine=99, shear=6., gas=True), dict(step=2.6, dtau=1.2, err=.02, skin=.7))):
            sc.map = X.NOMAP
            if st: sc.store(delay=np.linalg.norm(eye), **st)
            im, tr, D, rec, cn = sc.shoot(eye, w=w, h=h, leap=True, delay=False, **{**v, **k})[1]; t = T(im); ref = t if ref is None else ref; m = ref > .01 * np.percentile(ref, 99); n = cn[..., :].sum(0) / (w * h); lit = (np.count_nonzero(m) / m.size)
            print(f"{view} {name:26s} gas samples a ray {n[0]:.0f}, leaps {n[2]:.0f}, knots {n[1]:.0f}; error {np.std(np.log(t[m] / ref[m])):.3f}, light {t.mean() / ref.mean():.3f}, lit share of frame {lit:.2f}", flush=True)


if __name__ == '__main__': main(*sys.argv[1:])
