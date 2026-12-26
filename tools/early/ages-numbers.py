"""The same for one galaxy at ten ages (scenes.py, _ages): python ages-numbers.py ages.json PICTURES."""
import sys, json, time, numpy as np
import film, scenes as S, web_view as wv, galaxy_view as gv, galaxies as ga
S.W, S.H, S.STEP = 1000, 562, .5
g0 = film.glare; film.glare = lambda img, share=.02, core=1.2, **k: g0(img, share, core * .5, **k)
film.label = lambda u, t, **k: (out[name].__setitem__('words', t), u)[1]; film.save = lambda p, u, *a: __import__('PIL.Image').Image.fromarray(u).save(sys.argv[2] + '/' + 'ages.png')
f = lambda v: [f(x) for x in v] if isinstance(v, (list, tuple)) else f(v.tolist()) if isinstance(v, np.ndarray) else float('%.7g' % v) if isinstance(v, float) else v
dev = film.develop
def develop(img, exposure=None, **k): u, e = dev(img, exposure, **k); out[name].update(exposure=float(e), key=k.get('key'), pct=k.get('pct')); return u, e
film.develop = develop
st0 = wv._stamps
def st(img, x, y, F, s, q, a): out[name]['stamps'] = [f([X / (S.W * 2 // 5), Y / int(S.W * 2 // 5 * .8), S_ , Q, A]) + f(list(c)) for X, Y, c, S_, Q, A in zip(x, y, F, s, q, a)]; return st0(img, x, y, F, s, q, a)
wv._stamps = st
r0 = gv.render
def render(g, W, H, **k):
    global name; name = 'age-%.4g' % g['t']; out[name] = {}
    k.update(ss=1, steps=90); o = out[name]; o['g'] = {a: (str(int(v)) if a == 'id' else float(v)) for a, v in g.items()}; o['view'] = {a: v for a, v in k.items()}
    img, tr, s = r0(g, W, H, **k); o['set'] = {a: f(s[a]) for a in ('p', 'c', 'seed', 'nrm', 'E', 'kap', 'J0', 'Rd', 'stars', 'nuc', 'width', 'dist', 'tau_nuc')}; pts, L = gv.clusters(s); o['clusters'] = f(np.concatenate([pts, L[:, None]], 1)[:40])
    q = np.zeros(5); o['fields'] = []; rng = np.random.default_rng(1)
    for i in range(30): x = rng.normal(size=3) * np.array([1.4, 1.4, .3]) * s['Rd']; gv._fields(*x, s['p'], s['c'], 3.0 + (i % 5), s['seed'], q); o['fields'].append(f(list(x)) + f(q))
    o['sample'] = [f(img[y, x]) for y in range(20, H, 90) for x in range(25, W, 100)]; return img, tr, s
gv.render = render
out = {}
out['none'] = {}; name = 'none'
S.SCENES['ages'](); json.dump(out, open(sys.argv[1], 'w'))
