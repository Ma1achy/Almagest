"""The three zooms. Pages first (README.md), then:

    ONE_WORLD=... python3 zoom.py nebula|planet|galaxy PAGES OWN OUT still FOV[,FOV...] [W H]
    ONE_WORLD=... python3 zoom.py nebula|planet|galaxy PAGES OWN OUT film FRAMES part/parts [W H]
"""
import glob, json, os, sys
from frames import *
SCENE = 4727.272727272727; K = (.839831984790476, 1.0411410717413652, 1.3314971445953239); R_SUN = 6.957e8; AU = 1.495978707e11
GOLD = np.array([1., .62, .16])


class Zoom:
    """One line of sight. `start`, `end`: field heights in radians."""
    def exposure(self, fov, W=320, H=180): img, gas = self.shown(fov, W, H); return meter(img, gas, self.level)
    level = .24; quick = (1e9, 1e9); beats = 3
    def marks(self, fov, W, H): return ()
    def words(self, fov): return self.name, ''
    def shown(self, fov, W, H):
        """As a photographer prints it: half of the darkest sky in the picture is taken off as black, everywhere the same. The linear files keep it."""
        img, gas = self.light(fov, W, H); b = .55 * np.percentile(gas.reshape(-1, 3)[::7], 2, axis=0); return np.maximum(img - b, 0), np.maximum(gas - b, 0)


class Nebula(Zoom):
    """The night sky, a nebula 381 pc off, a wisp of it, a star on its near side, the star's face, a flare."""
    name, start, end = 'the Milky Way from home', 1.2, 1.7e-12; quick = (6e-5, 1.5e-9)
    def __init__(self, pages, own):
        self.sky = Sky(pages + '/a', len(glob.glob(pages + '/a_*.gas.f32')), SCENE, K, floor=.0105 / 456); self.D = 380.698 * PC; self.R = .945 * R_SUN; self.al = self.R / self.D
        d = [np.load(f) for f in sorted(glob.glob(own + '/s_*.npz'))]; self.vis = [(float(q['high']), np.nan_to_num(q['vis'].astype('f4'))) for q in d]; g = [np.nan_to_num(q['gold']) for q in d]; w = np.percentile(g[2], 99.); self.gold = [(float(q['high']), (x[..., None] / w * GOLD).astype('f4')) for q, x in zip(d, g)]
        # light of a star of absolute G 5.27, 5633 K, seen through the dust in front: its face then has its true surface brightness
        self.flux = 1e-6 * 10**(.4 * (4.67 - 5.27)) / (380.698 / SCENE)**2 * np.array([1.05, 1., .93]) * .80; self.face = self.flux / (np.pi * self.al**2 * .80)
    def light(self, fov, W, H):
        gas = self.sky.gas(fov, W, H)[..., :3].astype('f8'); st, _ = self.sky.stars(fov, W, H); img = gas + st; high = 2 * np.tan(fov / 2) / self.al; px = high / H
        # a point until it is two pixels wide; the disc's light is the point's to 1e-3 (test_zoom.py)
        if px > 1.: deposit(img, np.array([W / 2]), np.array([H / 2]), (self.flux / (px * self.al)**2)[None], .62)
        else:
            v = layers(self.vis, high, W, H) * self.face; b = smooth(np.log(9.), np.log(4.5), np.log(high)); img = img + v * (1 - b)
            if b > 0: img = img + layers(self.gold, high, W, H) * self.face.mean() * .5 * b
        return img, gas
    def words(self, fov):
        high = 2 * np.tan(fov / 2) / self.al
        if fov > .5: return 'The night sky from home', 'nebula 284 and the Milky Way'
        if fov > 2e-2: return 'Nebula 284', '381 pc away'
        if fov > 6e-5: return 'Its ionised ridges and wisps', '381 pc away'
        if high > 25: return 'Star 15.446.-238.-1.11', 'Sun-like, 5,633 K, still a point'
        if high > 6.8: return 'Star 15.446.-238.-1.11', 'its face, in visible light'
        if high > .5: return 'Its corona', 'filter 17.1 nm, false colour; the gas on the way would block this light'
        return 'A flare on it', 'filter 17.1 nm, false colour; loops 67 km thick'


