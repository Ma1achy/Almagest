"""Solved radio jets -> a library piece for the engine's stored flow, lit as in the accepted pictures (jets-2/views.py, radio.py).

  python3 bake_radio.py OUT.flow double LOBE_A.npz LOBE_B.npz
  python3 bake_radio.py OUT.flow tail SNAPSHOT.npz
  python3 bake_radio.py OUT.flow m87 | m87-eye SNAPSHOT.npz

Channels: 0.15, 1.4 and 8 GHz; m87-eye: the red, green and blue of the old picture, 4.76, 5.55 and 6.67 10^5 GHz. The light of a cell depends on the field across the line of sight and on the speed towards the eye, so a piece
is exact seen from the direction of its picture and an approximation from any other."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(HERE, '..', 'jets-2'), os.path.join(HERE, '..', 'jets-nuclei')]
import numpy as np
import bake, radio, views

KPC = 1.2   # kpc for each unit of length, as in the pictures
M87_KPC, EYE = .03, (4.76e5, 5.55e5, 6.67e5)  # GHz (views.py m87)
def side32(v): return np.pad(v, [(0, 0)] + [((-k % 32) // 2, -k % 32 - (-k % 32) // 2) for k in v.shape[1:]])


def lit(kind, files):
    """[4][z][y][x] of light (dust 0), the galaxy's place in cells, the size of a cell in pc, the direction from the eye."""
    size, bands = KPC, radio.BANDS
    if kind.startswith('m87'): S = radio.load(files[0]); t = np.radians(20.); n = -np.array([np.cos(t), np.sin(t) * .9, np.sin(t) * .436]); n /= np.linalg.norm(n); beam = .96; at = (0, None, None); size = M87_KPC; bands = EYE if kind == 'm87-eye' else bands
    elif kind == 'tail': S = radio.load(files[0]); n = np.array([.17, .3, .94]); n /= np.linalg.norm(n); beam = .9; at = (5 / S['dx'], None, None)
    else: S = radio.join(*[radio.load(f) for f in files]); n = views.pair_view(S, 72. if kind == 'double' else 60.)[0]; beam = .97 if kind == 'double' else .8; at = (None, None, None)
    v = radio.light(S, n, kpc=size, beam=beam, bands=bands).transpose(3, 0, 1, 2); v = np.concatenate([v, 0 * v[:1]]); at = [m / 2 if a is None else a for a, m in zip(at, v.shape[:0:-1])]; return v, at, S['dx'] * size * 1e3, n


if __name__ == '__main__':
    out, kind, *files = sys.argv[1:]; v, at, cell, n = lit(kind, files); q = v[:3].sum((1, 2, 3)); w = side32(v); at = [a + (m - k) // 2 for a, m, k in zip(at, w.shape[:0:-1], v.shape[:0:-1])]
    w = bake.lift(w); lost = 1 - w[:3].sum((1, 2, 3)) / q; head, size = bake.write(out, w, dict(name=f'radio-{kind}', spectrum='synchrotron' if kind == 'm87-eye' else 'radio', star=at, cellPc=float(cell), lines=(q / q.sum()).round(6).tolist(), seen=n.round(6).tolist()))
    print('box', head['dims'], 'galaxy at', np.round(at, 1), 'cell %.0f pc' % cell, 'light taken off as haze', lost.round(4), 'blocks filled %.2f' % (head['filled'][0] / (np.prod(head['dims']) / 512)), 'file %.2f MB' % (size / 1e6), 'on the card %.1f MB' % (np.prod(head['dims']) * 4 * 8 / 7 / 1e6))
