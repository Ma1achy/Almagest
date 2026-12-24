"""Frames of a clip; finished frames are kept, so the same line goes on after a stop. python clip.py OUT jobs/NAME.json [seconds]. Exit 7: run it again.
Keys: name, view, frames, dt (GM/c^3 of disc time a frame), daz (degrees the camera goes round in all), dinc, w, ss, disc, scene, shoot, state, dev, band, fine, edge. Exposure is held from frame 0."""
import json, os, sys, time
import numpy as np
from PIL import Image
import link, shots as S, march as X, model as M, sky as K, develop as V


def main(out, job, limit=1e9):
    p = json.load(open(job)); t0 = time.time(); d = f"{out}/{p['name']}"; os.makedirs(d, exist_ok=True); N = p['frames']; w = p.get('w', 960); st = K.Stars(); sc = None; disc = M.Disc(**{**S.STATES[p.get('state', 'thin')], **p.get('disc', {})})
    for i in range(N):
        f = f'{d}/{i:03d}.png'
        if os.path.exists(f): continue
        if time.time() - t0 > float(limit): sys.exit(7)
        if sc is None or p.get('dt', 0): sc = X.Scene(disc, t=1e5 + p.get('dt', 0) * i, **p.get('scene', {}))
        v = dict(S.VIEWS[p['view']] if isinstance(p['view'], str) else p['view']); eye = X.orbit_eye(v.pop('dist'), v.pop('inc') + p.get('dinc', 0) * np.sin(2 * np.pi * i / N), v.pop('az', 90.) + p.get('daz', 0) * i / N)
        h = w * 9 // 16; b = p.get('band'); cuts = [0, h] if not b else [0, int(b[0] * h), int(b[1] * h), h]; parts = []
        for n, (y0, y1) in enumerate(zip(cuts, cuts[1:])):      # band: rows (shares of the height) that get the settings in `fine`: where thin filaments cross in front, long steps hit or miss them and leave grain
            cam, x = sc.shoot(eye, w=w, h=h, ss=p.get('ss', 1), rows=(y0, y1), **v, **{**p.get('shoot', {}), **(p.get('fine', {}) if n == 1 else {})}); parts.append(x)
        im, tr, D = (np.concatenate([x[k] for x in parts]) for k in range(3))
        if p.get('edge', 4):                             # more rays on the photon ring and hard edges, or it shows as beads
            q = X.edges(im, S.tone(im, p)['exposure'], most=.02, D=D); x = sc.shoot(eye, w=w, h=w * 9 // 16, ss=p.get('edge', 4), todo=q, **v, **p.get('shoot', {}))[1]; im[q] = x[0][q]; tr[q] = x[1][q]
        e = f'{d}/exposure.json'
        if not os.path.exists(e): json.dump([float(S.tone(im, p)['exposure'])], open(e, 'w'))
        e = json.load(open(e))[0]; k = S.tone(im, p); k['exposure'] = e; Image.fromarray(V.develop(im, K.sky(D, tr, cam[2], st), **k)[0]).save(f); open(f'{d}/light.txt', 'a').write(f'{i} {float(im.mean()):.5g}\n')      # light.txt: total light, to see a pulse or a jump
    print(p['name'], 'done', flush=True)


if __name__ == '__main__': main(*sys.argv[1:])
