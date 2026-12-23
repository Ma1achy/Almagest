"""X-ray and radio views of a remnant from the same front as its optical picture (docs/objects/variety-2.md section 7).

    node tools/variety/gallery.mjs OUT/ 400 '{"class":"remnants","only":[5],"fronts":true}'
    python3 tools/variety/bands.py PICTURES OUT/5 OUT/12 ... [--px 500]

Optical, X-ray (0.5-1.2 keV red, 1.2-2 green, 2-7 blue) and radio at 1.4 GHz side by side. The front gives radius, speed, gas
density and swept column in each direction; the inside follows from them:
- shocked gas: density 4 n (r/R)^9, which holds the swept mass; even pressure, so hotter inwards; none where the shell has cooled;
- ejecta between the reverse shock and the contact at 0.93 R (Tycho, Warren 2005 [S]), clumped, silicon outside, iron inside;
- electrons at the shock: X-ray rim 1-3 % of R thick above some 2000 km/s [S], radio layer thicker, field drawn round the front.
Band strengths are fits to the shape of thermal spectra, not a plasma code [A]; brightness is right in order, not in number.
"""
import base64, json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import develop

def noise(n, slope, seed, lo=2):
    """Periodic Gaussian field of power k^-slope, unit variance."""
    k = np.fft.fftfreq(n) * n; q = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + k[None, None, :] ** 2); q[0, 0, 0] = 1
    f = np.fft.fftn(np.random.default_rng(seed).normal(size=(n,) * 3)) * np.where(q >= lo, q ** (-slope / 2), 0); a = np.fft.ifftn(f).real
    return ((a - a.mean()) / a.std()).astype('f4')
def oct_uv(d):
    q = d / np.abs(d).sum(-1, keepdims=True); x, y = q[..., 0], q[..., 1]; low = q[..., 2] < 0; s = lambda a: np.where(a >= 0, 1, -1)
    return .5 * np.where(low, (1 - abs(y)) * s(x), x) + .5, .5 * np.where(low, (1 - abs(x)) * s(y), y) + .5
def look(plane, u, v):
    n = plane.shape[0]; return map_coordinates(framed(plane), [v * n + .5, u * n + .5], order=1, mode='nearest')
_framed = {}
def framed(a):
    """With one texel round it, taken from across the map's folded edges."""
    if id(a) not in _framed:
        b = np.pad(a, 1, mode='edge').copy(); b[0, 1:-1] = a[0, ::-1]; b[-1, 1:-1] = a[-1, ::-1]; b[1:-1, 0] = a[::-1, 0]; b[1:-1, -1] = a[::-1, -1]; _framed[id(a)] = (b, a)
    return _framed[id(a)][0]
def xray(kT, soft, mid, hard):
    """Share of n^2 emission in the three bands at kT (keV): free-free, with the lines of O and Fe-L, then Mg and Si, on top."""
    kT = np.maximum(kT, .03); ff = lambda a, b: np.sqrt(kT) * (np.exp(-a / kT) - np.exp(-b / kT)); bump = lambda c, w: np.exp(-.5 * (np.log(kT / c) / w) ** 2)
    return np.stack([ff(.5, 1.2) + soft * 3.0 * bump(.45, .7), ff(1.2, 2) + mid * 1.0 * bump(1.0, .6), ff(2, 7) + hard * .12 * bump(2.5, .6)], -1)

