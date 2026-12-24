"""The rule itself: a filament of nebula 284 seen from home and from far closer, at the same size on screen. A slab about it, a few picture widths deep, is compared, so that perspective cannot differ.

    python3 near_far.py ZOOM_BIN GALAXY DIR SLAB(pc)      after shots.ts wrote DIR/far_00 (from home) and DIR/near_00 (from the near place), both about the same point (AIM=1)
"""
import os, subprocess, sys
import numpy as np

def rec(f): return dict((l.split()[0], l.split()[1:]) for l in open(f) if not l.startswith('map')), [l for l in open(f) if l.startswith('map')]
def write(f, q, m): open(f, 'w').write(''.join(f'{k} {" ".join(v)}\n' for k, v in q.items()) + ''.join(m))


if __name__ == '__main__':
    B, G, D, slab = sys.argv[1:5]; (a, ma), (b, _) = rec(f'{D}/far_00.txt'), rec(f'{D}/near_00.txt'); PC = 4727.272727272727; da, db = float(a['aim'][0]), float(b['aim'][0])
    # the same stars left in the smooth light, the same maps, and different random numbers would hide nothing: both use the same
    b['limit'] = [repr(float(a['limit'][0]) * (da / db)**2)]; a['fore'] = b['fore'] = ['1']; write(f'{D}/far_00.txt', a, ma); write(f'{D}/near_00.txt', b, ma)
    run = lambda n: subprocess.run([B, G, n], cwd=D, env={**os.environ, 'SLAB': f'-{slab}:{slab}'}, check=True, capture_output=True, text=True).stderr
    print(run('far_00').strip().splitlines()[-1]); print(run('near_00').strip().splitlines()[-1])
    W, H = int(a['size'][0]) // int(a['sub'][0]), int(a['size'][1]) // int(a['sub'][0]); A, P = (np.fromfile(f'{D}/{n}_00.gas.f32', 'f4').reshape(H, W, 4)[..., :3].astype(float) for n in ('far', 'near')); e = np.abs(P - A) / A.mean((0, 1)); r = [np.corrcoef(P[..., c].ravel(), A[..., c].ravel())[0, 1] for c in range(3)]
    print(f'from {da * PC:.1f} pc and from {db * PC:.1f} pc, field {float(a["fov"][0]):.2e} and {float(b["fov"][0]):.2e} rad'); print('mean light near / far', (P.mean((0, 1)) / A.mean((0, 1))).round(5), 'contrast near', (P.std((0, 1)) / P.mean((0, 1))).round(4), 'far', (A.std((0, 1)) / A.mean((0, 1))).round(4)); print('difference over mean light: median', np.median(e).round(5), '99 %', np.percentile(e, 99).round(4), 'correlation', np.round(r, 5)); np.savez(f'{D}/near_far.npz', near=P, far=A)
