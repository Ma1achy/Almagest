"""The app's shared look (src/engine/render/camera/graph/looks.ts, shaders look*.wgsl, meter in auto-exposure-hist.wgsl) for pictures made here: glare, exposure, local contrast,
curve and colour come from the look and the frame, none from the object. Port of those files; input is linear light in display primaries, white 6500 K."""
import numpy as np
from scipy.ndimage import convolve1d, map_coordinates

L709 = np.array([.212639, .715169, .072192])
LOOKS = dict(signature=dict(white=5400, glare=.15, reach=.7, black=.9, margin=2.2, key=.072, stretch=(2.5, 45), contrast=1.6, shoulder=2.5, detail=1., edge=.4, size=3.4, span=1.8, chroma=2.8, limit=.25, rolloff=.85, whiten=5),
             eye=dict(white=5600, glare=.14, reach=.85, black=.8, margin=2.5, key=.09, stretch=(2.5, 55), contrast=1.35, shoulder=2.2, detail=.3, edge=.5, size=3., span=1.8, chroma=1.7, limit=.17, rolloff=.7, whiten=4),
             gallery=dict(white=5000, glare=.1, reach=.75, black=.9, margin=2., key=.085, stretch=(2.5, 48), contrast=1.5, shoulder=3., detail=.7, edge=.35, size=2.6, span=1.6, chroma=2.4, limit=.2, rolloff=.75, whiten=5))
METER = dict(faint=.001, stretch=(2.5, 1000))      # PROPOSED change of the meter, not in the app: count gas down to a thousandth of white as lit (the app: a hundredth), and let the stretch follow


def planck(k):
    t = 1000 / k; x = ((-.2661239 * t - .2343589) * t + .8776956) * t + .17991 if k < 4000 else ((-3.0258469 * t + 2.1070379) * t + .2226347) * t + .24039
    y = ((-1.1063814 * x - 1.3481102) * x + 2.18555832) * x - .20219683 if k < 2222 else ((-.9549476 * x - 1.37418593) * x + 2.09137015) * x - .16748867 if k < 4000 else ((3.081758 * x - 5.8733867) * x + 3.75112997) * x - .37001483
    return np.array([x / y, 1, (1 - x - y) / y])


def white(k):
    """Display primaries to the same with a black body at k as white."""
    B = np.array([[.8951, .2664, -.1614], [-.7502, 1.7135, .0367], [.0389, -.0685, 1.0296]]); R = np.array([[.4123908, .3575843, .1804808], [.212639, .7151687, .0721923], [.0193308, .1191948, .9505322]])
    g = (B @ R @ np.ones(3)) / (B @ planck(k)); return np.linalg.inv(R) @ np.linalg.inv(B) @ np.diag(g) @ B @ R


