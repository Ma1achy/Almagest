"""How many foreground rays a view needs. python3 foreground.py DIR stem...: grids of 33 x 33 (FORE=1 of the CPU sky), thinned to N x N and read back linearly.
Error: worst and rms change of what gets through in green, exp(-1.04 tau), over the picture."""
import glob, json, sys
import numpy as np


def read(f): a = np.fromfile(f, 'f4').reshape(33, 33, -1); return a[..., 4].astype(float), a[..., 1].astype(float)
def thin(t, n):
    if n == 1: return np.full_like(t, t[16, 16])
    s = 32 // (n - 1); c = t[::s, ::s]; x = np.arange(33) / s; i = np.minimum(x.astype(int), n - 2); f = x - i; r = c[i] * (1 - f)[:, None] + c[i + 1] * f[:, None]; return r[:, i] * (1 - f) + r[:, i + 1] * f


if __name__ == '__main__':
    d = sys.argv[1]; out = {}
    for stem in sys.argv[2:]:
        print(f'{stem}: field, depth, spread of depth, worst error of transmission for a grid of 1, 2, 3, 5, 9, 17')
        for f in sorted(glob.glob(f'{d}/{stem}_*.fore.f32')):
            fov = float(next(l for l in open(f[:-9] + '.txt') if l.startswith('fov')).split()[1]); t, _ = read(f); T = np.exp(-1.041 * t); e = [np.abs(np.exp(-1.041 * thin(t, n)) - T).max() for n in (1, 2, 3, 5, 9, 17)]; out[f'{stem}|{fov}'] = [t.mean(), t.std(), *e]
            print(f'{fov:9.2e} {t.mean():7.3f} {t.std():9.2e} ' + ' '.join(f'{x:8.1e}' for x in e))
    json.dump(out, open(f'{d}/foreground.json', 'w'))
