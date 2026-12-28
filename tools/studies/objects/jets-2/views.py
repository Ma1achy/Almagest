"""The pictures of the images branch, from snapshots made by run.py: python3 views.py NAME OUT SNAPSHOT [SNAPSHOT]
Snapshots (run.py KIND SEED N OUT key=value ...):
  far0/far1     YoungStar 14 256 refine=.6 n0=2000. side=0 / side=1
  near0/near1   YoungStar 12 400 length=64. n0=2500. amb=.05 wide=.28 tmax=40 side=0 / side=1
  front         Front 1 152 refine=.36 stop=.5
  double        RadioJets 21 / 22 144 kind=double refine=.5
  plume         RadioJets 31 / 32 128 kind=plume refine=.6 stop=.88
  tail          BentTail 2 144 refine=.6
  m87           RadioJets 6 416 kind=kpc over=1.8
  lit           LitGas 1 240 stop=1.3
Films: clip.py young OUT 288 34 .05 264 12 and clip.py tail OUT 176 20 .035 240 2. Ten seeds: seeds.py. OUT.npz keeps the linear picture."""
import sys
import numpy as np
import develop as D, lit, radio, scenes, yso
from detail import sharpen
from march import camera, flat, render
W, H = 1600, 900


def keep(out, im): np.savez_compressed(out + '.npz', im=im.astype(np.float16) if np.abs(im).max() < 6e4 else im)


def young(out, a, b, half_w=128, frac=.92, off=0., star=2.5, expo=220.):
    J = yso.two_sides(*[yso.widen(yso.load(p), half_w) for p in (a, b)]); v = yso.volume(J); nz, ny, nx = v.shape[:3]; t, r = np.radians(15), np.radians(14); cam, half = flat([nx / 2, ny / 2, nz / 2], [np.sin(t), np.cos(t), 0], [np.sin(r), 0, np.cos(r)], nx * frac); cam[:3] += (cam[3:6] * off * nx).astype(np.float32); im = render(v, D.EXT, cam, W, H, 1, 1., True, half); keep(out, im); q = im.copy(); q[..., 3:6] *= star
    for n, eye in (('eye', True), ('filters', False)): D.save(D.glare(yso.colour(q, eye, 40.)) * expo + yso.field(W, H, 3) * np.exp(-im[..., -1:] * np.array([.78, 1, 1.33])), f'{out}-{n}.png')


def front(out, a):
    z = np.load(a); S = yso.load(a); L = sharpen(scenes.lines(S['light']), [z[k].astype(np.float32) for k in ('l0', 'l1', 'l2')], S['dx'], 1, size=1.1, amp=.9); nz, ny, nx = L.shape[1:]; w = np.clip(np.arange(nx) / nx / .13, 0, 1)**2; e = [np.clip(np.minimum(np.arange(m) + .5, m - np.arange(m) - .5) / m / .1, 0, 1)**1.5 for m in (nz, ny)]; L = L * (w * e[0][:, None, None] * e[1][None, :, None]).astype(np.float32)
    v = np.concatenate([L, 0 * L[:1]]).transpose(1, 2, 3, 0); cam, half = flat([nx * .30, ny * .5, nz * .52], [.35, 1, .1], [-.3, 0, 1], nx * .56); im = render(v, (0, 0, 0), cam, W, H, 2, .6, True, half); keep(out, im); q = np.concatenate([im[..., :3], np.zeros(im.shape[:2] + (4,))], -1)
    for n, eye in (('eye', True), ('filters', False)): c = yso.colour(q, eye); D.save(D.glare(c) * 1.3 / np.percentile(c.max(-1), 99.) + yso.field(W, H, 7), f'{out}-{n}.png')


def pair_view(S, th): t = np.radians(th); return np.array([np.cos(t), np.sin(t) * np.cos(.4), np.sin(t) * np.sin(.4)]), np.array([np.sin(.22), 0, np.cos(.22)]), np.sin(t)


def pair(out, a, b, th=72., beam=.97, pct=98., gal=.3):
    S = radio.join(radio.load(a), radio.load(b)); n, up, s = pair_view(S, th); v = radio.light(S, n, kpc=1.2, beam=beam); nz, ny, nx = v.shape[:3]; cam, half = flat([nx / 2, ny / 2, nz / 2], n, up, nx * s); im, _ = radio.picture(v, cam, W, H, half, spp=1, pct=pct, gal=radio.host(W, H, (W / 2, H / 2), 42, gal), raw=out + '.npy'); D.save(im, out + '.png')


def xray(out, a, b, th=72.):
    S = radio.join(radio.load(a), radio.load(b)); n, up, s = pair_view(S, th); L = S['p'].shape[2] / 2; m = []
    for bare in (False, True): v = radio.xray(S, bare=bare); nz, ny, nx = v.shape[:3]; cam, half = flat([nx / 2, ny / 2, nz / 2], n, up, L * s * 1.02); m.append(render(v, (0, 0, 0), cam, W, H, 1, .8, True, half))
    c = m[0][..., :3] / np.percentile(m[0][..., :3], 99.7, axis=(0, 1)) * np.array([.75, .60, 1.]); D.save(D.glare(c * 1.2, core=2., wing=.08), out + '.png'); g = np.clip((m[0][..., 1] / np.maximum(m[1][..., 1], 1e-9) - .55) / .9, 0, 1); D.Image.fromarray((np.stack([g**1.1, g * .9, g**.8 * .95], -1) * 255).astype(np.uint8)).save(out + '-divided.png')


