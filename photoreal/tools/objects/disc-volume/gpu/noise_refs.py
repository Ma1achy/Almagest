"""The plain noise march (no stored pattern) of the same views: the truth the baked volume is judged by. python gpu/noise_refs.py OUT views [json of disc settings]. Run after export.py."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
import link, shots as S, model as M, march as X

if __name__ == '__main__':
    out = sys.argv[1]; sc = X.Scene(M.Disc(**{**S.HERO, **json.loads(sys.argv[3] if len(sys.argv) > 3 else '{}')}), nr=224, npn=640, nq=56)
    for name in sys.argv[2].split(','):
        m = json.load(open(f'{out}/{name}/meta.json')); m['refs'] = [r for r in m['refs'] if not r['tag'].startswith('noise')]; v = dict(S.VIEWS[name]); eye = X.orbit_eye(v['dist'], v['inc'])
        for r in [r for r in m['refs'] if r['tag'] in ('whole', 'crop')]:
            at = np.array((0, 0, 0) if r['tag'] == 'whole' else (6, 22, 0) if name == 'hero' else (0, 8, 0), float); fov = math.degrees(2 * math.atan(r['p'] * r['w'] / 2)); cam, (im, tr, D, rec, cn) = sc.shoot(eye, look=at - eye, fov=fov, w=r['w'], h=r['h'], plain_foot=True, step=.4, dtau=.45, skin=.12, err=.005, leap=True)
            im.astype('<f4').tofile(f"{out}/{name}/ref-noise{r['tag']}.bin"); m['refs'].append({**r, 'tag': 'noise' + r['tag'], 'samples': float(cn[:, 0].sum() / r['w'] / r['h'])}); print(name, r['tag'], flush=True)
        json.dump(m, open(f'{out}/{name}/meta.json', 'w'))
