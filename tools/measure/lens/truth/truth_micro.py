"""Numbers of the old microlensing study's own programs, for tests/unit/engine/simulate/light/lens/micro/index.test.ts: python3 tools/measure/lens/truth/truth_micro.py OLD OUT, where OLD is photoreal/tools/objects/microlensing of the branch
cloud/microlensing-surveys (the later copy of cloud/microlensing). Writes micro.json."""
import json, math, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; sys.path.insert(0, OLD)
import maps, multi, single, units
u = np.array([.001, .03, .1, .3, 1., 3., 30.]); o = dict(u=u.tolist(), amp=single.amp(u).tolist(), excess=single.excess(u).tolist(), einstein=[float(v) for v in units.einstein(.3, 6., 8.)])
o['disc'] = [[a, r, float(single.disc_uniform(a, r)), float(single.disc_limb(a, r, .55))] for a, r in ((.01, .1), (.09, .1), (.2, .1), (.5, .02), (1.2, 1.))]
z, e = multi.binary(1., .5); t = np.linspace(-1., 1., 41); path = multi.track(t, 0, .12, 1, .5); A, C = multi.magnify(path, np.atleast_2d(z), e); X, Y = multi.critical(z, e, 90)
o['two'] = dict(path=[[p.real, p.imag] for p in path], amp=A.tolist(), count=C.tolist(), caustic=sorted([[round(v.real, 9), round(v.imag, 9)] for v in Y.ravel()]), star=multi.light(path, .03, .55, z, e)[0].tolist())
z3 = np.array([-.4, .6, .1 + .7j]); e3 = np.array([.7, .29, .01]); A, C = multi.magnify(path, np.atleast_2d(z3), e3); o['three'] = dict(z=[[v.real, v.imag] for v in z3], e=e3.tolist(), amp=A.tolist(), count=C.tolist())
m, s, c = maps.magnification_map(.394, .395, .394, 1.5, 30, mass=.3, spread=.6, seed=5, cell=.12, K=6, margin=3.); kx, ky = 1 - .394 - .395, 1 + .001
o['map'] = dict(half=1.5, n=30, cell=.12, K=6, margin=3., radius=float(np.hypot(1.5 / abs(kx) + 3, 1.5 / abs(ky) + 3) * 1.15), x=s[0].tolist(), y=s[1].tolist(), m=s[2].tolist(), light=[float('%.7g' % v) for v in m.ravel()])
json.dump(o, open(f'{OUT}/micro.json', 'w'), separators=(',', ':'))
