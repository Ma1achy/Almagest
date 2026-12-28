"""Light of the old station along rays, for tools/measure/lens/check-station.mjs: python3 tools/measure/lens/truth/truth_station.py OLD OUT, where OLD is photoreal/tools/studies/objects of the branch cloud/relativity-2. Writes station.json: the eye of the picture
station-0.9c, 60 x 34 rays of it among the stars, their shift, and the light at .63, .532 and .465 um as the ship sees it."""
import json, os, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; [sys.path.insert(0, os.path.join(OLD, d)) for d in ('compact-objects', 'moving-observer', 'relativity-2')]
import flyby as P, observer as O, camera as C
b = np.array([.9, 0, 0]); eye = P.eye_at(.2, [0, -11.5, 4.6], b); d = O.to_ship(O.unit(-eye)[None], b)[0][0]; cam = C.Camera(d, (0, 0, 1), fov=76, w=60, h=34); D, _ = cam.grid(1); D = D.reshape(-1, 3); q, g = O.to_stars(D, b); L = O.unit([-.35, -.75, .5]); lam = np.array([.63, .532, .465])
I, A = P._render(1, eye, np.ascontiguousarray(q), L, cam.pix * .6, lam[None] * g[:, None], 0., 3e-7)
json.dump(dict(eye=eye.tolist(), sun=L.tolist(), pixel=cam.pix * .6, light=3e-7, um=lam.tolist(), ways=np.c_[q, g].tolist(), seen=np.c_[I, A].tolist()), open(f'{OUT}/station.json', 'w'))