def view(stem, px=420, steps=260):
    meta = json.load(open(stem + '.json')); fr = json.load(open(stem + '.front.json')); get = lambda s: np.frombuffer(base64.b64decode(s), 'f4')
    k = max(range(len(fr)), key=lambda i: meta['shells'][i]['radiusPc']); S, F = meta['shells'][k], fr[k]; n, m, R0 = F['n'], F['m'], S['radiusPc']
    big = get(F['map']).reshape(n, n, 4); lnR = big[..., 0]; planes = [get(p).reshape(m, m) for p in F['planes']]
    f = np.array(meta['view']); r0 = np.array([-f[1], f[0], 0]) / np.hypot(f[0], f[1]); d0 = np.cross(f, r0); right = np.cos(meta['roll']) * r0 + np.sin(meta['roll']) * d0; down = np.cross(f, right)
    half = 1.12 * R0 * np.exp(lnR.max()); step = 2 * half / steps; xs = (np.arange(px) + .5) / px * 2 * half - half
    seed = S['key'] % 2 ** 31; clump = noise(64, 3.0, seed); fine = noise(96, 2.6, seed + 1, 3); ia = S['key'] >= 0x4000000 and S['key'] < 0x8000000
    age, n0, speed = S['ageKyr'], S['n'], S['speed']
    old = next((s for s in meta['shells'] if s['kind'] in (0, 1)), S); speed = old['speed'] if old['speed'] < 6000 else speed
    Mej = 1.4 if ia else 6; swept = .145 * n0 * R0 ** 3; mu = swept / Mej
    rs = max(0, .84 * (1 - (mu / 14) ** .55)); eject = np.exp(-mu / 9)            # reverse shock over the front's radius [A]
    field = np.array(S['field']); X = np.zeros((px, px, 3)); radio = np.zeros((px, px))
    x, y = np.meshgrid(xs, xs); flat = x[..., None] * right + y[..., None] * down
    vmean = planes[2].mean(); gas_mean = n0 * float(np.exp(np.minimum(planes[1], 1)).mean())
    cool_mean = float((1 / (1 + np.exp(-6 * (np.log10(np.maximum(planes[3] * n0, 1e-6)) + .39 - 4.2 * np.log10(np.maximum(speed * planes[2] / vmean / 100, .05)))))).mean())
    for i in range(steps):
        z = -half + (i + .5) * step; keep = x * x + y * y + z * z < (1.02 * half) ** 2
        p = flat[keep] + z * f; r = np.linalg.norm(p, axis=-1); d = p / np.maximum(r, 1e-6)[:, None]; u, v = oct_uv(d)
        q = r / (R0 * np.exp(look(lnR, u, v))); inside = q < 1
        if not inside.any(): continue
        q, d, u, v, p, r = q[inside], d[inside], u[inside], v[inside], p[inside], r[inside]
        gas = n0 * np.exp(np.minimum(look(planes[1], u, v), 5)); V = speed * look(planes[2], u, v) / vmean; col = look(planes[3], u, v) * n0
        cooled = 1 / (1 + np.exp(-6 * (np.log10(np.maximum(col, 1e-6)) + .39 - 4.2 * np.log10(np.maximum(V / 100, .05)))))
        # Pressure is even inside, and a cloud met lately has cooled only the outermost layer: deeper gas knows no direction.
        near = np.clip((q - .82) / .16, 0, 1); near = near * near * (3 - 2 * near); gas, V, cooled = (near * a + (1 - near) * b for a, b in ((gas, gas_mean), (V, speed), (cooled, cool_mean)))
        tile = lambda a, s: map_coordinates(a, (p / R0 * s * a.shape[0] % a.shape[0]).T, order=1, mode='grid-wrap')
        c, g = tile(clump, .35), tile(fine, .6)
        # Shocked gas; hot insides of cooled shells keep their old heat (a front of some 300 km/s).
        kTs = 1.2 * (np.maximum(V, 300 * cooled) / 1000) ** 2; rho = (full := 4 - 3.65 * cooled) * (q ** 9 + .012)
        T = np.minimum(kTs * full / rho, 8); em = (gas * rho) ** 2 * np.exp(.5 * c + .25 * g) * (1 - cooled * np.clip((q - 1 + .16) / .08, 0, 1))
        X3 = 5e-3 * em[:, None] * xray(T, 1, 1, 1)
        if eject > .02:
            y0 = (q - rs) / max(.93 - rs, .05); wob = .5 + y0 + .10 * c; shell = np.clip((q - rs * (1 + .05 * c)) / .02, 0, 1) * np.clip((.93 + .035 * c + .012 * g - q) / .012, 0, 1)
            dens = 3 * Mej / (4 * np.pi * .0247 * R0 ** 3 * max(.8 - rs ** 3, .1)) * np.exp((.55 if ia else 1.0) * (.7 * c + .9 * g) - .4) * np.exp(-1.2 * np.clip(y0, 0, 1))
            si = np.clip(wob, 0, 1); kTe = np.where(ia, .9, 1.6) * np.exp(.2 * c)
            X3 += (5e-3 * eject * 12 * shell * dens ** 2)[:, None] * xray(kTe, 1.6 - si, 4 * si, 3 * si)
        cosb = np.abs(d @ field); across = np.sqrt(np.maximum(0, 1 - cosb ** 2)); wide = .012 + .012 * (.5 + .5 * c.clip(-1, 1))
        hard = np.exp(-(2600 / np.maximum(V, 1)) ** 2) * (np.exp(-3 * across ** 2) if ia else np.exp(.6 * c))      # electrons enter along the field (SN 1006 [S])
        X3 += (5e-3 * 200 * gas * hard * np.exp(-(1 - q) / wide))[:, None] * np.array([.8, .7, 1.0])
        X[keep.nonzero()[0][inside], keep.nonzero()[1][inside]] += X3 * step
        # Radio: electrons fill the shocked layer, brighter where the field is squeezed: behind cooled fronts, and across it.
        lay = np.exp(-(1 - q) / .05) + .25 * q ** 6; squeeze = 1 + 9 * cooled * np.exp(-(1 - q) / .012)
        radio[keep.nonzero()[0][inside], keep.nonzero()[1][inside]] += step * lay * squeeze * gas ** .75 * (V / 300) ** 1.2 * (.25 + across ** 1.5) * np.exp(.5 * c + .4 * g)
    for s in meta['shells']:
        if s['synchrotron'] > 0:                                                    # its pulsar's nebula
            off = (np.array(s['centre']) - np.array(S['centre'])) * 0; b = np.exp(-.5 * ((x - off @ right) ** 2 + (y - off @ down) ** 2) / (.4 * s['radiusPc']) ** 2); X += (.6 * X.max() + 1e-12) * (b ** 5)[..., None] * [.6, .8, 1.2]; radio += .8 * radio.max() * b
    NH = float(np.median(meta['dust']['av'])) * 1.87e21; X *= np.exp(-NH * np.array([2.6e-22, 8e-23, 1.2e-23]))   # Morrison & McCammon 1983 [P]
    return X, radio, half
