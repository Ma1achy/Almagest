"""Light of the old ringed planet, its moon and the star along rays, for tests/unit/lens/passing.test.ts: python3 tools/lens/truth_passing.py OLD OUT, where OLD is photoreal/tools/objects of the branch cloud/relativity-2. Writes passing.json:
for five pictures of its fast passes the eye, the way it looks, 30 x 18 rays of it among the stars, their shift, and the light at .63, .532 and .465 um as the ship sees it, with the share of the sky let through. The pictures are cut to the thing itself."""
import json, os, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; [sys.path.insert(0, os.path.join(OLD, d)) for d in ('compact-objects', 'moving-observer', 'relativity-2')]
import flyby as P, observer as O, camera as C, films as M
lam = np.array([.63, .532, .465]); m = P.TILT.T @ P.MOONS[0, :3]; out = dict(um=lam.tolist(), light=3e-7, cases=[], clocks={f'{v:g}': M.clocks(v, 9, 0).tolist() for v in (.5, .9, .99)})
for name, kind, v, tau, fov in (('planet', 0, .9, -.15, 26), ('planet', 0, .99, .1, 11), ('moon', 0, .5, None, 50), ('star', 2, .9, 0., 6), ('star', 2, .5, .4, 11)):
    b = np.array([0, v, 0.]) if kind == 0 else np.array([v, 0, 0.]); miss = [4.6, 0, 1.35] if kind == 0 else [0, -11.5, 4.6]; eye = m + [.42, .10, .10] if tau is None else P.eye_at(tau, miss, b); to = m if tau is None else np.zeros(3)
    d = O.to_ship(O.unit(to - eye)[None], b)[0][0]; cam = C.Camera(d, (0, 0, 1), fov=fov, w=30, h=18); D, _ = cam.grid(1); D = D.reshape(-1, 3); q, g = O.to_stars(D, b); L = O.unit(M.PSUN if kind == 0 else M.SSUN); T = P.TILT if kind == 0 else np.eye(3)
    I, A = P._render(kind, T @ eye, np.ascontiguousarray(q @ T.T), T @ L, cam.pix * .6 / 40, lam[None] * g[:, None], 0., 3e-7)
    out['cases'].append(dict(name=name, v=v, tau=tau, eye=eye.tolist(), look=d.tolist(), own=(T @ eye).tolist(), sun=(T @ L).tolist(), pixel=cam.pix * .6 / 40, ways=[[float('%.9g' % x) for x in r] for r in np.c_[q @ T.T, g]], seen=[[float('%.6g' % x) for x in r] for r in np.c_[I, A]])); print(name, v, 'rays that meet it', int((A < 1).sum()))
json.dump(out, open(f'{OUT}/passing.json', 'w'), separators=(',', ':'))
