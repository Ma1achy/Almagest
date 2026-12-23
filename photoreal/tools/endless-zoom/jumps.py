"""Does anything pop? python3 jumps.py nebula|planet|galaxy PAGES OWN: along the whole zoom, 24 steps an octave, each picture against the last one enlarged to match,
at one exposure, as shown (0 to 1, after the film curve). Prints the usual change, the largest, and where."""
import sys
from zoom import *
from develop import film as film_

if __name__ == '__main__':
    z = ZOOMS[sys.argv[1]](sys.argv[2], sys.argv[3]); W, H = 480, 270; lo, hi = (float(x) for x in sys.argv[4].split(':')) if len(sys.argv) > 4 else (z.start, z.end); n = int(np.log2(lo / hi) * 24) + 1; f = lo * (hi / lo)**np.linspace(0, 1, n); s = f[0] / f[1]; r = []; old = None
    for x in f:
        img, gas = z.light(x, W, H); e = meter(img, gas, z.level); b = cv2.GaussianBlur(img, (0, 0), 1.2)
        if old is not None: M = np.array([[1 / s, 0, W / 2 * (1 - 1 / s) - .5 * (1 - 1 / s)], [0, 1 / s, H / 2 * (1 - 1 / s) - .5 * (1 - 1 / s)]]); p = cv2.warpAffine(old, M, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE); d = np.abs(film_(b * e) - film_(np.maximum(p, 0) * e)); r.append((x, d.mean(), np.percentile(d, 99.9), abs((b * e).mean() / max((p * e).mean(), 1e-30) - 1)))
        old = b
    r = np.array(r); i, j = r[:, 1].argmax(), r[:, 3].argmax(); print(f'{sys.argv[1]}: {n} steps of {100 * (s - 1):.1f} %. Mean change of a shown pixel: median {np.median(r[:, 1]):.4f}, largest {r[i, 1]:.4f} at field {r[i, 0]:.2e}. Change of mean light: median {np.median(r[:, 3]):.4f}, largest {r[j, 3]:.4f} at {r[j, 0]:.2e}. 99.9th percentile pixel: median {np.median(r[:, 2]):.3f}, largest {r[:, 2].max():.3f} at {r[r[:, 2].argmax(), 0]:.2e}')
