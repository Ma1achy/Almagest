"""Numbers of the lit-gas pictures at half their size: draws, places, light of points, exposures; and the block of the first star, thinned, for a test. Run in the folder of cloud/early-universe photoreal/tools/objects/early-universe: python lit-numbers.py numbers.json PICTURES. src/kinds/cosmos/early-universe/gas/lit.json and tests/fixtures/lit-gas.json hold what the engine takes of them."""
import sys, json, time, numpy as np
import cosmology as co, film, scenes as S, web, web_view as wv, galaxy_view as gv, galaxies as ga, light
S.W, S.H, S.STEP = 800, 450, .5
g0 = film.glare; film.glare = lambda img, share=.02, core=1.2, **k: g0(img, share, core * .5, **k)
film.label = lambda u, t, **k: (out[name].__setitem__('words', t), u)[1]; film.save = lambda p, u, *a: __import__('PIL.Image').Image.fromarray(u).save(sys.argv[2] + '/' + name + '.png')
dev = film.develop
def develop(img, exposure=None, **k): u, e = dev(img, exposure, **k); out[name]['exposure'] = float(e); return u, e
film.develop = develop
stamps = wv._stamps
def st(img, x, y, f, s, q, a): out[name].setdefault('stamps', []).append([[round(float(v), 6) for v in (X / S.W, Y / S.H, S_ / S.W, Q, A)] + [float('%.5g' % c) for c in F] for X, Y, F, S_, Q, A in zip(x, y, f, s, q, a)]); return stamps(img, x, y, f, s, q, a)
wv._stamps = st
pts = gv.add_points
def ap(img, px, py, c): out[name].setdefault('points', []).append([[float(X / S.W), float(Y / S.H)] + [float('%.6g' % v) for v in np.asarray(C) / (S.W / 1600) ** 2 * 0 + np.asarray(C)] for X, Y, C in zip(px, py, c)]); return pts(img, px, py, c)
gv.add_points = ap
import glow_view as gl
fr0 = gl._fronts; m0 = gl._march; b0 = gl.block
def fronts(g, src, core, det, seed, n0, L, Q, t, clump, na, nb, axis, cosb): out[name]['site'] = dict(core=core.tolist(), threads=det.tolist(), seed=seed, n0=float(n0), across=float(L), photons=float(Q), seconds=t, clump=clump, axis=axis.tolist(), cosine=cosb); r = fr0(g, src, core, det, seed, n0, L, Q, t, clump, na, nb, axis, cosb); out[name]['front'] = np.percentile(r, [5, 50, 95]).tolist(); out[name]['fronts'] = [float(v) for v in r[::16, ::32].ravel()]; return r
def march(g, W, H, eye, R, tanx, src, core, det, seed, front, *a): out[name].setdefault('marches', []).append(dict(eye=eye.tolist(), tan=float(tanx), core=core.tolist(), threads=det.tolist(), seed=seed, ionised=a[0].tolist(), neutral=a[1].tolist(), rim=a[2].tolist(), dims=a[3].tolist(), far=a[5], soft=a[8], fall=a[9])); i, t = m0(g, W, H, eye, R, tanx, src, core, det, seed, front, *a); out[name]['marches'][-1]['sample'] = [[float('%.5g' % v) for v in i[y, x]] for y in range(20, H, 90) for x in range(25, W, 100)]; return i, t
def block(c, L, level, z, **k): r = b0(c, L, level, z, **k); out[name]['block'] = dict(centre=[float(v) for v in c], across=L, level=level, z=z, **k, some=[float('%.5g' % v) for v in r[4::24, 4::24, 4::24].ravel()], rms=float(r.std())); return r
gl._fronts, gl._march, gl.block = fronts, march, block
out = {}
for name, f in (('first-star', S._first_wide), ('first-stars', S._first_near), ('first-explosion', lambda: S._first_near(True)), ('quasar', S._quasar)):
    t = time.time(); out[name] = {}; f(); print(name, round(time.time() - t), 's', file=sys.stderr); json.dump(out, open(sys.argv[1], 'w'))
