"""A galaxy's gas lit by its hidden nucleus: solved gas, starlight dimmed by the same gas's dust, and light of ionised hydrogen and oxygen where ultraviolet
gets through. The cone has no drawn edge: the torus hides the nucleus little by little, and clouds use up the photons."""
import numpy as np
from march import render, column, camera
import develop as D
from scenes import noise3
from detail import sharpen, up


def load(path, k=2, amp=1.):
    z = np.load(path); n = z['rho'].astype(np.float32); m = n.shape[0]; c = slice(m // 6, m - m // 6) if k > 1 else slice(None); n = n[c]  # the disc fills the middle; the rest is empty
    if 'l0' in z.files and k > 1: n = sharpen(n[None], [z[a][c].astype(np.float32) for a in ('l0', 'l1', 'l2')], float(z['dx']), k, size=.22, amp=amp)[0]; return dict(rho=n, dx=float(z['dx']) / k)
    return dict(rho=n, T4=z['T4'].astype(np.float32), dx=float(z['dx']), light=z['light'].astype(np.float32) * float(z['scale']))


def shadow(a, c, k=3):
    """Column from the centre on a grid k times coarser, then linear: shadows are soft anyway because the source is wide."""
    s = [m // k * k for m in a.shape]; b = a[:s[0], :s[1], :s[2]].reshape(s[0] // k, k, s[1] // k, k, s[2] // k, k).mean((1, 3, 5)); o = up(column(b, tuple(x / k for x in c), .7) * k, k); return np.pad(o, [(0, m - n) for m, n in zip(a.shape, o.shape)], 'edge')


def volume(S, Q=1., axis=.6, open_=.62, soft=.10, kv=1.1, seed=1, lines=1., U0=.35, stars=1., shock=0.):
    """Q: ionising light in units that ionise density 1 out to 1 kpc. kv: V-band optical depth per kpc at density 1. Channels: lit H-alpha, [O III], starlight R G B, extinction."""
    n, dx = S['rho'], S['dx']; nz, ny, nx = n.shape; x, y, z = [((np.arange(m) + .5 - m / 2) * dx).astype(np.float32) for m in (nx, ny, nz)]; x, y, z = x[None, None, :], y[None, :, None], z[:, None, None]; r2 = x * x + y * y + z * z + (1.5 * dx)**2; r = np.sqrt(r2); a = np.array([np.sin(axis), 0, np.cos(axis)], np.float32); c = (nx / 2, ny / 2, nz / 2)
    mu = np.abs(x * a[0] + z * a[2]) / r; th = np.arccos(np.clip(mu, 0, 1)); g = np.random.default_rng(seed); w = 0
    for k in range(14): d = g.standard_normal(3).astype(np.float32); w = w + np.cos((x * d[0] + y * d[1] + z * d[2]) / r * 3.2 + np.float32(g.random() * 6.28))  # uneven torus: a random function of direction only
    mask = 1 / (1 + np.exp((th - open_ * (1 + .06 * w)) / soft)) * np.exp(.28 * w - .28)
    use = shadow(np.minimum(n * n * r2, 1e3) * 3., c) * dx; dust = shadow(n, c) * dx * kv * 2.5; F = Q * mask * np.exp(-dust) * np.exp(-use / (Q * np.maximum(mask, 1e-3)) * 1.) ; U = F / (r2 * n + 1e-9); ion = U / (U + .02); ne2 = np.minimum(n * n * ion, F / r2 * 40.)  # no more light than photons arriving
    ha = ne2 * lines; o3 = ne2 * lines * 3.2 * U / (U + U0); R = np.sqrt(x * x + y * y); st = stars * (9. * np.exp(-7.67 * ((r / .9)**.25 - 1)) * .16 / (r + .08) + 1.5 * np.exp(-R / 2.4) * np.exp(-np.abs(z) / .28)); old, yng = np.array([1., .82, .60], np.float32), np.array([.93, .97, 1.], np.float32)
    mix = np.exp(-R / 1.2); o = np.zeros(n.shape + (8,), np.float32); del use, dust, mask, F, U, ion, ne2
    o[..., 0] = ha * dx; o[..., 1] = o3 * dx; o[..., 7] = kv * n * dx
    for i in range(3): o[..., 2 + i] = st * (old[i] * mix + yng[i] * (1 - mix)) * dx
    return o


EXT = (.80, 1.10, .80, 1.03, 1.30, 0, 0)


def picture(v, cam, w=1600, h=900, spp=1, expo=None, gain=1., seed=4, only=False, pct=99., raw=None):
    im = render(v, EXT, cam, w, h, spp, .7, True); 
    if raw: np.save(raw, im)
    rgb = gain * (im[..., :1] * D.HA + im[..., 1:2] * D.O3) + (0 if only else 1) * im[..., 2:5]; e = expo or 1. / np.percentile(rgb.max(-1), pct); b = D.sky(w, h, .1, seed, stars=6000, faint=25, bright=16., gal=30000); b = b / np.sort(b.max(-1).ravel())[-60] * 1.; return D.glare(rgb * e + b * np.exp(-im[..., -1:] * np.array([.8, 1.03, 1.3])), wing=.08), e
