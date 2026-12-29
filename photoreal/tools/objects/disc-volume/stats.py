"""The gas pattern measured as simulations are measured: autocorrelation of density in a patch 1.5 r wide, averaged over moments, and the
rms contrast at the midplane and at the photosphere. Compare with Beckwith et al. 2011, Schnittman et al. 2006, Hirose et al. 2009 (see the review)."""
import math, sys
import numpy as np
from numba import njit, prange
import link, shots as S, model as M, march as X, feed as FD


@njit(parallel=True, cache=True)
def patch(r0, n, w, zh, t, R, lr0, dlr, F, E, PT):
    """ln density on a square n x n patch, side w (units of r0): rows radius, columns azimuth."""
    o_ = np.empty((n, n, 2))
    for i in prange(n):
        W = np.empty((4, 4)); o = np.empty(10); lr = math.log(r0) + w * ((i + .5) / n - .5)
        for j in range(n): z = zh * math.exp(X.row(R, lr, lr0, dlr, 1)); o_[i, j, 0] = X.density(lr, w * j / n, z, t, R, lr0, dlr, F, 0., W, o, E, PT, *X.NOMAP)[0]; o_[i, j, 1] = o[0]
    return o_


def main(r0=20., n=384, w=1.5):
    d = M.Disc(**S.HERO); E = np.zeros(FD.NE); PT = np.zeros((1, 6)); dl = d.lr[1] - d.lr[0]; H = np.interp(math.log(r0), d.lr, d.H); Z = np.interp(math.log(r0), d.lr, d.Z); print(f'at r = {r0}: Z/r = {Z / r0:.3f}, H/r = {H / r0:.3f}')
    for name, zh in (('midplane', 0.), ('photosphere', Z / H)):
        A = 0; c = []
        for k in range(24):
            q = patch(r0, n, w, zh, 1e5 + 7e3 * k, d.R, d.lr0, dl, d.F, E, PT)[..., 0]; q = np.exp(q - q.max()); q = q / q.mean(1, keepdims=True) - 1; c.append(q.std()); f = np.fft.rfft2(q, (2 * n, 2 * n)); A = A + np.fft.irfft2(abs(f)**2)
        A = np.fft.fftshift(A)[n // 2:-n // 2, n // 2:-n // 2]; m = n // 2; tri = 1 - abs(np.arange(n) - m) / n; A = A / (tri[:, None] * tri[None]); A /= A[m, m]; y, x = np.mgrid[-m:n - m, -m:n - m] * (w / n)
        k = A > math.exp(-1); mx = [(x * x)[k].mean(), (x * y)[k].mean(), (y * y)[k].mean()]; th = .5 * math.atan2(2 * mx[1], mx[0] - mx[2]); s = np.arange(0, m) * (w / n); from scipy.ndimage import map_coordinates
        L = [s[np.argmax(map_coordinates(A, [m + s * n / w * math.sin(a), m + s * n / w * math.cos(a)], order=1) < math.exp(-2)) or -1] for a in (th, th + math.pi / 2)]
        print(f'{name}: rms contrast {np.mean(c):.2f}, tilt to the orbit {abs(math.degrees(th)):.0f} deg, long axis {L[0] * r0 / Z:.2f} Z = {L[0]:.2f} r = {math.degrees(L[0]):.0f} deg, short {L[1] * r0 / Z:.2f} Z = {L[1]:.2f} r')


if __name__ == '__main__': main()
