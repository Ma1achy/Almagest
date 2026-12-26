"""Random starting gas for the runs: a Gaussian field with power ~ k^-slope, unit variance times sigma, as raw float32 (x fastest).
fields.py OUT nx ny nz slope sigma seed [kmin]   (sigma: rms of ln density; mean density kept; kmin: longest wave, in waves per box)"""
import sys, numpy as np
def grf(shape, slope, sigma, seed, kmin=1):
    r = np.random.default_rng(seed); f = np.fft.rfftn(r.standard_normal(shape).astype(np.float32)); m = max(shape)
    ks = np.meshgrid(*[np.fft.fftfreq(n) * m for n in shape[:-1]], np.fft.rfftfreq(shape[-1]) * m, indexing='ij'); k = np.sqrt(sum(x * x for x in ks))
    a = np.where(k >= kmin - .01, np.maximum(k, 1e-3) ** (-slope / 2), 0); g = np.fft.irfftn(f * a, s=shape, axes=tuple(range(len(shape)))); g = (g - g.mean()) / g.std() * sigma
    return (g - np.log(np.exp(g).mean())).astype(np.float32)
def load(path):
    """A file from Gas::save: dict of arrays [z, y, x], in the order written, and dx, t."""
    h = np.fromfile(path, np.int32, 4); g = np.fromfile(path, np.float32, 4, offset=16); a = np.fromfile(path, np.float32, offset=32).reshape(h[3], h[2], h[1], h[0]); return a, float(g[0]), float(g[1])
if __name__ == '__main__':
    o, nx, ny, nz, sl, sg, sd = sys.argv[1:8]; s = (int(nz), int(ny), int(nx)); s = s[1:] if s[0] == 1 else s
    grf(s, float(sl), float(sg), int(sd), float(sys.argv[8]) if len(sys.argv) > 8 else 1).tofile(o)
