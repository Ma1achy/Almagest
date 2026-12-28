"""Finer structure than the grid, hung on the gas itself: every cell knows where its gas began (three labels carried by the flow), and noise is read
at those labels. Shear draws the pattern out along the motion, compression squeezes it, and it moves with the gas. Where the labels change by more
than the noise can follow within a cell the detail fades, because there the gas is mixed."""
import numpy as np


def up(a, k):
    """k times finer, linear between cell centres (reference; the GPU gets this from its texture unit)."""
    for ax in range(3):
        n = a.shape[ax]; x = (np.arange(n * k) + .5) / k - .5; i = np.clip(np.floor(x).astype(int), 0, n - 2); f = np.clip(x - i, 0, 1).astype(np.float32).reshape([-1 if j == ax else 1 for j in range(3)]); a = np.take(a, i, ax) * (1 - f) + np.take(a, i + 1, ax) * f
    return a


def tile(n, seed, slope=-3.4):
    k = np.fft.fftfreq(n) * n; r = np.sqrt(k[:, None, None]**2 + k[None, :, None]**2 + k[None, None, :n // 2 + 1]**2); r[0, 0, 0] = 1; f = np.fft.rfftn(np.random.default_rng(seed).standard_normal((n, n, n))) * r**(slope / 2) * (r >= 2); a = np.fft.irfftn(f, (n,) * 3); return (a / a.std()).astype(np.float32)


def read(T, p):
    n = T.shape[0]; i = [np.floor(c).astype(np.int32) for c in p]; f = [c - j for c, j in zip(p, i)]; o = 0
    for m in range(8):
        w = 1.; ix = []
        for d in range(3): b = m >> d & 1; w = w * (f[d] if b else 1 - f[d]); ix.append((i[d] + b) % n)
        o = o + (w * T[ix[2], ix[1], ix[0]]).astype(np.float32)
    return o.astype(np.float32)


def sharpen(light, labels, dx, k=2, size=1.6, amp=.8, seed=5, n=96):
    """light [c][z][y][x] and labels [3][z][y][x] -> light k times finer with detail. Mean light kept locally to first order."""
    T = tile(n, seed); L = [up(a, k) for a in labels]; h = dx / k; g = np.zeros_like(L[0])
    for a in labels: g += up(sum(np.gradient(a, dx, axis=ax)**2 for ax in range(3)).astype(np.float32), k)
    cell = size / (n / 8); s = np.sqrt(g / 3) * h / cell; a = amp * np.exp(-(s / 1.6)**2); e = np.exp(a * read(T, [c / cell for c in L]) - .5 * a * a); return np.stack([up(c, k) * e for c in light])
