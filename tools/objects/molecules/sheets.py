"""One table form for all gas light: sheets of light per driver on two coordinates, one of which is what a clump shares.

  light(band) = sum over drivers k of  D_k * e^(s^2 if D_k goes as n^2) * SHEET_k(a, log10 n, s)

a is the quantity that is the same across a clump and its surroundings (ionising flux, ultraviolet field, pressure), written
as a slanted coordinate where that saves room; s is the spread of ln n inside the sample. The spread axis is an exact
lognormal average made at build time, like a mip level; it is not a correction factor.
Library (per line, any filter) -> palette (per band, one object) -> one read per driver in the march.
"""
import numpy as np
import matter as m, solve as so, bands as bd
LC = np.log10(m.C)
TAUS = np.concatenate([[0], np.geomspace(.25, 60, 15)])         # hardening nodes of the exact spectra
GH_X, GH_W = np.polynomial.hermite_e.hermegauss(15); GH_W = GH_W / GH_W.sum()

class Source:
    """Ionising light: a star's temperature or a power law."""
    def __init__(s, kind="star", value=38000.):
        s.G, s.Q, s.left = so.spectrum_rates(kind, value, TAUS); s.kind, s.value = kind, value
    def row(s, left):
        """Fractional row for the share of ionising photons left."""
        return np.interp(-np.asarray(left, float), -s.left, np.arange(len(TAUS)))

def exact(src, logU, logn, row, ab, per_atom=False):
    """[..., line] erg cm3/s: light over n^2, by the full solver."""
    U, n, r = np.broadcast_arrays(*(np.asarray(a, float) for a in (logU, logn, row))); sh = U.shape
    N = 10 ** n.ravel(); L, T, E, X = so.nebula(10 ** (U.ravel() + LC) * N, N, r.ravel().copy(), src.G, src.Q, np.asarray(ab, float), so.NL, per_atom)
    return (L / N[:, None] ** 2).reshape(sh + (so.NL,)), T.reshape(sh)

class Axes:
    def __init__(s, nu=33, nv=25, rows=(0, 2.5, 5, 8, 11.5), sig=(0., .5, 1., 1.5, 2., 2.5), u=(-5., 0.), v=(0., 6.)):
        s.u, s.v, s.rows, s.sig = np.linspace(*u, nu), np.linspace(*v, nv), np.array(rows, float), np.array(sig, float)
    def ext(s, pad=3.):
        """The density axis carried on both sides, for averages over clumps."""
        d = s.v[1] - s.v[0]; k = int(np.ceil(pad / d)); return s.v[0] + d * np.arange(-k, len(s.v) + k)

def library(src, ax, ab, per_atom=False, spread=False):
    """[row, u, v, line] or, with spread, [row, u, v, sigma, line]."""
    if not spread: return exact(src, ax.u[None, :, None], ax.v[None, None, :], ax.rows[:, None, None], ab, per_atom)[0]
    U, V, R, S, X = ax.u[None, :, None, None, None], ax.v[None, None, :, None, None], ax.rows[:, None, None, None, None], ax.sig[None, None, None, :, None], GH_X
    # <n^2 f(n)> of a lognormal = nbar^2 exp(s^2) E[f] with ln n shifted up by 3/2 s^2 (from the mean density); field held fixed.
    d = (1.5 * S ** 2 + S * X) / np.log(10); f, _ = exact(src, U - d, V + d, R, ab, per_atom); return np.einsum("ruvsql,q->ruvsl", f, GH_W)

# ------------------------------------------------------------ reading
ENC = {"linear": (lambda x: x, lambda x: x), "sqrt": (np.sqrt, np.square), "log": (lambda x: np.log2(np.maximum(x, 1e-36)), np.exp2)}
def _loc(x, g):
    t = np.clip((np.asarray(x, float) - g[0]) / (g[1] - g[0]), 0, len(g) - 1); i = np.minimum(t.astype(int), len(g) - 2); return i, t - i
def _locu(x, g):
    i = np.clip(np.searchsorted(g, x, side="right") - 1, 0, len(g) - 2); return i, np.clip((x - g[i]) / (g[i + 1] - g[i]), 0, 1)
