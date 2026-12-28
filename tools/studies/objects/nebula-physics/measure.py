"""Numbers from pictures and from maps over directions, used alike on our small simulations and on the procedural models."""
import numpy as np
from scipy import ndimage as nd
from skimage.morphology import skeletonize, remove_small_objects
ST = np.ones((3, 3), int)

def centre_radius(im, share=.98):
    """Centre of the object's outline and the radius that holds `share` of the light."""
    y, x = np.indices(im.shape); m = im > .02 * np.percentile(im[im > 0], 99) if (im > 0).any() else im > 0
    ys, xs = np.nonzero(m); lo, hi = lambda v: np.percentile(v, .5), lambda v: np.percentile(v, 99.5)
    c = ((lo(ys) + hi(ys)) / 2, (lo(xs) + hi(xs)) / 2); r = np.hypot(y - c[0], x - c[1]).ravel(); o = np.argsort(r); s = np.cumsum(im.ravel()[o]); return c, float(r[o][np.searchsorted(s, share * s[-1])])

def ridges(im, scale=2.0):
    """Skeleton of the bright threads: places brighter than their surroundings where the brightness bends down across a line."""
    b = nd.gaussian_filter(im.astype(float), scale); wide = nd.gaussian_filter(b, 8 * scale)
    yy, xx, xy = nd.gaussian_filter(b, scale, (2, 0)), nd.gaussian_filter(b, scale, (0, 2)), nd.gaussian_filter(b, scale, (1, 1))
    d = np.sqrt(((xx - yy) / 2) ** 2 + xy ** 2); ev = (xx + yy) / 2 - d; th = .5 * np.arctan2(2 * xy, xx - yy)      # th: across the ridge at ev when xx<yy
    on = (-ev * scale ** 2 > .06 * (wide + .05 * b.max() * .1)) & (b > .15 * np.percentile(b[b > 0], 98) if (b > 0).any() else b > 0)
    return skeletonize(remove_small_objects(on, max_size=int(12 * scale))), th + np.pi / 2

def network(sk, near=0.):
    """How far a skeleton is one net: share of its length in the largest piece, joints and loose ends per piece length, closed loops."""
    n = int(sk.sum())
    if n < 20: return dict(largest=0., ends_per_joint=9., loops=0., length=n)
    g = nd.binary_dilation(sk, ST, iterations=int(near)) if near else sk
    lab, k = nd.label(g, ST); sizes = nd.sum(sk, lab, np.arange(1, k + 1)); nb = nd.convolve(sk.astype(int), ST, mode='constant') - 1
    ends = int((sk & (nb == 1)).sum()); jl, joints = nd.label(sk & (nb >= 3), ST); hole, h = nd.label(~g); return dict(largest=float(sizes.max() / n), ends_per_joint=ends / max(joints, 1), loops=(h - 1) / n * 1000, length=n)

def radialness(im, c, R, lo=.55, hi=.97, scale=2.):
    """Mean of cos 2(angle between a thread and the outward direction), weighted by brightness contrast: +1 all radial, -1 all rings, 0 none."""
    b = nd.gaussian_filter(im.astype(float), scale); gx, gy = nd.sobel(b, 1), nd.sobel(b, 0); s = 3 * scale
    Jxx, Jyy, Jxy = (nd.gaussian_filter(q, s) for q in (gx * gx, gy * gy, gx * gy)); th = .5 * np.arctan2(2 * Jxy, Jxx - Jyy) + np.pi / 2; co = np.hypot(Jxx - Jyy, 2 * Jxy)
    y, x = np.indices(im.shape); r = np.hypot(y - c[0], x - c[1]) / R; ph = np.arctan2(y - c[0], x - c[1]); m = (r > lo) & (r < hi); w = np.sqrt(co)[m]; return float((np.cos(2 * (th - ph))[m] * w).sum() / max(w.sum(), 1e-30))

def slope(im, kmin=6, kmax=60, mask=None):
    """Slope of the two-dimensional power spectrum P(k) ~ k^-s between kmin and kmax waves per picture, brightness over its smooth part."""
    n = min(im.shape); a = im[:n, :n].astype(float); w = np.hanning(n); a = (a - a.mean()) * np.outer(w, w); p = np.abs(np.fft.fft2(a)) ** 2; k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
    e = np.geomspace(kmin, kmax, 12); x = [np.log((e[i] * e[i + 1]) ** .5) for i in range(11)]; v = [np.log(p[(k >= e[i]) & (k < e[i + 1])].mean() + 1e-99) for i in range(11)]; return float(-np.polyfit(x, v, 1)[0])

def power_ratios(im, c, R):
    """Lopet et al.'s measures of lopsidedness: P2/P0 (stretch) and P3/P0 (no mirror), both x 1e7."""
    y, x = np.indices(im.shape); x, y = (x - c[1]) / R, (y - c[0]) / R; m = np.hypot(x, y) <= 1; I = im[m].astype(float); r, t = np.hypot(x, y)[m], np.arctan2(y, x)[m]; P0 = (I.sum()) ** 2; out = []
    for k in (2, 3): a, b = (I * r ** k * np.cos(k * t)).sum(), (I * r ** k * np.sin(k * t)).sum(); out.append((a * a + b * b) / (2 * k * k) / P0 * 1e7)
    return tuple(float(v) for v in out)
def centroid(im): y, x = np.indices(im.shape); s = im.sum(); return float((im * y).sum() / s), float((im * x).sum() / s)

def profile(im, c, R, bins=40):
    y, x = np.indices(im.shape); r = np.hypot(y - c[0], x - c[1]) / R; i = np.minimum((r * bins).astype(int), int(1.5 * bins)); n = np.bincount(i.ravel()); return (np.arange(len(n)) + .5) / bins, np.bincount(i.ravel(), im.ravel()) / np.maximum(n, 1)
def half_light_area(im, c, R):
    """Share of the disc that gives half of the light: small for threads, 0.3-0.4 for an even one."""
    y, x = np.indices(im.shape); v = np.sort(im[np.hypot(y - c[0], x - c[1]) < R])[::-1]; s = np.cumsum(v); return float(np.searchsorted(s, .5 * s[-1]) / len(v))
def elongation(im):
    """Long over short axis of the outline that holds the light, by second moments of a flattened picture."""
    m = (im > .03 * np.percentile(im[im > 0], 99)).astype(float); c = centroid(m); y, x = np.indices(im.shape); C = np.cov(np.vstack([x[m > 0], y[m > 0]])); e = np.linalg.eigvalsh(C); return float(np.sqrt(e[1] / e[0]))

def picture(im):
    """Everything above from one picture (linear light, square, object inside)."""
    im = np.nan_to_num(np.maximum(np.asarray(im, float), 0)); c, R = centre_radius(im); s = max(1.2, R / 220); sk, _ = ridges(im, s); y, x = np.indices(im.shape); inner = np.hypot(y - c[0], x - c[1]) < .7 * R; net = network(sk & inner, near=1); p2, p3 = power_ratios(im, centroid(im), R); r, pr = profile(im, c, R)
    edge = np.interp(.0, [0], [pr[2:8].mean()]); return dict(radius_px=R, largest_net=net['largest'], ends_per_joint=net['ends_per_joint'], loops=net['loops'], radial=radialness(im, c, R, scale=s), slope=slope(im, 2 * im.shape[0] / R, im.shape[0] / R * 14), P2=p2, P3=p3, half_light_area=half_light_area(im, c, R), rim_over_middle=float(pr[int(.6 * 40):40].max() / max(edge, 1e-30)), elongation=elongation(im))
