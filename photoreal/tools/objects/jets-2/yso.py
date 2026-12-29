"""Views of a young star's flow: two solved sides joined at the star, starlight on dust, lines, camera."""
import numpy as np
import scenes
from flow import *
from scenes import *
from march import render, column, camera, flat
import develop as D


def widen(a, half):
    """Continue the outer gas sideways to `half` cells from the axis, by the rule that made it; the flow's own light fades over the outer fifth of the solved box."""
    nz, ny, nx = a['rho'].shape; p = half - ny // 2; w = ((p, p), (p, p), (0, 0)); Y, Z = np.abs(np.arange(ny) + .5 - ny / 2) / (ny / 2), np.abs(np.arange(nz) + .5 - nz / 2) / (nz / 2); r = np.sqrt(Y[None, :]**2 + Z[:, None]**2); f = np.clip((1 - r) / .5, 0, 1)[..., None].astype(np.float32); f = f * f * (3 - 2 * f); e = a['env']; amb = scenes.envelope((nz, ny, nx), a['dx'], e['seed'], e['amb'], e['clump'], e['cav'], p); amb[p:p + nz, p:p + ny] += (a['rho'] - amb[p:p + nz, p:p + ny]) * f; q = (np.arange(2 * half) + .5) / half - 1; amb *= np.exp(-(np.sqrt(q[None, :]**2 + q[:, None]**2) / .72)**5)[..., None].astype(np.float32)  # the parent cloud ends: softly, before the box does
    return dict(light=np.pad(a['light'] * f, ((0, 0),) + w), rho=amb, tr=np.pad(a['tr'] * f, w), dx=a['dx'])


def two_sides(a, b):
    """Snapshots of two sides, joined at the star."""
    m = lambda k: np.concatenate([b[k][..., ::-1], a[k]], -1); return dict(light=m('light'), rho=m('rho'), tr=m('tr'), dx=a['dx'])


def load(path): z = np.load(path); return dict(env={k[4:]: z[k].item() for k in z.files if k.startswith('env_')} or None, light=z['light'].astype(np.float32) * float(z['scale']), rho=z['rho'].astype(np.float32), tr=z['tr'].astype(np.float32), dx=float(z['dx']))


def volume(S, tilt=0., kappa=.06, star=1., disc=1., Tstar=4300., half=2):
    """Emission of three lines and scattered R G B per cell, last channel V-band extinction per cell.
    kappa: optical depth per 100 au at density 1. The disc is flared, its density falls as a Gaussian in height, so its shadow has soft edges."""
    L = lines(S['light']); rho, dx = S['rho'], S['dx']; nz, ny, nx = rho.shape; ex = kappa * rho * (1 - np.clip(S['tr'], 0, 1)) * dx  # dust lives in the outer gas, not in the jet
    x, y, z = np.meshgrid((np.arange(nx) + .5 - nx / 2) * dx, (np.arange(ny) + .5 - ny / 2) * dx, (np.arange(nz) + .5 - nz / 2) * dx, indexing='ij', sparse=True); x, y, z = [a.transpose(2, 1, 0) for a in (x, y, z)]
    r = np.sqrt(y * y + z * z) + 1e-3; H = .22 * np.maximum(r, 1.)**1.12 + .6 * dx; d = disc * 90 * (r + 1.5)**-1.6 * np.exp(-.5 * (x / H)**2) * np.exp(-(r / 14)**2) * dx * .1
    tot = (ex + d).astype(np.float32); k = half; lo = tot[:nz // k * k, :ny // k * k, :nx // k * k].reshape(nz // k, k, ny // k, k, nx // k, k).mean((1, 3, 5)); c = column(lo, (lo.shape[2] / 2, lo.shape[1] / 2, lo.shape[0] / 2), 1.) * k; c = np.repeat(np.repeat(np.repeat(c, k, 0), k, 1), k, 2)
    c = np.pad(c, [(0, a - b) for a, b in zip(rho.shape, c.shape)], 'edge'); R2 = x * x + r * r + (1.5 * dx)**2; col = D._bb(np.array(Tstar)); sc = []
    for i, e in enumerate((.78, 1., 1.33)): sc.append(star * col[i] * .55 * e * tot / dx * (np.exp(-e * c) + .03 * np.exp(-.35 * e * c)) / R2)  # single scattering, and a small share that arrives by several
    v = np.stack([L[0] * dx, L[1] * dx, L[2] * dx, *[a * dx for a in sc], tot], -1).astype(np.float32); return v


def colour(im, eye=True, gain=1.):
    a = im[..., :3] * gain
    if eye: rgb = a[..., :1] * D.HA + a[..., 1:2] * D.S2 + a[..., 2:3] * D.O3
    else: rgb = np.stack([a[..., 1] * 1.25 + .15 * a[..., 0], a[..., 0] * .8 + a[..., 2] * .25, a[..., 2] * 1.3 + .22 * a[..., 0]], -1)  # filters: [S II] red, H-alpha green, [O III] blue
    return rgb + im[..., 3:6]


def field(w, h, seed, stars=1.):
    """A dusty field near the galactic plane: counts rise by 0.3 dex a magnitude; the exposure is set so that the 60th brightest just whitens its core."""
    b = D.sky(w, h, .10, seed, stars=26000, faint=25, bright=15.5, gal=9000); return D.glare(b * 9. * stars / np.sort(b.max(-1).ravel())[-60], core=2.3, wing=.06, r0=4., slope=2.8)


def picture(v, cam, w=1600, h=900, spp=2, step=.6, half=0., eye=True, expo=None, gain=1., stars=1., seed=3, px=.05, raw=None, wing=.10, pct=99.3, cubic=True):
    im = render(v, D.EXT, cam, w, h, spp, step, cubic, half)
    if raw: np.save(raw, im.astype(np.float16))
    rgb = colour(im, eye, gain); tau = im[..., -1:]; lum = rgb.max(-1); e = expo or 1.2 / np.percentile(lum[lum > lum.max() * 1e-4], pct); bg = field(w, h, seed, stars) / e; sc = np.exp(-tau * np.array([.78, 1., 1.33])); return (D.glare(rgb, wing=wing) + bg * sc) * e, e