def tail(out, a):
    S = radio.load(a); n = np.array([.17, .3, .94]); n /= np.linalg.norm(n); v = radio.light(S, n, kpc=1.2, beam=.9); nz, ny, nx = v.shape[:3]; at = np.array([nx / 2, ny / 2, nz / 2]); cam, half = flat(at, n, [np.sin(.12), np.cos(.12), 0.], nx); q = np.array([5 / S['dx'], ny / 2, nz / 2]) - at; px = (W / 2 + (q @ cam[3:6]) / half * W / 2, H / 2 - (q @ cam[6:9]) / half * W / 2); im, _ = radio.picture(v, cam, W, H, half, spp=1, pct=97.5, gal=radio.host(W, H, px, 16, .5), raw=out + '.npy', seed=11); D.save(im, out + '.png')


def m87(out, a, th=20., kpc=.03):
    S = radio.load(a); t = np.radians(th); n = -np.array([np.cos(t), np.sin(t) * .9, np.sin(t) * .436]); n /= np.linalg.norm(n); nz, ny, nx = S['p'].shape; at = np.array([nx * .42, ny / 2, nz / 2]); cam, half = flat(at, n, [0, -.436, .9], nx * np.sin(t) * 1.75); q = np.array([0, ny / 2, nz / 2]) - at; px = (W / 2 + (q @ cam[3:6]) / half * W / 2, H / 2 - (q @ cam[6:9]) / half * W / 2)
    for name, b in (('eye', (4.76e5, 5.55e5, 6.67e5)), ('radio', radio.BANDS)):  # GHz
        v = radio.light(S, n, kpc=kpc, beam=.96, bands=b); im = render(np.concatenate([v, 0 * v[..., :1]], -1), (0, 0, 0), cam, W, H, 2, .6, True, half); keep(out + '-' + name, im)
        if name == 'eye': c = im[..., :3] * np.array([.87, 1., 1.33]); s = D.sky(W, H, .05, 9, stars=260000, faint=25.5, bright=20, gal=60000); D.save(D.glare(c * 1.5 / np.percentile(c.max(-1), 99.3) + radio.host(W, H, px, 1500, .022, q=.95) + s / np.sort(s.max(-1).ravel())[-60] * 1.2, core=1.8, wing=.08), out + '-eye.png')
        else: c = radio.colour(im); s = D.sky(W, H, .05, 9, stars=2000, faint=24.5, bright=19, gal=60000); D.save(D.glare(c * 1.2 / np.percentile(c.max(-1), 98.7), core=1.8, wing=.08) + s * .12 / np.percentile(s.max(-1), 99.7), out + '-radio.png')


def litgas(out, a):
    v = lit.volume(lit.load(a), Q=8., kv=.8); nz, ny, nx = v.shape[:3]; X, Y = [(np.arange(m) + .5) / m * 2 - 1 for m in (nx, ny)]; v *= (np.clip((1 - np.sqrt(X[None, :]**2 + Y[:, None]**2)) / .3, 0, 1)**1.5)[None, ..., None].astype(np.float32); c = np.array([nx / 2, ny / 2, nz / 2]); i, p = np.radians(56), np.radians(-75); eye = c + nx * 1.75 * np.array([np.sin(i) * np.cos(p), np.sin(i) * np.sin(p), np.cos(i)]); im = render(v, lit.EXT, camera(eye, c, [.12, 0, 1], 27), W, H, 1, 1.3, True); keep(out, im)
    L = 14 * (im[..., :1] * D.HA + im[..., 1:2] * D.O3); s = D.sky(W, H, .1, 4, stars=5000, faint=25, bright=16., gal=30000); s = s / np.sort(s.max(-1).ravel())[-60] * 4 * np.exp(-im[..., -1:] * np.array([.8, 1.03, 1.3])); D.save(D.glare((L + im[..., 2:5]) * .10 + s, core=1.8, wing=.08), out + '-all.png'); D.save(D.glare(L * .13 + s, core=1.8, wing=.08), out + '-lines.png')


if __name__ == '__main__':
    n, out, *f = sys.argv[1:]; {'far': lambda: young(out, *f, half_w=112, frac=1., star=6., expo=65.), 'middle': lambda: young(out, *f), 'near': lambda: young(out, *f, half_w=100, frac=.36, off=.06, star=1.5, expo=110.), 'front': lambda: front(out, *f), 'double': lambda: pair(out, *f), 'plume': lambda: pair(out, *f, th=60., beam=.8, pct=94.5, gal=.45), 'xray': lambda: xray(out, *f), 'tail': lambda: tail(out, *f), 'm87': lambda: m87(out, *f), 'lit': lambda: litgas(out, *f)}[n]()
