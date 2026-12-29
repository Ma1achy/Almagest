"""flux.py <capture> <frame> <x,y,w,h> [extinction scale]: light kept when one distance range alone is thinned, as total light per 8, 32, 128 display px block against every ray.
'point': one ray per block carries light and transmittance. 'mean dust': the block's mean optical depth, what a filtered density gives.
'crossing': the 5% of 8 px blocks where near transmittance and thinned light both vary most inside the block, where their correlation would be lost."""
import sys, numpy as np, study as S
v, k = sys.argv[1], int(sys.argv[2]); S.CROP = [int(a) for a in sys.argv[3].split(',')]; so = float(sys.argv[4]) if len(sys.argv) > 4 else 1.
m = S.meta(v); kx = np.array(m['camera'][k]['kext'][:3], 'f4') * so; kv = float(kx.mean()); ref = S.load(v, k, 'exact'); R = np.array(m['radii']) * S.KPC; full = S.compose(ref, kx)[0]
def blk(a, n): h, w = a.shape[0] // n * n, a.shape[1] // n * n; return a[:h, :w].reshape(h // n, n, w // n, n, -1).mean((1, 3))
def mean(a, b): return np.repeat(np.repeat(blk(a, b), b, 0), b, 1).reshape(a.shape)
def cv(a): q = blk(a, 4); return (np.sqrt(np.maximum(blk(a * a, 4) - q * q, 0)) / np.maximum(q, 1e-30)).mean(-1)
rng = [(0, 1), (1, 2.9), (2.9, 8), (8, 1e9)]
print(v, 'extinction x', so, 'block light error %: bias | RMS at 8 / 32 / 128 px | worst 1% at 32 px | crossing: bias, RMS, share of light')
for lo, hi in rng:
    a = 0 if lo == 0 else int(np.argmin(abs(R - lo))) + 1; z = S.K if hi > 1e8 else int(np.argmin(abs(R - hi))) + 1
    near, L, far = S.compose(ref, kx, 0, a), S.compose(ref, kx, a, z), S.compose(ref, kx, z, S.K); behind = S.over(L, far, kx)[0]; T = np.exp(-kx * near[1][..., None]); c = cv(T) * cv(behind); hot = c >= np.quantile(c, .95) if c.max() > 0 else c < 0
    for b in (2, 4, 8):
        for n, q in (('point', S.share(*L, b, kv, corner=S.CROP[:2], order=3)), ('mean dust', (mean(L[0], b), mean(L[1][..., None], b)[..., 0]))):
            x = S.over(S.over(near, q, kx), far, kx)[0]; e = {s: ((blk(x, s // 2) / blk(full, s // 2)) - 1).ravel() * 100 for s in (8, 32, 128)}; d = (blk(x, 4) - blk(full, 4))[hot]; f = blk(full, 4)[hot]
            print(f"  {lo}-{hi if hi < 1e8 else 'end'} kpc {b}x{b} {n:9s} {100*(x.mean()/full.mean()-1):+.2f} | {' / '.join(f'{np.sqrt((e[s]**2).mean()):.2f}' for s in e)} | {np.percentile(abs(e[32]), 99):.1f}" + (f" | {100*d.sum()/f.sum():+.2f} {100*np.sqrt(((d/f)**2).mean()):.1f} {f.sum()/blk(full, 4).sum():.2f}" if hot.any() else ''))
