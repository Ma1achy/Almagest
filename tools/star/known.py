import sys, os, ctypes as ct; sys.path.insert(0, os.getcwd())
import numpy as np, look
from scenes import sun, region
P = ct.CDLL(sys.argv[2]); fp = ct.POINTER(ct.c_float); f = open(sys.argv[1], 'w'); ptr = lambda a: a.ctypes.data_as(fp); w = lambda k, *v: print(k, *('%.9g' % float(x) for x in v), file=f)
g = np.random.default_rng(6); a = np.ascontiguousarray(g.uniform(-30, 30, (40, 3)), np.float32); o = np.zeros((40, 7), np.float32); P.p_noise(40, ptr(a), ct.c_uint32(77), ptr(o))
for x, y in zip(a, o): w('noise', *x, *y)
L = sun(); c = L.c; w('star', c.np_, *c.m, c.rss, c.seed, c.t, c.mm, c.gran, c.gran_rms, c.gran_life, c.super_, c.t0, c.tu, c.tp, c.bpeak, c.qnet)
for i in range(c.np_): w('pole', c.px[i], c.py[i], c.pz[i], c.pq[i])
m = np.asarray(region(L)[0], float); near = m + g.normal(size=(60, 3)) * .03; far = g.normal(size=(60, 3)); a = np.ascontiguousarray(np.concatenate([near, far]), np.float32)
for foot in (2e-4, 2e-3):
    o = np.zeros((120, 10), np.float32); P.p_surface(ct.byref(c), 120, ptr(a), ct.c_float(foot), ptr(o))
    for x, y in zip(a, o): w('surface', *x, foot, *y)
    print('foot', foot, 'T', o[:, 3].min().round(), o[:, 3].max().round(), 'umbra at', int((o[:, 5] > .5).sum()), 'penumbra at', int((o[:, 6] > .5).sum()), 'of 120')
f.close()
