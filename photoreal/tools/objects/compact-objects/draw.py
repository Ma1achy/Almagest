"""Picture and chart helpers (NumPy and Pillow only). Charts use a palette checked for colour-blind readers."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from units import rgb_of

BG, INK, DIM, GRID = '#191919', '#efefef', '#9c9c9c', '#303030'
SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
S = 2


def font(px, bold=False):
    for f in ('/usr/share/fonts/truetype/liberation/LiberationSans-%s.ttf' % ('Bold' if bold else 'Regular'), '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        try: return ImageFont.truetype(f, px)
        except OSError: pass
    return ImageFont.load_default()


def srgb(x): x = np.clip(x, 0, 1); return np.where(x < .0031308, 12.92 * x, 1.055 * x**(1 / 2.4) - .055)


def tone(xyz, white, glare=0.):
    """XYZ (cd/m2) to 8-bit. `white` is the luminance that lands near white; hue is held while it saturates.
    glare spreads that share of light with an r^-3 halo, a stand-in for the engine's telescope PSF."""
    if glare:
        h, w = xyz.shape[:2]; y, x = np.indices((2 * h, 2 * w)); r = np.hypot(np.minimum(y, 2 * h - y), np.minimum(x, 2 * w - x)); k = 1 / (1 + (r / 1.6)**2)**1.5; k /= k.sum()
        F = np.fft.rfft2(k); g = np.stack([np.fft.irfft2(np.fft.rfft2(xyz[..., c], (2 * h, 2 * w)) * F, (2 * h, 2 * w))[:h, :w] for c in range(3)], -1); xyz = np.maximum(xyz * (1 - glare) + g * glare, 0)
    v = rgb_of(xyz) / white; y = np.maximum(v @ [.2126, .7152, .0722], 1e-12)[..., None]; t = 1 - np.exp(-y); c = v * t / y
    m = np.maximum(c.max(-1, keepdims=True), 1e-12); over = np.maximum(m - 1, 0) / np.maximum(m - t, 1e-9); c = c + (t - c) * np.where(m > 1, over, 0)
    c = c + (1 - c) * np.clip((np.log10(y) - 1) / 2, 0, 1)  # very bright light bleaches
    return Image.fromarray((srgb(c) * 255 + .5).astype(np.uint8))


def ramp(v, name='blue'):
    """Single-hue scale for non-visible light, black to the hue to white."""
    c = dict(blue=(.15, .45, 1.), orange=(1., .42, .10), green=(.12, .75, .45), violet=(.55, .35, 1.))[name]; v = np.clip(v, 0, 1)[..., None]
    return Image.fromarray((srgb(np.clip(v * 1.8, 0, 1)**1.6 * np.array(c) + np.clip(v * 1.8 - .8, 0, 1)**1.6 * (1 - np.array(c))) * 255).astype(np.uint8))


def caption(img, title, sub=''):
    w, h = img.size; o = Image.new('RGB', (w, h + 62), BG); o.paste(img, (0, 62)); d = ImageDraw.Draw(o); d.text((14, 9), title, fill=INK, font=font(21, True)); d.text((14, 36), sub, fill=DIM, font=font(15)); return o


def stack(imgs, cols=1, gap=14):
    rows = [imgs[i:i + cols] for i in range(0, len(imgs), cols)]; W = max(sum(i.width for i in r) + gap * (len(r) + 1) for r in rows); H = sum(max(i.height for i in r) + gap for r in rows) + gap
    o = Image.new('RGB', (W, H), '#0d0d0d'); y = gap
    for r in rows:
        x = gap
        for i in r: o.paste(i, (x, y)); x += i.width + gap
        y += max(i.height for i in r) + gap
    return o


def fmt(v, log):
    if log:
        e = int(round(np.log10(v))); return ('%g' % v) if -2 <= e <= 4 else '1e%d' % e
    return '%g' % (round(v, 6) + 0.)


