"""From marched light to pictures: true line colours, wide-winged glare, a film curve that rolls off to white, stars behind."""
import numpy as np
from importance import xyz
M = np.array([[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]])
def rgb_of(um):
    """Linear sRGB of one spectral line; colours outside the screen's range move towards grey of the same luminance."""
    X = xyz(um); c = M @ X; Y = X[1]; lo = c.min(); return c if lo >= 0 else Y + (c - Y) * Y / (Y - lo)
def glare(im, frac=.10, scales=((.0025, .5), (.012, .3), (.05, .2))):
    """Light scattered by the optics, wide wings, on everything alike. Total light kept."""
    h, w = im.shape[:2]; fy, fx = np.fft.fftfreq(2 * h)[:, None], np.fft.rfftfreq(2 * w)[None]; f = np.sqrt(fx * fx + fy * fy); K = (1 - frac) + frac * sum(a * np.exp(-2 * np.pi * f * s * w) for s, a in scales)
    p = np.zeros((2 * h, 2 * w, 3), np.float32); p[:h, :w] = im; return np.maximum(np.fft.irfft2(np.fft.rfft2(p, axes=(0, 1)) * K[..., None], axes=(0, 1))[:h, :w], 0).astype(np.float32)
def film(im, exposure):
    """Straight at low light, rolling off to white; bright colours lose colour the way film dyes do."""
    x = im * exposure; Y = (x * [.2126, .7152, .0722]).sum(-1, keepdims=True); g = 1 - np.exp(-Y); t = np.clip(g ** 3 * .8, 0, 1); c = x / np.maximum(Y, 1e-9) * g; c = c * (1 - t) + g * t; over = np.maximum(c.max(-1, keepdims=True), 1); c = g + (c - g) * np.where(over > 1, (1 - g) / np.maximum(over - g, 1e-6), 1)
    c = np.clip(c, 0, 1); return np.where(c < .0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - .055)
def stars(W, H, seed=1, n=3600, flux=1.):
    g = np.random.default_rng(seed); im = np.zeros((H, W, 3), np.float32); x, y = g.uniform(1, W - 2, n), g.uniform(1, H - 2, n); f = flux * (W / 400) ** 1.7 * np.minimum((1 - g.random(n)) ** -1.05, 1500) * .02; T = np.clip(g.lognormal(np.log(5200), .33, n), 2800, 20000)
    l = np.linspace(.4, .7, 13)
    for i in range(n):
        c = np.maximum(M @ (xyz(l) @ (l ** -5 / np.expm1(14388 / l / T[i]))), 0); c = c / c.mean() * f[i]; X, Y = int(x[i]), int(y[i]); a, b = x[i] - X, y[i] - Y
        for dx, dy, w in ((0, 0, (1 - a) * (1 - b)), (1, 0, a * (1 - b)), (0, 1, (1 - a) * b), (1, 1, a * b)): im[Y + dy, X + dx] += c * w
    return im
def expose(im, q=.985, level=1.4): v = (im * [.2126, .7152, .0722]).sum(-1); return level / np.quantile(v[v > 0], q)
def load(path, K): a = np.fromfile(path, np.float32); W = int(round((a.size / K) ** .5)); return a.reshape(W, W, K)
def save(path, im):
    from PIL import Image; Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(path, optimize=True)
def label(im, text, xy=(14, 10), size=None):
    from PIL import Image, ImageDraw, ImageFont
    import matplotlib; p = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)); d = ImageDraw.Draw(p); s = size or max(13, im.shape[1] // 42); d.text(xy, text, fill=(225, 225, 225), font=ImageFont.truetype(matplotlib.get_data_path() + "/fonts/ttf/DejaVuSans.ttf", s), stroke_width=1, stroke_fill=(0, 0, 0)); return np.asarray(p) / 255.
def tile(rows): return np.concatenate([np.concatenate(r, 1) for r in rows], 0)
