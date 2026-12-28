"""Pillars and globules in the light-onto-gas runs. pillar_stats.py FILE.bin ...   lengths in pc
front: depth where the light has reached in the middle column; tall: how far the most advanced neutral gas stands before it (98th and 90th of columns);
wide: width of neutral gas standing half that far out; loose: pieces cut off by the light and their size; skin: thickness of the bright layer (n^2, half height) over the head radius."""
import sys, numpy as np; from scipy import ndimage as nd; from fields import load
def stats(f):
    q, dx, t = load(f); rho, x = q[0], q[3] / q[0]; neu = (x < .5) & (rho > 200); nz, ny, nx = rho.shape; far = np.where(neu.any(2), np.argmax(neu, 2), nx) * dx; ion = x > .5
    lab, k = nd.label(neu); sz = nd.sum(neu, lab, np.arange(1, k + 1)); back = set(np.unique(lab[:, :, -1])) - {0}; loose = [s for i, s in enumerate(sz) if i + 1 not in back and s > (30 if nz > 1 else 12)]
    d = 3 if nz > 1 else 2; rad = [(s * 3 / 4 / np.pi) ** (1 / 3) * dx if d == 3 else (s / np.pi) ** .5 * dx for s in loose]; base = np.median(far); att = np.zeros_like(neu); 
    for b in back: att |= lab == b
    fa = np.where(att.any(2), np.argmax(att, 2), nx) * dx; bm = np.percentile(fa, 75); L98 = bm - np.percentile(fa, 1 if d == 3 else 2); cut = att[:, :, int(max(bm - .5 * L98, 0) / dx)]; l2, k2 = nd.label(cut); w = [(a / (np.pi / 4)) ** .5 * dx if d == 3 else a * dx for a in nd.sum(cut, l2, np.arange(1, k2 + 1))] if k2 else [0]
    em = (rho * x) ** 2; pk = em.max(2); thick = []
    for j, i in zip(*np.nonzero(pk > np.percentile(pk, 60))):
        a = np.argmax(em[j, i]); line = em[j, i]; b = a
        while b > 0 and line[b] > .5 * line[a]: b -= 1
        thick.append((a - b) * dx)
    ne = np.sqrt((em * ion).sum() / max(ion.sum(), 1)); m = neu.sum() * 0 + rho[att].mean() if att.any() else 0; return dict(t_Myr=t * .9778, front=bm, tall=L98, width=float(np.median(w)), pieces=k2, loose=len(loose), loose_radius=float(np.median(rad)) if rad else 0, skin=float(np.median(thick)), n_dense=float(np.percentile(rho[neu], 90)) if neu.any() else 0, n_ion=float(ne))
if __name__ == '__main__':
    for f in sys.argv[1:]: print(f.split('/')[-1], {k: round(v, 3) for k, v in stats(f).items()}, flush=True)
