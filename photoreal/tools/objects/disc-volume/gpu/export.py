"""Everything the WGSL march reads, and Python pictures to match it against. python gpu/export.py OUT [views] [json of disc settings laid over the hero record]
Writes OUT/VIEW/{meta.json, *.bin} and ref-*.bin (linear light, rgb f32)."""
import json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
import link, shots as S, model as M, march as X, swirl as SW, scene as SC

STEP = dict(step=.7, dtau=.6, skin=.2, err=.02, leap=True)


def bands(F, t, a, lo=-2, n=14):
    """Per ring band and generation: age now, life, seed now, seed of the generation before. Time stays on the CPU in 64 bits; the shader only subtracts the light delay."""
    o = np.zeros((n, 2, 4)); seed = int(F[9])
    for q in range(n):
        jj = q + lo; P = F[1] * 2 * math.pi * (math.exp(1.5 * jj * SW.BAND) + a); ph = t / P + (SW._hash(jj, 7, 3, 11) & 0xffff) / 65536.
        for l in range(2): p = ph + .5 * l; k = math.floor(p); o[q, l] = (p - k) * P, P, SW._hash(jj, k, l, 5 + seed) & 0xfffff, SW._hash(jj, k - 1, l, 5 + seed) & 0xfffff
    return o


def thin(d, op):
    """By radius, for disc-thin.wgsl: ln T of the surface over what its heat balance takes, ln H, ln of kappa rho in the mid-plane, limb darkening | ln depth, skin, extra heat of thin gas, - | opacity in this band over the grey one: a + b density, see model.py `opacity`"""
    o = np.zeros((M.NR, 12)); u = d.F[33]; Q0, Q1 = d.R[:, 8], d.R[:, 9]; n = ((1 - u) * Q0 + u * Q1) / (1 - u / 3) + d.R[:, 7] * Q0
    o[:, 0] = d.R[:, 0] - .25 * np.log(n); o[:, 1] = d.R[:, 1]; o[:, 2] = d.R[:, 2] - d.R[:, 1] - np.log([X.column(0., s) for s in d.R[:, 5]]); o[:, 3] = u; o[:, 4:7] = d.R[:, [2, 5, 7]]; o[:, 8:10] = op
    return o


def main(out, views='hero,near', disc='{}'):
    sc = X.Scene(M.Disc(**{**S.HERO, **json.loads(disc)}), nr=224, npn=640, nq=56); sc.store(nz=9, nr=512, npn=512, fine=4); d = sc.d; MP, MK = sc.map
    for name in views.split(','):
        o = f'{out}/{name}'; os.makedirs(o, exist_ok=True); v = dict(S.VIEWS[name]); eye = X.orbit_eye(v['dist'], v['inc']); sv = lambda n, x: np.asarray(x).astype('<f4').tofile(f'{o}/{n}.bin')
        sv('R', d.R); sv('T', thin(d, sc.op)); sv('C', np.pad(np.maximum(sc.C, -200), ((0, 0), (0, 1)))); sv('JT', np.pad(np.maximum(sc.JT, -80), ((0, 0), (0, 0), (0, 1)))); sv('bands', bands(d.F, MK[2], d.a))
        for l in range(MP.shape[0]): MP[l][:, :MP.shape[2] >> l, :MP.shape[3] >> l].astype('<f2').tofile(f'{o}/map{l}.bin')
        np.stack([sc.O, sc.O2], -1).astype('<f2').tofile(f'{o}/light.bin'); sv('top', sc.TOP)
        meta = dict(eye=eye.tolist(), dist=float(np.linalg.norm(eye)), most=sc.brightest(eye), F=sc.F2.tolist(), MK=MK.tolist(), map=list(MP.shape), light=list(sc.O.shape), top=list(sc.TOP.shape), JT=list(sc.JT.shape), C=len(sc.C), NR=M.NR, band=SW.BAND, bandlo=-2, scale=SW.SCALE,
                    lr0=d.lr0, dlr=sc.dlr, lr1=d.lr1, rin=d.rh * 1.02, rout=max(d.rout * 1.5, 0), a=d.a, ri=d.ri, Q=sc.Q, r0=sc.r0, r1=sc.r1, j0=sc.j[0], j1=sc.j[1], hm=min(X.LID * float((d.H / np.exp(d.lr)).max()), 2.), LT0=M.LT0, LT1=M.LT1, refs=[], **STEP)
        for tag, w, zoom, at, kw in (('whole', 480, 1., (0, 0, 0), {}), ('crop', 320, .2, (6, 22, 0) if name == 'hero' else (0, 8, 0), {}), ('fine', 320, .2, (6, 22, 0) if name == 'hero' else (0, 8, 0), dict(step=.24, dtau=.3, skin=.12, err=.005))):
            h = w * 9 // 16; look = np.array(at, float) - eye; fov = math.degrees(2 * math.atan(math.tan(math.radians(v['fov'] / 2)) * zoom)); cam, (im, tr, D, rec, cn) = sc.shoot(eye, look=look, fov=fov, w=w, h=h, plain_foot=True, **{**STEP, **kw}); sv('ref-' + tag, im)
            meta['refs'].append(dict(tag=tag, w=w, h=h, B=np.asarray(cam[1]).tolist(), p=float(cam[2]), samples=float(cn[:, 0].sum() / w / h), **kw)); print(name, tag, meta['refs'][-1]['samples'], flush=True)
        json.dump(meta, open(f'{o}/meta.json', 'w'))


