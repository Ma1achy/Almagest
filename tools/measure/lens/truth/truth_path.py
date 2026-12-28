"""What the old lensing study's own program gives, for tests/unit/engine/simulate/light/lens/path. python3 tools/measure/lens/truth/truth_path.py OLD OUT, where OLD is photoreal/tools/objects/lensing-system of the
branch cloud/lensing-system. Writes path.json (rays: eye, direction, the last leg or null) and cluster.json (the two lens scenes of sheets 05 and 06, whole)."""
import json, math, os, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; sys.path.insert(0, OLD)
import path as P, cluster as C
rng = np.random.default_rng(1)


def scene(name, lenses, eye, look, half, n=40, **k):
    L, T = lenses.arrays(); f = np.array(look, float); f /= np.linalg.norm(f); r = np.cross(f, [0, 0, 1.]); r /= np.linalg.norm(r); u = np.cross(r, f); rays = []
    for i in range(n):
        a, b = rng.uniform(-half, half, 2); d = f + a * r + b * u; d /= np.linalg.norm(d); st, x, e, ns, E = P.final(np.array(eye, float), d, L, T, P.FAST)
        rays.append([*d, *([0] if st else [1, *x, *e])])
    return dict(name=name, eye=list(map(float, eye)), rays=rays, **k)


H = P.hole; out = []
for D, half in ((60, .7), (400, .3), (20000, .01)): out.append(scene('still hole from %d' % D, P.Lenses().add(H((0, 0, 0), 1.)), (-D, 0, 0), (1, 0, 0), half, holes=[[0, 0, 0, 1., 0, 0, 0]]))
out.append(scene('spinning hole from 30', P.Lenses().add(H((0, 0, 0), 1., (0, .3, .85))), (-26, 0, 15), (26, 0, -15), .5, holes=[[0, 0, 0, 1., 0, .3, .85]]))
out.append(scene('still hole from 30, aside', P.Lenses().add(H((0, 0, 0), 1.)), (-26, 0, 15), (26, 0, -15), .5, holes=[[0, 0, 0, 1., 0, 0, 0]]))
out.append(scene('spin along the axis, eye in the plane', P.Lenses().add(H((0, 0, 0), 1., (0, 0, .9))), (-30, 0, 0), (1, 0, 0), .5, holes=[[0, 0, 0, 1., 0, 0, .9]]))
u = np.array([0., 1, .35]); u /= np.linalg.norm(u)
for sep, D in ((14., 70.), (40., 110.)):
    L = P.Lenses(); hs = [(u * sep * -.4, .6), (u * sep * .6, .4)]
    for h in P.group([H(*q) for q in hs], 300.): L.add(h)
    out.append(scene('two holes %g apart' % sep, L, (-D, 0, 0), (1, 0, 0), .42, holes=[[*p, m, 0, 0, 0] for p, m in hs], group=300))
hs = [((0, 0, 0), 1.), ((3000., 40, 0), 1.)]; L = P.Lenses(); [L.add(H(*q)) for q in hs]
out.append(scene('two holes in line', L, (-2000, 0, 0), (1, 0, 0), .05, holes=[[*p, m, 0, 0, 0] for p, m in hs]))
json.dump(out, open(f'{OUT}/path.json', 'w'))


def lens(c, name, bodies):
    L, T = c.arrays(); wide = [dict(at=[round(v, 9) for v in l[:3]], q=l[9], axis=list(l[12:15]), terms=[list(t) for t in T[int(l[10]):int(l[11])]]) for l in L]
    for w in wide: w['terms'] = [[float('%.12g' % v) for v in t] for t in w['terms']]; w['q'] = float('%.12g' % w['q']); w['axis'] = [float('%.12g' % v) for v in w['axis']]
    return dict(name=name, far=c.D, layers=[C.chi(z) for z in C.ZS], wide=wide, light=[[float('%.9g' % v) for v in q] for q in c.light], **bodies)


json.dump([lens(C.Cluster(), 'cluster', dict(seed=11, dens=.34, lum=1., wide_arcsec=110, exposure=2.)), lens(C.Cluster(stars=False), 'dark', dict(seed=11, dens=.34, lum=1., wide_arcsec=110, exposure=2.)),
           lens(C.Cluster(zl=.3, m200=1.6e13, c=8, n=0, bcg=5.5e11, second=0, subhaloes=False, q=.86, bcg_a=.0045, bcg_re=.0035), 'ring', dict(seed=23, dens=.10, lum=.55, wide_arcsec=7.5, exposure=1.5))], open(f'{OUT}/cluster.json', 'w'), separators=(',', ':'))

# Pixels of sheets 05 and 06 as the old program renders them: one ray each at 60 x 50 places, linear light in its three bands.
px = {}; k = dict(w=60, h=50, ss=1)
for n, c, a in (('cluster', C.Cluster(), dict(fov=110)), ('dark', C.Cluster(stars=False), dict(fov=110)), ('ring', C.Cluster(zl=.3, m200=1.6e13, c=8, n=0, bcg=5.5e11, second=0, subhaloes=False, q=.86, bcg_a=.0045, bcg_re=.0035), dict(fov=7.5, seed=23, dens=.10, lum=.55, extra=[(.03, .009, 2, .10, 9500, 1.5, .7)]))):
    px[n] = [float('%.6g' % v) for v in C.picture(c, **a, **k).ravel()]
json.dump(px, open(f'{OUT}/cluster-pixels.json', 'w'), separators=(',', ':'))
