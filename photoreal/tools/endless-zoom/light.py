"""Is light kept? python3 light.py PAGES/stem pages: a patch of sky half a page wide, its light (gas, stars, both) as the zoom goes through that page and on to where the patch fills the view."""
import sys
from zoom import *

if __name__ == '__main__':
    sky = Sky(sys.argv[1], int(sys.argv[2]), SCENE, K, own=0); W, H = 640, 360; worst = []
    for k in range(sky.n - 2):
        top = sky.page(k).fov; box = top / 2.02; r = []
        for u in (0, .25, .5, .75, .98):
            f = top * 2**-u; g = sky.gas(f, W, H)[..., :3]; s, n = sky.stars(f, W, H); c = np.tan(box / 2) / np.tan(f / 2); y, x = (np.abs(np.arange(q) + .5 - q / 2) for q in (H, W)); m = np.clip(c * H / 2 - y + .5, 0, 1)[:, None] * np.clip(c * W / 2 - x + .5, 0, 1); px = (2 * np.tan(f / 2) / H)**2; r.append([(g[..., 1] * m).sum() * px, (s[..., 1] * m).sum() * px])
        r = np.array(r); t = r.sum(1); worst.append(np.abs(t / t[0] - 1).max()); print(f'page {k:2d} field {top:.2e}: starlight in points {r[0, 1] / t[0]:.3f} to {r[-1, 1] / t[-1]:.3f} of it; total against the start', (t / t[0]).round(4))
    print('largest change of total light within an octave', f'{max(worst):.4f}')
