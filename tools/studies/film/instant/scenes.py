"""Build linear test scenes (.f32 rgb reflectance) for render.mjs.

python3 tools/studies/film/instant/scenes.py OUTDIR [photo.jpg ...]

chart: ColorChecker (linear sRGB, BabelColor averages), a 12-step grey
wedge over 6 stops either side of 18%, and a sky gradient. Photos are
decoded from sRGB to linear and scaled so their median is 18% grey.
"""
import json
import sys
from pathlib import Path

import numpy as np

CHECKER = [  # sRGB 8-bit, BabelColor average
    (115, 82, 68), (194, 150, 130), (98, 122, 157), (87, 108, 67), (133, 128, 177), (103, 189, 170),
    (214, 126, 44), (80, 91, 166), (193, 90, 99), (94, 60, 108), (157, 188, 64), (224, 163, 46),
    (56, 61, 150), (70, 148, 73), (175, 54, 60), (231, 199, 31), (187, 86, 149), (8, 133, 161),
    (243, 243, 242), (200, 200, 200), (160, 160, 160), (122, 122, 121), (85, 85, 85), (52, 52, 52)]


def linear(v):
    v = np.asarray(v, dtype=np.float64) / 255.0
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def chart(w=480, h=480):
    img = np.zeros((h, w, 3))
    # Sky: zenith deep blue to pale horizon over the top third.
    t = np.linspace(0, 1, h // 3)[:, None]
    zenith, horizon = linear((70, 120, 200)), linear((200, 220, 240))
    img[: h // 3] = (zenith * (1 - t) + horizon * t)[:, None, :] * 2.5
    patches = linear(CHECKER)
    pw, ph = w // 6, (h // 3) // 4
    for i, c in enumerate(patches):
        y, x = h // 3 + (i // 6) * ph, (i % 6) * pw
        img[y:y + ph, x:x + pw] = c
    wedge = 0.18 * 2.0 ** np.linspace(-6, 5, 12)
    y0, ww = 2 * h // 3, w // 12
    for i, v in enumerate(wedge):
        img[y0:, i * ww:(i + 1) * ww] = v
    return img, {'wedge': wedge.tolist(), 'checker_rows': [h // 3, ph, pw], 'wedge_row': y0, 'wedge_w': ww}


def photo(path, long=480):
    from PIL import Image
    im = Image.open(path).convert('RGB')
    s = long / max(im.size)
    im = im.resize((max(8, round(im.size[0] * s) // 8 * 8), max(8, round(im.size[1] * s) // 8 * 8)), Image.LANCZOS)
    a = linear(np.asarray(im))
    return a * (0.18 / max(1e-4, np.median(a.mean(-1)))), {}


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    items = [('chart', *chart())] + [(Path(p).stem, *photo(p)) for p in sys.argv[2:]]
    scenes = []
    for name, img, meta in items:
        img.astype('<f4').tofile(out / f'{name}.f32')
        scenes.append({'name': name, 'f32': str(out / f'{name}.f32'), 'width': img.shape[1], 'height': img.shape[0], **meta})
    (out / 'scenes.json').write_text(json.dumps(scenes, indent=1))


if __name__ == '__main__':
    main()
