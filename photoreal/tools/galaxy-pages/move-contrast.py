"""Contrast left after moves, from what move-test.mjs saved.
   python3 move-contrast.py picture.f32 width height prefix name:dx:dy ...   (dx dy: the shift that move-test.mjs prints)
The picture is in grey levels. Per tile of 32 texels, power in bands of 1-2, 2-4 and 4-8 texels against the picture's own, median, square root;
then the change in levels. Stars are left out: they are not in the store."""
import sys
import numpy as np
W, H = int(sys.argv[2]), int(sys.argv[3]); B = 32
a = np.fromfile(sys.argv[1], np.float32).reshape(H, W); ny, nx = H // B, W // B
def blur(x, s):
    k = np.exp(-.5 * (np.arange(-int(3 * s) - 1, int(3 * s) + 2) / s) ** 2); k /= k.sum()
    for ax in (0, 1): x = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), ax, x)
    return x
def bands(x): q = [x] + [blur(x, s) for s in (.7, 1.4, 2.8)]; return [q[i] - q[i + 1] for i in range(3)]
star = blur((a - blur(a, 3) > 12).astype(float), 3) > .01
def tiles(x): return (np.where(star, 0, x) ** 2)[:ny * B, :nx * B].reshape(ny, B, nx, B).mean((1, 3))[1:-1, 1:-1]
own = bands(a); fy, fx = np.fft.fftfreq(H)[:, None], np.fft.fftfreq(W)[None]
for arg in sys.argv[5:]:
    name, dx, dy = arg.split(':'); m = 64 * np.fromfile(f'{sys.argv[4]}-{name}.f32', np.float32).reshape(H, W)
    m = np.real(np.fft.ifft2(np.fft.fft2(m) * np.exp(-2j * np.pi * (fx * float(dx) + fy * float(dy)))))
    kept = [np.sqrt(np.median(tiles(x) / np.maximum(tiles(y), 1e-6))) for x, y in zip(bands(m), own)]; e = np.sqrt(tiles(m - a))
    print(name.ljust(8), 'kept', *[f'{v:.2f}' for v in kept], '| change in levels: median', f'{np.median(e):.2f}', 'p90', f'{np.percentile(e, 90):.2f}')
