"""From linear light to a picture, like a camera: one exposure, glare from true brightness, a film-like shoulder.
usage: develop.py IN.f32 W H OUT.png [EXPOSURE_PERCENTILE or =VALUE]   (exposure: light that lands at middle grey)"""
import sys
import numpy as np
from scipy.signal import fftconvolve
from PIL import Image


def glare(img, share=0.06):
    """A wide-winged lens: most light stays, a small share falls off as r^-2.5 out to a third of the picture."""
    n = min(img.shape[:2]) // 3
    y, x = np.mgrid[-n:n + 1, -n:n + 1]
    k = (1 + (x * x + y * y) / 2.2**2) ** -1.25 * np.clip(1 - np.hypot(x, y) / n, 0, 1)
    k /= k.sum()
    return np.stack([(1 - share) * img[..., c] + share * fftconvolve(img[..., c], k, "same") for c in range(3)], -1)


def film(x):
    """Straight in the shadows, rolling off to white: colour drains only near the top."""
    top = x.max(-1, keepdims=True)
    y = 1 - np.exp(-top)
    c = x / np.maximum(top, 1e-12)
    white = np.clip((top - 1.0) / 6.0, 0, 1) ** 0.7
    return y * (c * (1 - white) + white)


def develop(img, light):
    img = np.maximum(glare(img), 0) * (0.2 / light)
    v = film(img)
    s = np.where(v < 0.0031308, 12.92 * v, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
    rng = np.random.default_rng(1)
    return np.clip(s * 255 + rng.uniform(-0.5, 0.5, s.shape), 0, 255).round().astype(np.uint8)


if __name__ == "__main__":
    w, h = int(sys.argv[2]), int(sys.argv[3])
    img = np.fromfile(sys.argv[1], np.float32).reshape(h, w, 3)
    e = sys.argv[5] if len(sys.argv) > 5 else "99.5"
    lum = img @ [0.2126, 0.7152, 0.0722]
    light = float(e[1:]) if e[0] == "=" else float(np.percentile(lum[lum > 0], float(e)))
    Image.fromarray(develop(img, light)).save(sys.argv[4])
    print(sys.argv[4].split("/")[-1], "grey at", f"{light:.3g}", "max", f"{lum.max():.3g}")