def live(out, state='thin', views='v5,v30'):
    """What gpu/thin.mjs needs, and the plain noise march to judge it by."""
    d = M.Disc(**S.STATES[state]); sc = X.Scene(d, nr=192, npn=640, nq=56, light=d.F[11] > 0)
    for name in views.split(','):
        o = f'{out}/{name}'; os.makedirs(o, exist_ok=True); v = dict(S.VIEWS[name]); eye = X.orbit_eye(v['dist'], v['inc']); sv = lambda n, x: np.asarray(x).astype('<f4').tofile(f'{o}/{n}.bin'); dist = float(np.linalg.norm(eye)); side = np.cross([0, 0, 1.], eye); side /= np.linalg.norm(side)
        sv('R', d.R[:, :8]); sv('T', thin(d, sc.op)); sv('C', np.pad(np.maximum(sc.C, -200), ((0, 0), (0, 1)))); sv('JT', np.pad(np.maximum(sc.JT, -80), ((0, 0), (0, 0), (0, 1)))); sv('bands', bands(d.F, sc.t, d.a)); np.stack([sc.O, sc.O2], -1).astype('<f2').tofile(f'{o}/light.bin'); sv('top', sc.TOP)
        MK = [sc.r0, sc.r1, sc.t, 5.] + [0.] * 8; meta = dict(state=state, eye=eye.tolist(), dist=dist, most=sc.brightest(eye), F=d.F.tolist(), MK=MK, light=list(sc.O.shape), top=list(sc.TOP.shape), band=SW.BAND, bandlo=-2, lr0=d.lr0, dlr=sc.dlr, rin=d.rh * 1.02, rout=d.rout * 1.5, a=d.a, ri=d.ri, Q=sc.Q, r0=sc.r0, r1=sc.r1, j0=sc.j[0], j1=sc.j[1], hm=min(X.LID * float((d.H / np.exp(d.lr)).max()), 2.), refs=[])
        for tag, w, zoom, at in (('whole', 480, 1., 0.), ('left', 320, .3, -.7), ('mid', 320, .3, -.1)):
            h = w * 9 // 16; look = side * at * dist * math.tan(math.radians(v['fov'] / 2)) - eye; fov = math.degrees(2 * math.atan(math.tan(math.radians(v['fov'] / 2)) * zoom)); t = time.time(); cam, (im, tr, D, rec, cn) = sc.shoot(eye, look=look, fov=fov, w=w, h=h, plain_foot=True, foot=0., step=.4, dtau=.4, skin=.12, err=1e-6, leap=True); sv('ref-noise' + tag, im); sv('ref-through' + tag, tr)
            meta['refs'].append(dict(tag='noise' + tag, w=w, h=h, B=np.asarray(cam[1]).tolist(), p=float(cam[2]), samples=float(cn[:, 0].sum() / w / h))); print(name, tag, 'samples', round(meta['refs'][-1]['samples']), round(time.time() - t), 's', flush=True)
        json.dump(meta, open(f'{o}/meta.json', 'w'))


if __name__ == '__main__': live(*sys.argv[2:]) if sys.argv[1] == 'live' else main(*sys.argv[1:])
