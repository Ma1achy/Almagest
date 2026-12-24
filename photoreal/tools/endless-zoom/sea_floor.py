"""sea_floor.py PAGES OUT: a copy of one-world's land pages in which open sea stays sea at every level.

Fault met on the zoom: from level 5 on, the sea floor's own relief reaches above the water in thousands of specks that level 4 does not have, so an ocean seen
from afar flickers between water and land. Where the clean coarse page has more than 150 m of water, finer pages are held 30 m under it."""
import glob, os, shutil, sys
import numpy as np
import cv2


def read(f): h = np.fromfile(f, 'f8', 8); n = int(h[0]); return h, n, np.fromfile(f, 'f4', n * n, offset=64).reshape(n, n)


if __name__ == '__main__':
    a, b = sys.argv[1:3]; os.makedirs(b, exist_ok=True); h0, n0, H0 = read(f'{a}/L4.pg')
    for f in sorted(os.listdir(a)):
        if not os.path.isfile(f'{a}/{f}') or f.endswith('.tmp') or os.path.exists(f'{b}/{f}'): continue
        shutil.copy(f'{a}/{f}', f'{b}/{f}.new')
        if f[0] == 'L' and f.endswith('.pg') and f != 'L4.pg':
            h, n, H = read(f'{a}/{f}'); x = ((np.arange(n) + .5 - n / 2) * h[1] + h[3]) / h0[1] + n0 / 2 - .5; y = ((np.arange(n) + .5 - n / 2) * h[1] + h[4]) / h0[1] + n0 / 2 - .5
            c = cv2.remap(H0, np.broadcast_to(x[None], (n, n)).astype('f4'), np.broadcast_to(y[:, None], (n, n)).astype('f4'), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); w = (c < -150) & (H > -30); H[w] = -30; print(f, f'{w.mean():.4f} of it held under water')
            with open(f'{b}/{f}.new', 'r+b') as o: o.seek(64); o.write(H.tobytes())
        os.replace(f'{b}/{f}.new', f'{b}/{f}')