def chart(title, sub, xlab, ylab, lines, xlim, ylim, w=1200, h=560, xlog=False, ylog=False, marks=(), bands=(), xt=None, yt=None, dash=()):
    """Line chart. lines: (label, x, y[, label position 0..1]). A single y axis; labels sit beside their lines and in a legend."""
    s = S; im = Image.new('RGB', (w * s, h * s), BG); d = ImageDraw.Draw(im); L, R, T, B = 92, 30, 104, 62; X0, X1, Y0, Y1 = L, w - R, h - B, T; lx = np.log10 if xlog else (lambda v: np.asarray(v, float)); ly = np.log10 if ylog else (lambda v: np.asarray(v, float))
    fx = lambda v: X0 + (lx(v) - lx(xlim[0])) / (lx(xlim[1]) - lx(xlim[0])) * (X1 - X0); fy = lambda v: Y0 - (ly(v) - ly(ylim[0])) / (ly(ylim[1]) - ly(ylim[0])) * (Y0 - Y1); f = lambda p, b=False: font(p * s, b)
    d.text((16 * s, 10 * s), title, fill=INK, font=f(21, True)); d.text((16 * s, 38 * s), sub, fill=DIM, font=f(15))

    def ticks(lim, log, given):
        if given is not None: return given
        if log: a, b = np.ceil(np.log10(lim[0]) - 1e-9), np.floor(np.log10(lim[1]) + 1e-9); st = max(1, int(np.ceil((b - a) / 9))); return 10.**np.arange(a, b + 1, st)
        r = (lim[1] - lim[0]) / 6; p = 10**np.floor(np.log10(r)); st = p * min((1, 2, 5, 10), key=lambda q: abs(q * p - r)); return np.arange(np.ceil(lim[0] / st - 1e-9), np.floor(lim[1] / st + 1e-9) + 1) * st
    for (a, b, lab) in bands: d.rectangle([fx(a) * s, Y1 * s, fx(b) * s, Y0 * s], fill='#262626'); d.text((fx(a) * s + 6 * s, (Y0 - 24) * s), lab, fill=DIM, font=f(13))
    for v in ticks(xlim, xlog, xt): x = fx(v); d.line([x * s, Y1 * s, x * s, Y0 * s], fill=GRID, width=s); t = fmt(v, xlog); d.text((x * s - d.textlength(t, f(14)) / 2, (Y0 + 8) * s), t, fill=DIM, font=f(14))
    for v in ticks(ylim, ylog, yt): y = fy(v); d.line([X0 * s, y * s, X1 * s, y * s], fill=GRID, width=s); t = fmt(v, ylog); d.text(((X0 - 8) * s - d.textlength(t, f(14)), (y - 9) * s), t, fill=DIM, font=f(14))
    d.text(((X0 + X1) / 2 * s - d.textlength(xlab, f(15)) / 2, (h - 30) * s), xlab, fill=DIM, font=f(15)); d.text((16 * s, 80 * s) if len(lines) < 2 else (16 * s, 82 * s), ylab, fill=DIM, font=f(14))
    k = X0 + (d.textlength(ylab, f(14)) / s if len(lines) > 1 else 0) - 30
    clip = Image.new('RGB', im.size, BG)
    for i, l in enumerate(lines):
        c = SERIES[i % 8]; x, y = np.asarray(l[1], float), np.asarray(l[2], float); ok = np.isfinite(x) & np.isfinite(y) & ((y > 0) | (not ylog)); px, py = fx(np.where(ok, x, xlim[0])), fy(np.where(ok, y, ylim[0])); vis = ok & (px >= X0 - 1) & (px <= X1 + 1)
        yy = np.clip(py, Y1 - 3, Y0 + 3); on = vis & (py > Y1 - 400) & (py < Y0 + 400); seg = []
        for j in range(len(x) + 1):
            if j < len(x) and on[j] and Y1 - 2 <= py[j] <= Y0 + 2: seg.append((px[j] * s, yy[j] * s)); continue
            if len(seg) > 1:
                if l[0] in dash:
                    for q in range(0, len(seg) - 1): (int(seg[q][0] / (9 * s)) % 2 == 0) and d.line(seg[q:q + 2], fill=c, width=2 * s)
                else: d.line(seg, fill=c, width=2 * s, joint='curve')
            seg = []
        if len(lines) > 1: d.line([(k + 26) * s, 91 * s, (k + 46) * s, 91 * s], fill=c, width=3 * s); d.text(((k + 52) * s, 82 * s), l[0], fill=INK, font=f(14)); k += 40 + d.textlength(l[0], f(14)) / s
    for (x, y, lab) in marks: a, b = fx(x) * s, fy(y) * s; d.ellipse([a - 6 * s, b - 6 * s, a + 6 * s, b + 6 * s], fill=BG); d.ellipse([a - 4 * s, b - 4 * s, a + 4 * s, b + 4 * s], fill=INK); tw = d.textlength(lab, f(14)); d.text((a + 10 * s if a + 10 * s + tw < X1 * s else a - 10 * s - tw, b - 20 * s), lab, fill=INK, font=f(14))
    return im.resize((w, h), Image.LANCZOS)


def bars(title, sub, rows, lim, w=1200, unit=''):
    """Horizontal log bars with the value written at each end."""
    s = S; h = 90 + 34 * len(rows); im = Image.new('RGB', (w * s, h * s), BG); d = ImageDraw.Draw(im); f = lambda p, b=False: font(p * s, b); d.text((16 * s, 10 * s), title, fill=INK, font=f(21, True)); d.text((16 * s, 38 * s), sub, fill=DIM, font=f(15)); X0, X1 = 360, w - 330
    for i, (n, v, note) in enumerate(rows):
        y = 74 + 34 * i; x = X0 + (np.log10(v) - np.log10(lim[0])) / np.log10(lim[1] / lim[0]) * (X1 - X0); d.text(((X0 - 12) * s - d.textlength(n, f(15)), (y + 2) * s), n, fill=INK, font=f(15)); d.rounded_rectangle([X0 * s, y * s, x * s, (y + 20) * s], 4 * s, fill=SERIES[0]); d.text(((x + 10) * s, (y + 2) * s), '%s  %s' % (f'{v:,.0f}' if 10 <= v < 1e5 else '%.2g' % v, note), fill=DIM, font=f(14))
    return im.resize((w, h), Image.LANCZOS)
