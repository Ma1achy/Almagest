"""Pages of one star, seen from far away along one line of sight and locked on its flare. Object model: cloud/stars-look-3, used as it is.

    STARS_LOOK=<checkout>/photoreal/tools/objects/stars-look python3 star_pages.py OUT W H k0 k1

Page k is 8 / 2^k stellar radii high. Writes OUT/s_KK.npz: vis (rgb, over the disc centre's white), gold (17.1 nm, one number), and the page's scale.
The eye stands 60 radii off: the disc then differs from a view from infinity by 1/60 in the angle at the limb, and f32 still holds 4e-6 radii.
"""
import os, sys, time
import numpy as np
sys.path.insert(0, os.environ['STARS_LOOK'])
import scenes as C
from scenes import *
EYE, TILT, TURN, AGE = 60., .92, .5, .9


def setup():
    L0 = Look(CloseStar(.97, 4570, seed=3), t_hours=0); s = CloseStar(.97, 4570, seed=3); t = (s.cycle * .35 + 3) * 24; L0 = Look(s, t_hours=t); m, ax, sp = region(L0)
    L = Look(CloseStar(.97, 4570, seed=3), t_hours=t, flare=(f32 * 8)(*m, t - AGE, .75 * sp, 1., 0, 0))
    b = np.cross(m, ax); c = np.cos(TURN) * ax + np.sin(TURN) * b; side = np.cross(m, c); view = unit(m * np.cos(TILT) - side * np.sin(TILT)); return L, m, ax, sp, view, side


def camera(m, view, side, sp, k, w, h, ss=2):
    at = m * (1 + .22 * sp); high = 8. / 2**k; return Camera(at + view * EYE, at, np.degrees(2 * np.arctan(high * w / h / 2 / EYE)), w, h, up=side + m * .3, ss=ss)


def threads(L, m, ax, sp, view):
    P = [p for p in L.star.at(L.t / 24)['pairs'] if unit(p.plus + p.minus) @ view > -.35]; P.sort(key=lambda p: -p.area); V = [TH.bundles(L, m, ax, sp, n=130)]; n = 0
    for p in P:
        q = unit(p.plus + p.minus); s = np.linalg.norm(p.plus - p.minus)
        if s < .022 or np.linalg.norm(q - m) < .02 or n > 12: continue
        a = unit(p.plus - p.minus); a = unit(a - q * (a @ q)); n += 1; V += [TH.bundles(L, q, a, s, n=int(np.clip(1500 * s, 18, 130)), seed=n, storm=.55), TH.fans(L, q, a, s, seed=n)]
    return V + [TH.links(L, P), TH.arcade(L)]


if __name__ == '__main__':
    out, w, h, k0, k1 = sys.argv[1], *(int(x) for x in sys.argv[2:6]); os.makedirs(out, exist_ok=True); L, m, ax, sp, view, side = setup(); V = threads(L, m, ax, sp, view)
    print('separation', sp, 'radius', L.star.radius, 'unit', L.white, flush=True); L.bake(near=view, n=40, nh=24, ng=60, ngh=20)
    for k in range(k0, k1):
        t = time.time(); c = camera(m, view, side, sp, k, w, h, 2); vis = L.photosphere(c)[..., :3] / L.white.max(); LIB.haze(f32(.05)); LIB.away(1); hold = L.c.flare[5]; L.c.flare[5] = 0.; e = sum(split(c, lambda q: L.euv(q, fine=2), fine=k > 3)); L.c.flare[5] = hold; LIB.haze(f32(1.)); LIB.away(0)
        for v in V: e = e + TH.draw(c, v)
        np.savez(f'{out}/s_{k:02d}.npz', vis=vis.astype('f2'), gold=e[..., 1].astype('f4'), high=8. / 2**k); print(k, 'high', 8. / 2**k, 'gold', np.percentile(e[..., 1], [5, 50, 95, 99.9]), f'{time.time() - t:.0f} s', flush=True)
