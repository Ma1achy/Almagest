"""Shell break-up numbers from the pwn and wind runs. shell_stats.py FILE.bin ..."""
import sys, numpy as np, os; from view import *; from scipy import ndimage as nd
def stats(path, m=192, steps=400):
    q, dx, t = load(path); rho, w = q[0], q[2] / q[0]; shell = np.where(w < .3, rho, 0).astype(np.float32); hot = (w > .5).astype(np.float32); st = steps; r = (np.arange(st) + .5) / st
    H = rays(hot, m, True, 1., st); edge = np.where((H > .5).any(2), r[st - 1 - np.argmax(H[:, :, ::-1] > .5, 2)], np.nan)   # outermost hot gas: heads of the bubbles
    D = rays(rho.astype(np.float32), m, True, 1., st); A = rays((w < .3).astype(np.float32), m, True, 1., st); R = np.nanmedian(edge); out = nd.uniform_filter(edge, 9)
    amb = np.median(rho[-8:, -8:, -8:]); dense = (A > .5) & (D > 3 * amb * (1 if True else 1)) & (r[None, None] < 1.05 * edge[:, :, None]); has = dense.any(2); tip = np.where(has, r[np.argmax(dense, 2)], np.nan)
    col = (np.where(A > .5, D, 0) * (r[None, None] < 1.03 * edge[:, :, None]) * r ** 2).sum(2) / st; em = (np.where(dense, D * D, 0) * r ** 2).sum(2) / st
    length = (np.nanmedian(edge) - tip) / R; s = nd.gaussian_filter(col, 1.5); pk = (s == nd.maximum_filter(s, 7)) & (s > 1.5 * s.mean()); nodes = pk[4:-4, 4:-4].sum() / ((m - 8) / m) ** 2 * 8
    v = np.sort(col.ravel())[::-1]; c = np.cumsum(v) / v.sum(); ve = np.sort(em.ravel())[::-1]; ce = np.cumsum(ve) / ve.sum(); hi = np.nanpercentile(edge, 95)
    f = s - s.mean(); P = np.abs(np.fft.fft2(f * np.outer(np.hanning(m), np.hanning(m)))) ** 2; k = np.hypot(*np.meshgrid(np.fft.fftfreq(m) * m, np.fft.fftfreq(m) * m)); ks = np.arange(1, m // 3); pk1 = np.array([P[(k >= a) & (k < a + 1)].sum() for a in ks]); lpk = 4 * (ks[1:] + .5)[np.argmax((pk1 * ks)[1:])]
    dn = D[dense]; return dict(R=R, spread=float(np.nanstd(edge) / R), nodes=float(nodes), l=float(lpk), finger50=float(np.nanpercentile(length, 50)), finger90=float(np.nanpercentile(length, 90)), finger98=float(np.nanpercentile(length, 98)), mass_in_10pc=float(c[int(.1 * len(c))]), mass_in_30pc=float(c[int(.3 * len(c))]), light_in_10pc=float(ce[int(.1 * len(ce))]), holes=float((s < .25 * s.mean()).mean()), dens50=float(np.median(dn) / amb), dens95=float(np.percentile(dn, 95) / amb), reach=float(hi / R)), col, edge, tip
if __name__ == '__main__':
    for p in sys.argv[1:]: s = stats(p)[0]; print(os.path.basename(p), {k: round(v, 3) for k, v in s.items()}, flush=True)