def heat(x):
    """One colour scale for a single number, dark to light."""
    a = np.array([[0, 0, .02], [.18, .04, .35], [.62, .14, .42], [.95, .45, .22], [1, .93, .62]]); t = np.clip(x, 0, 1) * 4; i = np.minimum(t.astype(int), 3); w = (t - i)[..., None]
    return a[i] * (1 - w) + a[i + 1] * w
def panel(job):
    stem, px = job; X, radio, half = view(stem, px)
    meta = json.load(open(stem + '.json')); a = develop.load(stem + '.f32'); o = Image.fromarray(develop.develop(a, 1, meta=meta)); full = a.shape[0] * meta['pcPerPixel']
    # The optical frame, put on the same patch of sky.
    opt = Image.new('RGB', (px, px), (5, 6, 7)); w = max(1, round(px * full / (2 * half))); at = [round(px * (.5 + c / (2 * half)) - w / 2) for c in meta['at']]; opt.paste(o.resize((w, w), Image.LANCZOS), at)
    Xs = np.stack([gaussian_filter(X[..., c], .7) for c in range(3)], -1); lev = np.array([np.quantile(Xs[..., c][Xs[..., c] > 0], .985) if (Xs[..., c] > 0).any() else 1 for c in range(3)]); lev = np.maximum(lev, lev.max() / 30)
    x8 = np.uint8(255 * np.clip((1 - np.exp(-1.3 * Xs / lev)) ** (1 / 2.0), 0, 1)); ra = gaussian_filter(radio, .8); r8 = np.uint8(255 * heat((ra / max(np.quantile(ra, .993), 1e-30)) ** .7))
    return np.concatenate([np.asarray(opt), x8, r8], 1)[px // 16:-px // 16]
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    av = sys.argv[1:]; px = 420
    if '--px' in av: i = av.index('--px'); px = int(av[i + 1]); del av[i:i + 2]
    out = av.pop(0); os.makedirs(out, exist_ok=True)
    with ProcessPoolExecutor(4) as ex: rows = list(ex.map(panel, [(s, px) for s in av]))
    if len(rows) > 5: rows = [np.concatenate(rows[i:i + 2], 1) for i in range(0, len(rows) // 2 * 2, 2)]
    Image.fromarray(np.concatenate(rows, 0)).save(os.path.join(out, 'bands.png'))
