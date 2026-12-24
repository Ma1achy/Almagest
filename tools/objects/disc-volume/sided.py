"""One-sided brightness on the line through the hole, in linear light of all colours, against theory. A smooth, very flat disc, so that only the
shift makes the two sides differ; the innermost radius must stay clear of the last stable orbit, where a smooth disc gives no light. python sided.py"""
import math
import numpy as np
import link, model as M, march as X, shots as S, units as U, disc as D, rays as R


def line(disc, band, r0, w=1600, inc=74., dist=1500., **k):
    """Left and right light where the line crosses radius r0 (mean of 3 rows), with g there."""
    s = X.Scene(disc, band=band, nr=64, npn=4 if disc.F[16] == 0 else 448, nq=56); fov = 2 * math.degrees(math.atan(45 / dist)); cam, (im, tr, d, rec, cn) = s.shoot(X.orbit_eye(dist, inc, 90.), fov=fov, w=w, h=3, step=.2, dtau=.1, **k); I = im[..., 1].mean(0); r = rec[1, :, 0]; g = rec[1, :, 1]; c = w // 2; out = []
    for q in r0:
        a = [min((i for i in side if r[i] > 0), key=lambda i: abs(r[i] - q)) for side in (range(0, c), range(c, w))]; out.append((I[a[0]] / I[a[1]], g[a[0]], g[a[1]], r[a[0]], r[a[1]]))
    return out


if __name__ == '__main__':
    q = (8., 10., 20.); h = {k: S.HERO[k] for k in ('m', 'lam', 'a', 'rout')}; flat = lambda **k: M.Disc(**h, h=.002, sig=(0., 0.), sig_t=0., hump=0., irr=0., tear=0., haze=0., deta=0., **k); a = h['a']
    def quiet(d): d.R[:, 3:5] = 0; return d
    print('r   left/right  g left  g right  (gL/gR)^4  exact g ratio^4')
    for band in ('total',):
        for t, (v, gl, gr, rl, rr) in zip(q, line(quiet(flat(limb=0.)), band, q)):
            p = 45 / 800; x = np.array([-1., 1.]) * t; b = np.linspace(-40, 40, 16001); ry, st = D.trace(R.camera_infinity(b, 0 * b, math.radians(74.), a), a, 40, None, 60., 1); R1, G1, H1 = st['R'][0], st['g'][0], st['hit'][0]; e = [max((G1[k] if q_ else 1 / G1[k]) for k in [np.where(H1 & sd)[0][np.argmin(abs(R1[H1 & sd] - t))]]) for sd, q_ in ((b < 0, 1), (b > 0, 1))]
            print(f'{band} {t:4.0f}  {v:.3f}  {gl:.4f}  {gr:.4f}  {(gl / gr)**4:.3f}  {(e[0] / e[1])**4:.3f}  (at r {rl:.2f}, {rr:.2f})')