class Planet(Zoom):
    """A star 3.62 pc off, its planets, one of them: disc, clouds, coast."""
    name, start, end, level = 'a nearby star', 1.2, 1.1e-13, .32; quick = (1e-2, 6e-10); beats = 6
    def __init__(self, pages, own):
        self.sky = Sky(pages + '/b', len(glob.glob(pages + '/b_*.gas.f32')), SCENE, K); self.D = 3.62 * PC; self.Rp = 6.371e6; self.al = self.Rp / self.D
        self.flux = 1e-6 * 10**(.4 * (4.67 - 4.86)) / (3.62 / SCENE)**2 * np.array([1.0, 1., .97]); self.a = 1.03 * AU / self.D; self.rs = 1.0 * R_SUN / self.D
        self.face = self.flux / (np.pi * self.rs**2 * .80); q = []
        for f in sorted(glob.glob(own + '/p_*.lin')):
            h = np.fromfile(f, '<u4', 2); q.append((float(open(f + '.high').read()), np.fromfile(f, '<f4', offset=8).reshape(h[1], h[0], 6)))
        # planet-air's light is cd/m2 under its own star's 1.27e5 lux: brought to this sky's unit by the star's light at the planet
        E = self.flux * (3.62 * PC / (1.03 * AU))**2; k = E.mean() / 1.27e5; self.pages = [(a, np.concatenate([p[..., :3] * k, p[..., 3:].mean(-1, keepdims=True)], -1).astype('f4')) for a, p in sorted(q, key=lambda t: -t[0])]
        ph = np.radians(48.); self.off = self.a * np.sin(ph) * np.array([np.sin(np.radians(120.)), np.cos(np.radians(120.))])                # where the star stands from its planet
        self.others = [('first', .65, 200.), ('third', 1.75, 60.), ('fourth', 2.61, 310.), ('fifth, a giant', 4.56, 100.), ('sixth, a giant', 8.89, 255.)]       # au (address.ts); angles chosen
        self.point = E / np.pi * .3 * .55 * np.pi * self.al**2
    def marks(self, fov, W, H):
        """Where the planets are while their star drowns them."""
        px = 2 * np.tan(fov / 2) / H; s = np.array([W / 2 + self.off[0] / px, H / 2 - self.off[1] / px])
        if fov > 6e-5 or fov < 1.5e-8: return ()
        r = [(W / 2, H / 2, 'second planet')]
        for t, a, w in self.others: w = np.radians(w); q = a * AU / self.D / px * np.array([np.cos(w), .62 * np.sin(w)]); r.append((s[0] + q[0], s[1] + q[1], t))
        return r
    def light(self, fov, W, H):
        gas = self.sky.gas(fov, W, H)[..., :3].astype('f8'); st, _ = self.sky.stars(fov, W, H); img = gas + st; h = 2 * np.tan(fov / 2); px = h / H; sx, sy = W / 2 + self.off[0] / px, H / 2 - self.off[1] / px; r = self.rs / px
        if r < 1:
            if -4 < sx < W + 4 and -4 < sy < H + 4: deposit(img, np.array([sx]), np.array([sy]), (self.flux / px**2)[None], .62)
        elif sx - r < W and sy - r < H and sx + r > 0:
            y, x = np.mgrid[0:H, 0:W]; q = np.hypot(x + .5 - sx, y + .5 - sy) / r; img = img + (np.clip((1 - q) * r + .5, 0, 1) * (.4 + .6 * np.sqrt(np.maximum(1 - q * q, 0))) )[..., None] * self.face
        high = h / self.al
        if high / H > 1.: deposit(img, np.array([W / 2]), np.array([H / 2]), (self.point / px**2)[None], .62)
        elif self.pages: q = layers(self.pages, high, W, H); img = img * np.clip(q[..., 3:], 0, 1) + q[..., :3]
        return img, gas
    def words(self, fov):
        high = 2 * np.tan(fov / 2) / self.al
        if fov > .3: return 'The night sky from home', 'toward the plane of the galaxy'
        if fov > 2e-5: return 'Star 14.468.-227.-9.8', 'Sun-like, 5,881 K, 3.62 pc away'
        if high > 300: return 'Its planets', 'the star drowns them in a real camera'
        if high > 1.5: return 'Its second planet', 'one Earth radius, in morning light'
        if high > .12: return 'Clouds, sea and land', ''
        return 'A coast', ''


