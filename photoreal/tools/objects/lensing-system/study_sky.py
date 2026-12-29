"""Stored sky against direct marching along the same bent rays. Writes numbers to results/sky.json
and, with an output folder argument, pictures."""
import json, math, sys, time, os
import numpy as np
import scene as S, path as P, storedsky as K

KPC = 3.0857e16 / (4.3e6 * 1.4766)               # kpc in units of GM/c^2 of a 4.3 million Msun hole
PC = KPC / 1e3
gal = lambda c=(0, 0, 0): [S.volume(1, c, (0, 0, 1), KPC, 1.0, 1.0)]
EYE = np.array([-9 * KPC, 2 * KPC, 2.2 * KPC])     # inside the galaxy's halo, above the disc
LOOK = -EYE / np.linalg.norm(EYE)
lum = lambda a: a @ np.array([0.3, 0.55, 0.15])


def err(a, b, mask=None):
    """Relative brightness error with a floor at 2% of the picture's 99th percentile."""
    f = 0.02 * np.percentile(lum(b), 99)
    e = np.abs(lum(a) - lum(b)) / (lum(b) + f)
    if mask is not None: e = e[mask]
    return dict(rms=float(np.sqrt((e ** 2).mean())), median=float(np.median(e)), p99=float(np.percentile(e, 99)))


def main(out=None):
    R = {}
    W, H = 360, 225
    hole = lambda x: P.Lenses().add(P.hole(x, 1.0, (0, 0, 0.0)))
    c = EYE + LOOK * 60
    cam = S.camera(EYE, LOOK, fov=60, w=W, h=H)
    vols = gal(); q = 1.3; va = np.array(vols)
    N = int(math.pi / 2 / cam[2])                 # one texel per picture pixel
    t = time.time(); sky = K.Sky(EYE, vols, N, q=q); R['bake_seconds_here'] = time.time() - t
    R['map'] = dict(N=N, texels=6 * N * N, pixels=W * H)
    L = hole(c); arr = L.arrays()
    truth, n = K.direct(*cam, 3, *arr, va, 1.0, P.FAST, q)
    R['direct_samples_per_ray'] = n / (W * H * 9)
    for sharp in (0.0, 0.1, 0.25, 0.5):
        im, cl, cnt, used, ft = sky.picture(cam, L, vols, sharp=sharp, q=q, ntile=32)
        ok = cl != 2
        plain = ok & (ft[..., 1] < 3)
        R['sharp_%.2f' % sharp] = dict(all=err(im, truth, ok), away_from_shadow_edge=err(im, truth, plain), share_away=float(plain.mean()),
                                       marched=float((cl == 1).mean()), captured=float((cl == 2).mean()), samples_per_ray=cnt / (W * H),
                                       texels_per_pixel=sum(int(u.sum()) for u in used) * 32 ** 2 / (W * H))
        if sharp == 0.25: keep = im, cl
    one, _ = K.direct(*cam, 1, *arr, va, 1.0, P.FAST, q)
    R['direct_one_ray_per_pixel'] = dict(all=err(one, truth, ok), away_from_shadow_edge=err(one, truth, plain))
    e = P.Lenses(); im0 = sky.picture(cam, e, vols, sharp=0.0, q=q)[0]
    t0, _ = K.direct(*cam, 1, *e.arrays(), va, 1.0, P.FAST, q)
    R['no_hole'] = err(im0, t0)
    R['moved'] = []
    for s in (1, 3, 10, 30, 100):
        eye = EYE + s * PC * np.array([0.1, 0.8, 0.59])
        cm = S.camera(eye, LOOK, fov=60, w=W, h=H); l = hole(eye + LOOK * 60)
        t1, _ = K.direct(*cm, 1, *l.arrays(), va, 1.0, P.FAST, q)
        r = dict(parsec=s)
        for d in (False, True):
            i1, cl1, _, _, ft = sky.picture(cm, l, vols, depth=d, sharp=0.25, q=q)
            r['depth' if d else 'plain'] = err(i1, t1, (cl1 == 0) & (ft[..., 1] < 3))
        R['moved'].append(r)
    # camera path past the hole: how much does the error itself change from frame to frame
    pe = None; path = []
    for i in range(6):
        a = 0.004 * i
        look = np.array([LOOK[0] * math.cos(a) - LOOK[1] * math.sin(a), LOOK[0] * math.sin(a) + LOOK[1] * math.cos(a), LOOK[2]])
        cm = S.camera(EYE + np.array([0, 0, 0.5 * i]), look, fov=60, w=W, h=H); l = hole(c)
        i1, cl1, _, _, ft = sky.picture(cm, l, vols, sharp=0.25, q=q)
        t1, _ = K.direct(*cm, 1, *l.arrays(), va, 1.0, P.FAST, q)
        ok = (cl1 != 2) & (ft[..., 1] < 3)
        f = 0.02 * np.percentile(lum(t1), 99); ee = (lum(i1) - lum(t1)) / (lum(t1) + f) * ok
        path.append(dict(rms=float(np.sqrt((ee[ok] ** 2).mean())), change=None if pe is None else float(np.sqrt(((ee - pe)[ok] ** 2).mean()))))
        pe = ee
    R['path'] = path
    os.makedirs('results', exist_ok=True); json.dump(R, open('results/sky.json', 'w'), indent=1)
    print(json.dumps(R))
    if out: np.savez_compressed(out, truth=truth, stored=keep[0], cl=keep[1])


if __name__ == '__main__': main(*sys.argv[1:])
