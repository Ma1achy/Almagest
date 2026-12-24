"""Solve one scene and keep a snapshot: python3 run.py KIND SEED N OUT [key=value ...]. Prints progress."""
import os, sys, time
import numpy as np
import scenes
from flow import *


def go(cls, seed, n, out, limit=3600, frames=0, stop=None, refine=0., **kw):
    if kw.pop('vary', 0): kw = {**scenes.vary(kw.get('kind', 'tail' if cls == 'BentTail' else cls), seed), **kw}
    s = getattr(scenes, cls)(n=n, seed=seed, **kw); t0 = t1 = time.time(); fr = []
    while not s.done(stop) and time.time() - t0 < limit:
        s.step()
        if refine and s.f.n % 20 == 0 and s.head() > refine: s.refine(); refine = 0; print('refined to', s.f.nx, flush=True)
        if time.time() - t1 > 30: t1 = time.time(); print(cls, seed, 'steps', s.f.n, 't %.1f' % s.f.t, 'reach %.2f' % s.head(), 'wall %.0f' % (t1 - t0), flush=True)
    d = s.keep(); d.update(t=s.f.t, wall=time.time() - t0, steps=s.f.n, dx=s.f.dx); np.savez(out, **{k: (v.astype(np.float16) if getattr(v, 'ndim', 0) >= 3 and v.dtype == np.float32 and np.abs(v).max() < 6e4 else v) for k, v in d.items()}); print('done', cls, kw.get('kind', ''), seed, 'steps', s.f.n, 't %.3f' % s.f.t, 'wall %.0f' % (time.time() - t0), flush=True)


def num(v):
    for t in (int, float):
        try: return t(v)
        except ValueError: pass
    return v


if __name__ == '__main__':
    a = sys.argv; go(a[1], int(a[2]), int(a[3]), a[4], **{k: num(v) for k, v in (x.split('=') for x in a[5:])})