class Galaxy(Zoom):
    """The sky away from the disc, a spiral 3.1 Mpc off, its arm, one nebula, single stars."""
    name, start, end = 'a spiral galaxy', 1.2, 1.6e-6
    def __init__(self, pages, own): self.home = Sky(pages + '/h', len(glob.glob(pages + '/h_*.gas.f32')), SCENE, K, own=0); self.sky = Sky(pages + '/g', len(glob.glob(pages + '/g_*.gas.f32')), SCENE, K, own=0); self.D = 3.1e6 * PC
    def light(self, fov, W, H):
        a = self.home.gas(fov, W, H)[..., :3].astype('f8'); st, _ = self.home.stars(fov, W, H); top = self.sky.page(0).k; h = 2 * np.tan(fov / 2); near = a + st
        if fov > self.sky.page(0).fov:
            # the galaxy is smaller than the picture: its whole page, stars and all, laid into the middle
            n = max(int(round(H * top / h)), 4); m = max(int(round(n * 16 / 9)), 4); s = max(1, int(np.ceil(360 / n))); g = self.sky.gas(self.sky.page(0).fov, m * s, n * s)[..., :3] + self.sky.stars(self.sky.page(0).fov, m * s, n * s)[0]; g = cv2.resize(g, (m, n), interpolation=cv2.INTER_AREA); o = np.zeros((H, W, 3)); y, x = (H - n) // 2, (W - m) // 2; o[y:y + n, x:x + m] = g[:min(n, H), :min(m, W)]; return near + o, a + o
        g = self.sky.gas(fov, W, H)[..., :3].astype('f8'); return near + g + self.sky.stars(fov, W, H)[0], a + g
    def words(self, fov):
        if fov > .1: return 'The sky away from the Milky Way', ''
        if fov > 3e-3: return 'A spiral galaxy', '3.1 Mpc away'
        if fov > 2.5e-4: return 'One of its arms', '3.1 Mpc away'
        if fov > 8e-6: return 'Nebula 8 and its young stars', '3.1 Mpc away'
        return 'Single stars in it', '3.1 Mpc away'


ZOOMS = dict(nebula=Nebula, planet=Planet, galaxy=Galaxy)


def real(z, fov, W, H, img, gas):
    """The 39 m telescope with perfect adaptive optics, green light, metered for itself; by eye while the field is wide."""
    if fov > .2: return (img @ LUMA)[..., None] * .75 + img * .25, 'about as an eye sees it'
    return through(img, fov), '39 m telescope, no air'


def still(z, fov, out, W=1600, H=900):
    img, gas = z.shown(fov, W, H); e = meter(img, gas, z.level); a = Image.fromarray(develop(img, e)); t, n = z.words(fov); hud(a, fov, z.D, t, n, marks=z.marks(fov, W, H))
    q, w = real(z, fov, W, H, img, gas); b = q if q is not img else img; eb = e * .45 if fov > .2 else e if q is img else min(meter(b, cv2.GaussianBlur(b, (0, 0), 3), z.level), e * 40); r = Image.fromarray(develop(b, eb)); d = ImageDraw.Draw(r); d.text((24, 20), f'the same field, {w}', font=font(24, True), fill=(255, 255, 255)); o = Image.new('RGB', (2 * W + 8, H), (255, 255, 255)); o.paste(a, (0, 0)); o.paste(r, (W + 8, 0)); o.save(out + '.png'); a.save(out + '-alone.png'); np.save(out + '.npy', img.astype('f2') if img.max() < 6e4 else img.astype('f4')); print(out, f'{fov:.3g}', 'exposure', e, flush=True)


