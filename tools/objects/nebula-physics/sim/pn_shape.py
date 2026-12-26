"""Shape of the hot bubble in an equator-heavy slow wind, from the 2D runs, against two one-line laws.
 code:   r ~ g^(-1/5)                                                        (cloud/planetary shape.ts windLaw/surface)
 front:  every point of the skin moves along its normal at v = v_eq / sqrt(g) r / r_eq ... (even pressure pushing gas of density g / r^2)"""
import sys, os, glob, re, numpy as np; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from fields import load
def law(c, gq, gb): return 1 - (1 - gq) * (1 - np.exp(-2 * gb * c * c)) / (1 - np.exp(-2 * gb))
def outline(path, m=60):
    q, dx, t = load(path); w = (q[2] / q[0])[0]; r = np.arange(.02, 2.2, dx / 2); out = []
    for th in (np.arange(m) + .5) / m * np.pi / 2:                       # from the pole
        x, y = np.sin(th) * r / dx - .5, np.cos(th) * r / dx - .5; ok = (x > 0) & (y > 0) & (x < w.shape[1] - 1) & (y < w.shape[0] - 1); v = w[y[ok].astype(int), x[ok].astype(int)]; h = np.nonzero(v > .5)[0]; out.append(r[ok][h[-1]] if len(h) else np.nan)
    return np.array(out), t
def front(gq, gb, req, r0, m=400):
    """Front law: even pressure inside drives each point outward along its normal at speed ~ (density)^-1/2 = r / sqrt(g). Until the equator reaches req."""
    th = np.linspace(0, np.pi / 2, m); x, y = r0 * np.sin(th), r0 * np.cos(th); 
    while x[-1] < req and y[0] < 4 * req + 20 * r0:
        r = np.hypot(x, y); v = r / np.sqrt(law(y / np.maximum(r, 1e-9), gq, gb)); dt = .2 * np.median(np.hypot(np.diff(x), np.diff(y))) / v.max(); dt = max(dt, .002 * req / v.max())
        tx, ty = np.gradient(x), np.gradient(y); l = np.hypot(tx, ty); nx, ny = -ty / l, tx / l; nx[0], ny[0], nx[-1], ny[-1] = 0, 1, 1, 0; x, y = np.maximum(x + v * dt * nx, 0), np.maximum(y + v * dt * ny, 0); x[0] = 0; y[-1] = 0
        s = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]; u = np.linspace(0, s[-1], m); x, y = np.interp(u, s, x), np.interp(u, s, y)
        r = np.hypot(x, y); a = np.arctan2(x, y); keep = np.r_[True, np.diff(np.maximum.accumulate(a)) > 1e-9]; x, y = x[keep], y[keep]; s = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]; u = np.linspace(0, s[-1], m); x, y = np.interp(u, s, x), np.interp(u, s, y)
    return x, y
if __name__ == '__main__':
    D = sys.argv[1]; print('pole/eq density  belt b | simulated: length/waist  widest/waist | front law: length/waist | r~g^-1/5')
    for gq in (.5, .2, .05, .01):
        for gb in (.5, 3):
            fs = sorted(glob.glob(f'{D}/e_{gq}_{gb}.?.bin')); 
            if not fs: continue
            row = []
            for f in fs[2:]:
                R, t = outline(f); th = (np.arange(60) + .5) / 60 * np.pi / 2; waist = np.nanmedian(R[-6:]); row.append((waist, np.nanmax(R * np.cos(th)) / waist, np.nanmax(R * np.sin(th)) / waist))
            x, y = front(gq, gb, row[-1][0], .08); print(gq, gb, '|', ' '.join('%.2f: %.2f %.2f ' % r for r in row), '| %.2f %.2f' % (y.max() / x[-1], x.max() / x[-1]), '| %.2f' % gq ** -.2)