def meter(l, k, block=8):
    """black, white, stretch: the 2% and 99.5% levels of block means, and the stretch that puts the log mean of the lit part at the look's key."""
    h, w = (np.array(l.shape) // block) * block; b = np.sort(np.maximum(l[:h, :w].reshape(h // block, block, w // block, block).mean((1, 3)).ravel(), 0)); q = lambda p: b[min(int(p * len(b)), len(b) - 1)]
    black, wh = k['black'] * q(.02), k['margin'] * q(.995); u = np.maximum((b[int(.02 * len(b)):int(.98 * len(b))] - black) / (wh - black), 1e-6); lit = u * u / (u * u + k.get('faint', .01)**2); m = max(np.exp((lit * np.log(u)).sum() / max(lit.sum(), 1e-9)), 1e-5)
    lo, hi = np.log(k['stretch'])
    for _ in range(20):
        c = (lo + hi) / 2; s = np.exp(c)
        if np.arcsinh(s * m) / np.arcsinh(s) < k['key']**(1 / k['contrast']): lo = c
        else: hi = c
    return black, wh, np.exp((lo + hi) / 2)


def _down(a):
    f = np.array([1, 3, 3, 1]) / 8.
    for ax in (0, 1): n = a.shape[ax] // 2; a = np.take(convolve1d(a, f, ax, mode='nearest', origin=0), 2 * np.arange(n), ax)
    return a


def _up(a, size):
    y = (np.arange(size[0]) + .5) * a.shape[0] / size[0] - .5; x = (np.arange(size[1]) + .5) * a.shape[1] / size[1] - .5; g = np.meshgrid(y, x, indexing='ij')
    return np.stack([map_coordinates(a[..., c], g, order=1, mode='nearest') for c in range(a.shape[2])], -1)


def colour(rgb, t, k):
    """Oklab chroma: gain for mild colours, a limit that shrinks towards white, paling at the top."""
    c = rgb / np.maximum(rgb @ L709, 1e-30)[..., None]; low = np.maximum(-c.min(-1, keepdims=True), 0); c = (c + low) / (1 + low)
    M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]]); M2 = np.array([[.2104542553, .793617785, -.0040720468], [1.9779984951, -2.428592205, .4505937099], [.0259040371, .7827717662, -.808675766]])
    lab = np.cbrt(c @ M1.T) @ M2.T; v = np.clip(t, 0, 1); own = np.hypot(lab[..., 1], lab[..., 2]); gain = 1 + (k['chroma'] - 1) / (1 + (k['chroma'] * own / k['limit'])**2); s = gain * own / k['limit'] * 1.4 * np.sqrt(v) / (1 - k['rolloff'] * v * v)
    lab[..., 1:] *= (gain / np.sqrt(1 + s * s) * (1 - v**k['whiten']))[..., None]; q = np.maximum(lab @ np.linalg.inv(M2).T, 0)**3 @ np.linalg.inv(M1).T; return q / np.maximum(q @ L709, 1e-6)[..., None]


def develop(im, look='signature', M=None, **change):
    """M: the frame's own bands to display primaries with the look's white, where the frame is not in display primaries of 6500 K."""
    k = {**LOOKS[look], **change}; im = np.maximum(im, 0) @ (white(k['white']) if M is None else M).T; h = im.shape[0]; black, wh, s = meter(im @ L709, k, k.get('block', 4)); x = im / wh; b = black / wh
    log = lambda c: np.log(np.clip(c @ L709, 0, 1) + .5 * b + 3e-4)[..., None]; band = lambda d: d / (1 + (d / k['edge'])**2)
    n = max(2, int(np.log2(h / 7.5))); P = [_down(np.concatenate([np.minimum(x, 6e4), log(x)], -1))]
    for i in range(n): P.append(_down(P[-1]))
    o = np.arange(n) + 1 - np.log2(h / 945); g = k['reach']**o; g /= g.sum(); d = np.exp(-.5 * ((o - k['size']) / k['span'])**2); S = np.zeros_like(P[n])
    for i in range(n - 1, -1, -1): S = _up(S, P[i].shape); S[..., :3] += g[i] * P[i][..., :3]; S[..., 3:] += d[i] * band(P[i][..., 3:] - _up(P[i + 1][..., 3:], P[i].shape))
    S = _up(S, x.shape); near = np.exp(-.5 * ((0 - np.log2(h / 945) - k['size']) / k['span'])**2); local = k['detail'] * (S[..., 3] + near * band(log(x) - _up(P[0][..., 3:], x.shape))[..., 0])
    c = (1 - k['glare']) * x + k['glare'] * S[..., :3]; e = c @ L709 - b; y = .5 * (e + np.sqrt(e * e + (.35 * b)**2)) * np.exp(local) / max(1 - b, 1e-3)
    t = (np.arcsinh(s * y) / np.arcsinh(s))**k['contrast']; t = t * 1.; t = .99 * t * (1 + t**k['shoulder'])**(-1 / k['shoulder']); D = (colour(c, t, k) - 1) * t[..., None]
    z = np.maximum(np.maximum(1e-6, D.max(-1)) / np.maximum(1 - t, 1e-4), np.maximum(1e-6, -D.min(-1)) / np.maximum(t, 1e-6)); v = np.maximum(t[..., None] + D * ((1 + z**4)**-.25)[..., None], 0)
    v = np.where(v < .0031308, 12.92 * v, 1.055 * np.maximum(v, 1e-9)**(1 / 2.4) - .055); return (255 * np.clip(v, 0, 1) + np.random.default_rng(0).random(v.shape)).clip(0, 255).astype(np.uint8), dict(black=black, white=wh, stretch=s)