def pace(z, n):
    """Field of each frame: even steps in log scale, eased at both ends, with a hold. Where the target is a lone point (`quick`) the zoom runs 2.4 times faster, changing speed over an octave or two."""
    L = np.linspace(0, np.log(z.start / z.end), 4000); hi, lo = (np.log(z.start / q) for q in z.quick); speed = 1 + 1.4 * smooth(hi - .7, hi + .7, L) * (1 - smooth(lo - .7, lo + .7, L)); T = np.concatenate([[0], np.cumsum(np.diff(L) / speed[1:])]); T /= T[-1]
    u = np.linspace(0, 1, n); x = np.clip((u - .05) / .87, 0, 1); w = .06; s = np.where(x < w, x * x / (2 * w), np.where(x > 1 - w, 1 - w - (1 - x)**2 / (2 * w), x - w / 2)) / (1 - w); return z.start * np.exp(-np.interp(s, T, L))


def film(z, n, part, parts, out, W=1280, H=720):
    os.makedirs(out, exist_ok=True); f = pace(z, n); ef = f'{out}/exposure.npy'
    if not os.path.exists(ef):
        L = np.log(z.start / z.end); m = int(L / np.log(2) * z.beats) + 1; g = z.start * (z.end / z.start)**np.linspace(0, 1, m); e = np.log([z.exposure(x) for x in g]); m0 = e.copy(); k = np.exp(-.5 * (np.arange(-6, 7) / 2.2)**2); k /= k.sum()
        # stops down in time, opens up slowly: a bright star that leaves the picture must not flash it white
        for i in range(1, m): e[i] = min(e[i], e[i - 1] + 5 * np.log2(g[i - 1] / g[i]))
        c = np.convolve(np.pad(e, 6, 'edge'), k, 'valid'); e = np.where(m0 - e > .5, np.minimum(c, e + .7), np.minimum(c, m0 + .7)); np.save(ef + f'.{part}.npy', np.stack([np.log(g), e])); os.replace(ef + f'.{part}.npy', ef)
    g, e = np.load(ef)
    for i in range(part, n, parts):
        p = f'{out}/{i:04d}.png'
        if os.path.exists(p): continue
        x = f[i]; img, gas = z.shown(x, W, H); E = np.exp(np.interp(np.log(x), g[::-1], e[::-1])); a = Image.fromarray(develop(img, E, seed=i)); hud(a, x, z.D, *z.words(x), marks=z.marks(x, W, H)); q, w = real(z, x, W, H, img, gas); s = cv2.resize(q.astype('f4'), (320, 180), interpolation=cv2.INTER_AREA); r = Image.fromarray(develop(s, E * .45 if x > .2 else E if q is img else min(meter(s, cv2.GaussianBlur(s, (0, 0), 1), z.level), E * 40), seed=i)); d = ImageDraw.Draw(a, 'RGBA'); d.rectangle((W - 341, H - 201, W - 20, H - 20), fill=(235, 235, 235, 200)); a.paste(r, (W - 340, H - 200)); d.text((W - 338, H - 222), w, font=font(13), fill=(235, 238, 244, 230)); a.save(p)


if __name__ == '__main__':
    name, pages, own, out, mode, *a = sys.argv[1:]; z = ZOOMS[name](pages, own)
    if mode == 'still':
        os.makedirs(out, exist_ok=True); W, H = (int(a[1]), int(a[2])) if len(a) > 2 else (1600, 900)
        for i, f in enumerate(a[0].split(',')): still(z, float(f), f'{out}/{name}-{i + 1:02d}', W, H)
    else: p, q = (int(x) for x in a[1].split('/')); film(z, int(a[0]), p, q, out, *(int(x) for x in a[2:4]))