def read(tab, axes, coords, enc="sqrt", f16=False, uniform=True):
    """Multilinear read of tab[axes..., channel], as a texture unit does it: stored as enc(value / scale)."""
    E, D = ENC[enc]; scale = tab.reshape(-1, tab.shape[-1]).max(0); T = E(tab / np.maximum(scale, 1e-300))
    if f16: T = T.astype(np.float16).astype(float); T = np.where(np.abs(T) < 6.1e-5, 0, T)     # subnormals may be flushed
    loc = [(_loc if uniform or np.allclose(np.diff(g), g[1] - g[0]) else _locu)(c, g) for c, g in zip(coords, axes)]; out = 0
    for k in range(1 << len(axes)):
        w = 1.; idx = []
        for d, (i, f) in enumerate(loc): b = k >> d & 1; idx.append(i + b); w = w * (f if b else 1 - f)
        out = out + w[..., None] * T[tuple(idx)]
    return D(out) * scale

# ------------------------------------------------------------ low rank
def factor(E, R):
    """E[..., line] ~ sum_r V[..., r] C[r, line]. Each line is first scaled by its own largest value, each state by H-beta's kind
    of brightness, so that faint lines and faint states count. Returns V, C and the state scale (kept in V)."""
    sh = E.shape[:-1]; A = E.reshape(-1, E.shape[-1]); ref = np.sqrt((A ** 2).mean(1)) + 1e-40; col = (A / ref[:, None]).max(0) + 1e-30
    U, S, Vt = np.linalg.svd(A / ref[:, None] / col, full_matrices=False)
    return (U[:, :R] * S[:R] * ref[:, None]).reshape(sh + (R,)), Vt[:R] * col, S

# ------------------------------------------------------------ what a person can see
M_RGB = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]); WP = np.array([.9505, 1., 1.089])
def lab(rgb):
    x = np.maximum(rgb @ M_RGB.T, 0) / WP; f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def delta_e(ref, test, expose=None, level=.6):
    """Colour difference (CIE 1976) of two three-band colours. Each state is exposed by itself so its brightest band sits at `level`,
    unless one exposure is given: the hardest case. A difference of 1 is about the least seen side by side."""
    k = level / np.maximum(ref.max(-1, keepdims=True), 1e-300) if expose is None else expose; return np.linalg.norm(lab(ref * k) - lab(test * k), axis=-1)

def library_fast(src, ax, ab, fine=1):
    """library(spread=True) from one plain solve on a wider, `fine` times finer grid: what the engine's worker should run.
    States solved: 12 000 for the recommended axes at fine = 1, against 740 000 for the direct averages; median error of the averages 0.7 %."""
    du, dv = (ax.u[1] - ax.u[0]) / fine, (ax.v[1] - ax.v[0]) / fine; pu, pv = int(np.ceil(3. / du)), int(np.ceil(3. / dv)); u = ax.u[0] + du * np.arange(-pu, fine * (len(ax.u) - 1) + pu + 1); v = ax.v[0] + dv * np.arange(-pv, fine * (len(ax.v) - 1) + pv + 1)
    # Only the slanted strip a clump can reach is solved: field = u + v stays within the sheet's range.
    U, V = np.meshgrid(u, v, indexing="ij"); on = (U + V >= ax.u[0] + ax.v[0] - du) & (U + V <= ax.u[-1] + ax.v[-1] + du); L = np.zeros((len(ax.rows),) + U.shape + (so.NL,)); rr = ax.rows[:, None]
    L[:, on] = exact(src, U[on][None], V[on][None], rr, ab)[0]; out = np.zeros((len(ax.rows), len(ax.u), len(ax.v), len(ax.sig), so.NL)); a, b = np.meshgrid(ax.u, ax.v, indexing="ij")
    for k, sg in enumerate(ax.sig):
        for x, w in zip(GH_X, GH_W):
            d = (1.5 * sg ** 2 + sg * x) / np.log(10); i, f = _loc(a - d, u); j, g = _loc(b + d, v); f, g = f[..., None], g[..., None]
            out[:, :, :, k] += w * ((1 - f) * ((1 - g) * L[:, i, j] + g * L[:, i, j + 1]) + f * ((1 - g) * L[:, i + 1, j] + g * L[:, i + 1, j + 1]))
    return out, int(on.sum()) * len(ax.rows)
