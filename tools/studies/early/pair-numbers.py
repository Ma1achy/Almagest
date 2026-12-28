"""The row by eye and by camera (cloud/early-universe scenes.py, _eye): records, exposures, how neutral the gas on the way still is; and set-ups to hold the port against. In that folder: python pair-numbers.py pair.json test.json"""
import json, sys, numpy as np
import film, scenes as S, galaxy_view as gv, gas, light
S.W, S.STEP = 800, .5
f = lambda v: [f(x) for x in v] if isinstance(v, (list, tuple)) else f(v.tolist()) if isinstance(v, np.ndarray) else float('%.7g' % v) if isinstance(v, float) else v
out, test, now = {}, {}, {}
film.label = lambda u, t, **k: u; film.save = lambda p, u, *a: __import__('PIL.Image').Image.fromarray(u).save(sys.argv[2] + '.png')
r0, d0 = gv.render, film.develop
def render(g, W, H, **k):
    img, tr, s = r0(g, W, H, **k); now.update(g=g, s=s); z = '%g' % round(float(g['z']), 3)
    test.setdefault(z, {})['eye' if g['shift'] else 'camera'] = {a: f(s[a]) for a in ('E', 'kap', 'J0', 'stars', 'nuc', 'dist', 'Rd')}
    return img, tr, s
def develop(img, exposure=None, **k):
    u, e = d0(img, exposure, **k)
    if exposure is None: g = now['g']; z = float(g['z']); out['%g' % round(z, 3)] = dict(g={a: (str(int(v)) if a == 'id' else float(v)) for a, v in g.items() if a != 'shift'}, exposure=float(e), neutral=float(1 - gas.ionised_mean(z)))
    return u, e
gv.render, film.develop = render, develop
S.OUT = '/tmp'; S.SCENES['eye']()
lam = np.array([.1, .2, .4, .55, .7, .9, 1.1]); test['gas'] = [[z, f(gas.transmission(lam, z))] for z in (.2, 1.6, 5., 8.)]; test['lam'] = f(lam)
json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':')); json.dump(test, open(sys.argv[2], 'w'), separators=(',', ':')); print({k: (v['exposure'], v['neutral']) for k, v in out.items()})
print('neutral share at z = 5, 5.5 ... 15:', [float('%.3g' % (1 - gas.ionised_mean(z))) for z in np.arange(5, 15.1, .5)])
