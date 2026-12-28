"""Remnant in lumpy gas: does each direction run as (density met)^-1/2, and which directions cool? snr_stats.py RUN.k.bin start_field.bin"""
import sys, numpy as np; from view import *; from numpy.polynomial import polynomial
def dirs(m=4000): i = np.arange(m) + .5; z = 1 - 2 * i / m; p = i * 2.399963; s = np.sqrt(1 - z * z); return np.stack([s * np.cos(p), s * np.sin(p), z], 1)
def along(a, d, r, dx, box): p = ((d[:, None, :] * r[None, :, None] + box) / dx - .5).round().astype(int).clip(0, a.shape[0] - 1); return a[p[..., 2], p[..., 1], p[..., 0]]
def stats(run, fld, k, n0=1.):
    q, dx, t = load(f'{run}.{k}.bin'); n = q.shape[1]; box = n * dx / 2; start = n0 * np.exp(np.fromfile(fld, np.float32).reshape(n, n, n)); d = dirs(); r = np.arange(.5 * dx, box, dx / 2); hit = along(q[3], d, r, dx, box) > 0
    R = r[len(r) - 1 - np.argmax(hit[:, ::-1], 1)]; g = along(start, d, r, dx, box); w = r[None, :] ** 2 * (r[None, :] < R[:, None]); met = (g * w).sum(1) / w.sum(1); lm, lr = np.log(met), np.log(R / np.median(R)); inside = R < .97 * box; s = np.polyfit(lm[inside], lr[inside], 1)[0]; c = np.corrcoef(lm[inside], lr[inside])[0, 1]
    L = (along(np.maximum(q[4], 0), d, r, dx, box) * w).sum(1); L = L / L.mean(); o = np.sort(L)[::-1]; cs = np.cumsum(o) / o.sum(); half = np.searchsorted(cs, .5) / len(o); ninety = np.searchsorted(cs, .9) / len(o); cl = np.corrcoef(np.log(met), np.log(L + 1e-3))[0, 1]
    return dict(t_kyr=t * 977.8, Rmed=float(np.median(R)), spread=float(np.std(lr[inside])), slope=float(s), corr=float(c), rms_lnmet=float(lm.std()), half_light_share=half, ninety_light_share=ninety, light_vs_density=float(cl), left_box=float(1 - inside.mean()))
if __name__ == '__main__':
    for k in range(4): print(sys.argv[1].split('/')[-1], k, {a: round(b, 3) for a, b in stats(sys.argv[1], sys.argv[2], k).items()}, flush=True)
