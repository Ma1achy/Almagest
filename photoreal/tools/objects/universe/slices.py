"""Slices of the web with galaxies as dots in their true colours, light added up.
usage: slices.py OUT.png THICK_MPC Z0 X0 X1 Y0 Y1 WIDTH_PX FILES.f64..."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from develop import film

UM = np.array([0.1539, 0.2316, 0.355, 0.4686, 0.6166, 0.748, 0.893, 1.99])


def lobe(x, m, a, b):
    return np.exp(-0.5 * ((x - m) / np.where(x < m, a, b)) ** 2)


def colour(light):
    """Linear sRGB of F_nu in eight bands, white = 5800 K; the same sums as paint.ts."""
    u = np.arange(0.4, 0.71, 0.02)
    n = u * 1000
    X = 1.056 * lobe(n, 599.8, 37.9, 31) + 0.362 * lobe(n, 442, 16, 26.7) - 0.065 * lobe(n, 501.1, 20.4, 26.2)
    Y = 0.821 * lobe(n, 568.8, 46.9, 40.5) + 0.286 * lobe(n, 530.9, 16.3, 31.1)
    Z = 1.217 * lobe(n, 437, 11.8, 36) + 0.681 * lobe(n, 459, 26, 13.8)
    M = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.204, 1.057]]) @ np.array([X, Y, Z])
    pl = u**-5 / (np.exp(14388 / (u * 5800)) - 1)
    M = M / (M @ pl / pl.sum())[:, None] / len(u)
    out = np.zeros((len(light), 3))
    L = np.log(np.maximum(light, 1e-9))
    for i, w in enumerate(u):
        j = np.clip(np.searchsorted(np.log(UM), np.log(w)) - 1, 0, 6)
        f = (np.log(w) - np.log(UM[j])) / (np.log(UM[j + 1]) - np.log(UM[j]))
        out += (np.exp(L[:, j] * (1 - f) + L[:, j + 1] * f) * (0.6166 / w) ** 2)[:, None] * M[:, i]
    return np.maximum(out, 0)


def main():
    out, thick, z0, x0, x1, y0, y1, w = sys.argv[1], *map(float, sys.argv[2:9])
    w = int(w)
    A = np.concatenate([np.fromfile(f).reshape(-1, 20) for f in sys.argv[9:]])
    k = w / (x1 - x0)
    h = int((y1 - y0) * k)
    t = (A[:, 3] >= z0) & (A[:, 3] < z0 + thick) & (A[:, 1] > x0 - 2) & (A[:, 1] < x1 + 2) & (A[:, 2] > y0 - 2) & (A[:, 2] < y1 + 2)
    A = A[t]
    c = colour(A[:, 12:20])
    img = np.zeros((h, w, 3))
    px, py = (A[:, 1] - x0) * k, h - (A[:, 2] - y0) * k
    size = 0.55 + 0.75 * np.clip(np.log10(A[:, 16]) - 9.6, 0, 2)              # wider for brighter ones, light kept
    for x, y, s, q in zip(px, py, size, c):
        r = int(3 * s) + 1
        i0, i1, j0, j1 = max(0, int(y) - r), min(h, int(y) + r + 1), max(0, int(x) - r), min(w, int(x) + r + 1)
        if i0 >= i1 or j0 >= j1:
            continue
        g = np.exp(-0.5 * (((np.arange(i0, i1) - y) ** 2)[:, None] + ((np.arange(j0, j1) - x) ** 2)[None]) / s**2) / (2 * np.pi * s * s)
        img[i0:i1, j0:j1] += g[..., None] * q
    v = film(img / 6e9)
    v = np.where(v < 0.0031308, 12.92 * v, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
    im = Image.fromarray(np.clip(v * 255, 0, 255).round().astype(np.uint8))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype("DejaVuSans.ttf", max(16, w // 90))
    bar = 50 if x1 - x0 > 150 else 10
    m = w // 60
    d.line([(m, h - m), (m + bar * k, h - m)], fill=(220, 220, 220), width=3)
    d.text((m, h - m - w // 60 - 12), f"{bar} Mpc   slab {thick:g} Mpc thick   {len(A)} galaxies, true colours, dots not to scale", fill=(220, 220, 220), font=f)
    im.save(out)


main()
