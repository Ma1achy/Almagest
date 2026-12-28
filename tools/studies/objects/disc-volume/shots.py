"""Takes named pictures and keeps the linear light. python shots.py OUT name[,name] width [key=value ...]"""
import json, os, sys, time
import numpy as np
from PIL import Image
import link, model as M, march as X, sky as K, develop as V

# Three states of a disc, each from published physics (docs/objects/disc-volume.md, "Three states"). Everything else is the same code.
HERO = dict(m=4.5e10, lam=.0001, a=0., rout=26., tau=.4, h=.035, skin=(.35, .5), deta=.02, sig=(1.75, 1.55), sig_t=(.02, .02), floor=.15, ease=.2, cells=10, wide=5., slope=.3, born=3., life=.35, warp=.6, tall=2., lean=1., ridge=.45, hump=.02, tear=.35, soft=.8, rim=.9, haze=1e-3, irr=0., loss=0., gap=0., flare=0., seed=1)
STATES = dict(thin=HERO,                                                                    # drained disc: little gas, seen through
              opaque={**HERO, **dict(lam=.0006, tau=1500., h=.03, deta=.008, sig=(.2, 1.4), sig_t=(.04, .04), haze=8e-3, wisps=.85, fold=.45, slope=.35, cells=14, lean=1.5, tear=.2, floor=0., ease=0., skin=(.2, .45))},    # standard thin disc: smooth bright surface, glowing gas above
              thick={**HERO, **dict(floor=.06, ease=0., m=9e10, lam=.7, tau=300., h=.24, flare=-.25, rout=34., taper=.35, deta=.008, sig=(.5, .5), sig_t=(.16, .16), haze=1e-3, hump=.05, cells=9, wide=1., slope=.6, born=3., tall=2., lean=1., skin=(.15, .2), rim=.9, soft=4., tear=.15)})     # near the Eddington limit: held up by its own light
TONE = dict(a=.065, core=.006, near=.6)      # the lens's glare; the same for every picture
TONES = dict(thin=dict(at=5.66), opaque=dict(at=5.66), thick=dict(at=3.5))      # `at`: how far over white the 99th percentile of the light sits. thin: half a stop under 8, so that the hot side keeps some structure
OLD = dict(h=.1, m=6.6e10, lam=.0009, a=.7, rout=66., loss=.6, gap=.1, soft=3., slope=.42, sig=(.12, 1.05), sig_t=(.5, .22), life=.6, born=1.6, tau=700., skin=(.1, .42), flare=0., haze=5e-4, hump=.12, tall=1.8, cells=10, ridge=.6, seed=1, tear=.1)
# azimuth 90 unless given
VIEWS = dict(v5=dict(dist=60, inc=85, fov=48), v30=dict(dist=75, inc=60, fov=44), v0=dict(dist=75, inc=4, fov=46), v_in=dict(dist=8.5, inc=80, fov=95), v_far=dict(dist=900, inc=72, fov=24),
             arc=dict(dist=60, inc=84, fov=36), arc2=dict(dist=60, inc=78, fov=30), ring=dict(dist=60, inc=80, fov=26), under=dict(dist=190, inc=88.6, fov=13), hero=dict(dist=150, inc=74, fov=46), low=dict(dist=95, inc=78, fov=60), mid=dict(dist=130, inc=60, fov=50), face=dict(dist=225, inc=12, fov=50), edge=dict(dist=190, inc=88.5, fov=48),
             near=dict(dist=24, inc=68, fov=74), far=dict(dist=500, inc=70, fov=24))
_stars = None


def take(out, name, view, disc=None, w=480, h=None, ss=1, strips=1, stars=True, scene=None, shoot={}, **sc):
    global _stars
    h = h or int(w * 9 / 16); t0 = time.time(); s = scene or X.Scene(M.Disc(**{**HERO, **(disc or {})}), **sc); t1 = time.time(); v = dict(view); eye = X.orbit_eye(v.pop('dist'), v.pop('inc'), v.pop('az', 90.)); parts = []
    for k in range(strips): parts.append(s.shoot(eye, w=w, h=h, ss=ss, rows=(h * k // strips, h * (k + 1) // strips), **v, **shoot)); cam = parts[-1][0]
    im, tr, D, rec, cn = (np.concatenate([p[1][i] for p in parts]) for i in range(5)); sk = None
    if stars: _stars = _stars or K.Stars(); sk = K.sky(D, tr, cam[2], _stars)
    np.savez(f'{out}/{name}.npz', im=im.astype(np.float32), sky=sk if sk is not None else np.zeros(1), tr=tr.astype(np.float16), rec=rec.astype(np.float32))
    print(name, f'scene {t1 - t0:.1f}s, picture {time.time() - t1:.1f}s, gas samples a ray {cn[:, 0].sum() / (w * h * ss * ss):.0f}, knots {cn[:, 1].sum() / (w * h * ss * ss):.0f}, luminance 50/99/max', np.percentile(im @ V.LUMA, [50, 99, 100]).round(1), flush=True)
    return im, sk, rec, s


def dev(out, name, tag='', **k):
    z = np.load(f'{out}/{name}.npz'); b, e = V.develop(z['im'], z['sky'] if z['sky'].ndim == 3 else None, **k); Image.fromarray(b).save(f'{out}/{name}{tag}.png'); return b


def tone(im, p):
    """How a picture is developed: the state's own film setting, then the job's."""
    k = {**TONE, **TONES[p.get('state', 'thin')], **p.get('dev', {})}; at = k.pop('at'); k.setdefault('exposure', V.high(im, at)); return k


def grid(out, name, ims, cols=2):
    h = max(i.shape[0] for i in ims); w = max(i.shape[1] for i in ims); r = -(-len(ims) // cols); o = np.zeros((r * h, cols * w, 3), np.uint8)
    for k, i in enumerate(ims): o[k // cols * h:k // cols * h + i.shape[0], k % cols * w:k % cols * w + i.shape[1]] = i
    Image.fromarray(o).save(f'{out}/{name}.png')
