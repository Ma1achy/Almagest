"""Labelled comparison sheets from saved linear pictures. python sheets.py OUT split|bands|mass|rate|spin|tilt|raise"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import link, develop as V


def label(b, text):
    i = Image.fromarray(b); ImageDraw.Draw(i).text((12, 8), text, fill=(235, 235, 235), font=ImageFont.load_default(max(b.shape[1] // 42, 11)), stroke_width=2, stroke_fill=(0, 0, 0)); return np.array(i)


def grid(ims, cols):
    h, w = ims[0].shape[:2]; r = -(-len(ims) // cols); o = np.zeros((r * h, cols * w, 3), np.uint8)
    for k, i in enumerate(ims): o[k // cols * h:(k // cols + 1) * h, k % cols * w:(k % cols + 1) * w] = i
    return o


def shift_map(rec):
    """g by colour, blue above 1, red below, with contours every 0.1."""
    g = rec[..., 1]; k = rec[..., 0] > 0; x = np.clip(np.log(np.where(k, g, 1)) / np.log(2.2), -1, 1)[..., None]; c = np.where(x > 0, 1 - x * np.array([.85, .55, .05]), 1 + x * np.array([.1, .7, .95])) * k[..., None]
    q = np.where(k, np.floor(g * 10), -99); e = np.zeros_like(k); e[1:] |= (q[1:] != q[:-1]) & k[1:] & k[:-1]; e[:, 1:] |= (q[:, 1:] != q[:, :-1]) & k[:, 1:] & k[:, :-1]; c[e] *= .25; return (255 * c**.8).astype(np.uint8)


def false_colour(im):
    """Bands no eye sees: brightness only, one plain warm ramp, so colour carries no message."""
    x = V.glare(im * V.meter(im, .7), .06) @ V.LUMA; y = (x / (x + .82))[..., None]; return V.srgb8(np.clip(np.concatenate([y**.75, y**1.15, y**1.9], -1), 0, 1))


def main(out, what, pre='M', *extra):
    L = lambda n: np.load(f'{out}/{pre}-{n}.npz'); D = lambda z, **k: V.develop(z['im'], z['sky'] if z['sky'].ndim == 3 else None, **k)[0]
    if what == 'split':
        a = L('split-all'); e = V.meter(a['im'], .8); P = [label(D(L('split-' + n), exposure=e), t) for n, t in (('none', 'no shift'), ('clock', 'clocks only (gravity and time dilation)'), ('orbit', 'motion only'), ('all', 'both: what is seen'))]; P += [label(shift_map(a['rec']), 'seen / emitted frequency, contours every 0.1')]; r = a['rec']; print('g over the disc, 1st to 99th percentile', np.percentile(r[..., 1][r[..., 0] > 0], [1, 50, 99]))
    elif what == 'bands': P = [label(false_colour(L('band-' + b)['im']) if b != 'eye' else D(L('split-all'), ev=.8), t) for b, t in (('total', 'all light'), ('xray', 'X-ray 0.5 to 10 keV'), ('uv', 'ultraviolet 5 to 13 eV'), ('eye', 'eye'), ('nir', 'near infrared 1 to 2.5 um'), ('mm', 'millimetre 1 to 2 mm'))]
    elif what == 'mass': P = [label(D(L('mass-' + m), ev=.6), f'{m} solar masses, 10% of Eddington') for m in ('10', '1e6', '1e8', '1e10')]
    elif what == 'rate': P = [label(D(L(n), ev=.6), f'1e8 solar masses at {t} of Eddington') for n, t in (('rate-0.01', '1%'), ('mass-1e8', '10%'), ('rate-0.3', '30%'), ('rate-1', '100%'))]
    elif what == 'spin': P = [label(D(np.load(f'{out}/{n}.npz'), ev=.7), f'spin {t}') for n, t in ((pre + '-spin-0', '0'), ('S2-near', '0.7'), (pre + '-spin-0.998', '0.998'))]
    elif what == 'tilt': P = [label(D(L(f'inc-{i}'), ev=.8), f'{i} degrees from the axis') for i in (5, 30, 60, 85)]
    elif what == 'raise':                                        # left: light times 30, plain, to see the faint end; right: departures from a 12 px mean, in ln light, times 30 over the 2% that would just show
        from scipy.ndimage import gaussian_filter as gf; P = []
        for n in extra or ('V-arc', 'V-mid', 'V-near', 'V-far'):
            z = np.load(f'{out}/{n}.npz')['im'].astype(float); l = z @ V.LUMA; e = V.meter(z, 1.); q = np.log(l * e + 1e-3); P += [label(V.srgb8(np.clip(z * e * 30, 0, 1)), n + ', light x 30'), label(V.srgb8(np.clip(.2 + .02 * 30 * (q - gf(q, 12)), 0, 1))[..., None].repeat(3, -1), n + ', local contrast')]
    h, w = P[0].shape[:2]; P = [p if p.shape[1] == w else np.array(Image.fromarray(p).resize((w, h), Image.LANCZOS)) for p in P]; Image.fromarray(grid(P, 2)).save(f'{out}/sheet-{what}.png')


if __name__ == '__main__': main(*sys.argv[1:])
