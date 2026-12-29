"""Pictures. python3 sheets.py <out folder> <name ...>. Every pair is the same scene, camera and exposure
with bending off and on."""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import cluster as C, path as P, points as Q, scene as S

OUT = '.'
try: FONT = ImageFont.truetype('DejaVuSans.ttf', 22); SMALL = ImageFont.truetype('DejaVuSans.ttf', 18)
except OSError: FONT = SMALL = ImageFont.load_default(22)
KPC = 3.0857e16 / (4.3e6 * 1.4766)               # kpc over GM/c^2 for 4.3 million Msun
W, H = 1200, 750


def label(a, text):
    im = Image.fromarray(a); d = ImageDraw.Draw(im)
    y = 12
    for i, l in enumerate(text.split('\n')):
        d.text((16, y), l, font=FONT if i == 0 else SMALL, fill=(255, 255, 255), stroke_width=2, stroke_fill=(0, 0, 0)); y += 28
    return np.array(im)


def sheet(name, rows, gap=6):
    rows = [np.hstack(sum([[c, np.full((c.shape[0], gap, 3), 40, np.uint8)] for c in r], [])[:-1]) for r in rows]
    a = np.vstack(sum([[r, np.full((gap, r.shape[1], 3), 40, np.uint8)] for r in rows], [])[:-1])
    os.makedirs(OUT, exist_ok=True); Image.fromarray(a).save(os.path.join(OUT, name + '.jpg'), quality=90); print(name, a.shape, flush=True)


def stars(n, r0, r1, seed, bright, eye=(0, 0, 0), centre=None, spread=None):
    """Seeded stars in a shell round the camera, or a cone; luminosities on a steep power law."""
    rng = np.random.default_rng(seed)
    v = rng.normal(size=(n, 3)); v /= np.linalg.norm(v, axis=1)[:, None]
    if centre is not None:
        c = np.asarray(centre, float) / np.linalg.norm(centre); v = c + spread * rng.uniform(-1, 1, (n, 3)); v /= np.linalg.norm(v, axis=1)[:, None]
    R = (r0 ** 3 + rng.random(n) * (r1 ** 3 - r0 ** 3)) ** (1 / 3)
    F = bright * np.minimum((1 - rng.random(n)) ** -0.85, 400)       # apparent brightness
    T = np.where(rng.random(n) < 0.35, rng.uniform(3400, 5000, n), rng.uniform(5500, 14000, n))
    s = np.zeros((n, 6)); s[:, :3] = np.asarray(eye) + v * R[:, None]
    s[:, 3] = F * R * R / 1.0; s[:, 4] = T
    return s


def draw_stars(img, cam, lens, st, bend, vols=None, step=12, g=1.0, size=0.8, sph=None):
    eye, B, p, w, h = cam
    L, T = (lens if bend else P.Lenses()).arrays()
    m = Q.mesh(eye, B, p, w, h, step, L, T, P.FAST, 24.0)
    im, c = Q.solve(eye, B, p, w, h, m, L, T, P.FAST, st, 6)
    pts = np.concatenate([im[i, :c[i], :2] for i in range(len(st))]) if c.sum() else np.zeros((0, 2))
    if vols is not None and len(pts):
        tr = S.transmittance(eye, B, p, w, h, L, T, np.array(vols), P.FAST, pts, 1.0)
    else: tr = np.ones((len(pts), 3))
    k = 0
    for i in range(len(st)):
        col = np.array([S.planck(st[i, 4] * g, b) for b in range(3)]); col = col / col[1] ** 0.8
        for j in range(c[i]):
            x, y = im[i, j, :2]; F = st[i, 3] * im[i, j, 2] * 1.0
            if sph is not None and covered(eye, B, p, w, h, L, T, x, y, sph): k += 1; continue
            for s, f in ((size, 0.93), (size * 3.2, 0.07)):
                r = int(4.5 * s + 2); x0, x1, y0, y1 = max(int(x) - r, 0), min(int(x) + r + 1, w), max(int(y) - r, 0), min(int(y) + r + 1, h)
                if x0 >= x1 or y0 >= y1: continue
                gx = np.exp(-.5 * ((np.arange(x0, x1) + .5 - x) / s) ** 2); gy = np.exp(-.5 * ((np.arange(y0, y1) + .5 - y) / s) ** 2)
                img[y0:y1, x0:x1] += (F * f / (2 * math.pi * s * s)) * (gy[:, None] * gx)[..., None] * col * tr[k]
            k += 1
    return img, c


def covered(eye, B, p, w, h, L, T, x, y, sph):
    st, a, d, _, _ = P.final(eye, S.pixel_dir(B, p, w, h, x, y), L, T, P.FAST)
    return S.sphere_hit(a, a + d * 1e9, np.array(sph, float))[1] >= 0


def pair(cam, L, ex, text, name=None, ss=2, starset=None, **k):
    r = []
    for b in (False, True):
        im, _ = S.frame(cam, L, bend=b, ss=ss, **k)
        if starset is not None: im, _ = draw_stars(im, cam, L, starset, b, k.get('vols'), sph=k.get('sph'))
        r.append(label(S.tone(im, ex), ('Bending off' if not b else 'Bending on') + '\n' + text))
    return r


GAL = lambda: [S.volume(1, (18 * KPC, 2 * KPC, -1 * KPC), (-.75, .25, .6), KPC, 1.0, 1.0)]


def galaxy():
    L = P.Lenses().add(P.hole((0, 0, 0), 1.0)); rows = []
    for D, fov, t in ((60, 70, 'near'), (400, 60, 'middle'), (20000, 60, 'far')):
        cam = S.camera((-D, 0, 0), (1, 0, 0), fov=fov, w=W, h=H)
        rows.append(pair(cam, L, 2.6, '4.3 million Msun hole, camera %g GM/c² away (%s); galaxy centre 18 kpc behind' % (D, t), vols=GAL(), level=.05, q=1.2))
    sheet('01-hole-in-front-of-galaxy', rows)


def starfield():
    L = P.Lenses().add(P.hole((0, 0, 0), 1.0))
    st = stars(5200, 1e9, 1e12, 5, 0.10, centre=(1, 0, 0), spread=1.0)
    rows = []
    for D, t in ((150, 'near'), (1500, 'far')):
        cam = S.camera((-D, 0, 0), (1, 0.02, 0), fov=60, w=W, h=H)
        v = [S.volume(2, (4e6, 5e5, 3e5), (0.2, 0.3, 1), 1.9e6, 0.9, 1.0, 1.0, 7), S.volume(2, (-D * 0.45, D * 0.095, -D * 0.055), (0, 0.5, 1), D * 0.105, 0.35, 3.0, 1.0, 21)]
        rows.append(pair(cam, L, 1.6, 'hole at %g GM/c² (%s): one cloud far behind, a small dusty one in front, 5200 stars' % (D, t), ss=2, vols=v, starset=st))
    sheet('02-hole-in-stars-and-gas', rows)


def companion():
    """10 Msun hole, Sun-like star 4 solar radii behind it."""
    L = P.Lenses().add(P.hole((0, 0, 0), 1.0)); st = stars(2500, 1e9, 1e12, 9, 0.05, centre=(1, 0, 0), spread=0.8); rows = []
    for y in (90000, 45000, 0):
        cam = S.camera((-420, 0, 0), (1, 0, 0), fov=62, w=W, h=640)
        sp = [[1.9e5, y, 9000 if y else 0, 47000, 4600, 6.0, 3]]
        rows.append(pair(cam, L, 1.0, '10 Msun hole 6200 km away; Sun-like star passing behind, %.1f of its radii off centre' % (y / 47000), sph=sp, starset=st, ss=3))
    sheet('03-companion-star-passing-behind', rows)


def two():
    rows = []
    for sep, D, t in ((14.0, 70.0, 'close pair, one shared sphere'), (40.0, 110.0, 'wider pair')):
        u = np.array([0.0, 1, 0.35]); u /= np.linalg.norm(u)
        G = P.group([P.hole(u * sep * -0.4, 0.6), P.hole(u * sep * 0.6, 0.4)], 300.0)
        L = P.Lenses()
        for h in G: L.add(h)
        cam = S.camera((-D, 0, 0), (1, 0, 0), fov=48, w=W, h=H)
        rows.append(pair(cam, L, 2.6, 'masses 0.6 and 0.4, %g apart (%s); static, no spin' % (sep, t), vols=GAL(), level=.05, q=1.2))
    sheet('04-two-holes', rows)


def cluster():
    a, b = C.Cluster(), C.Cluster(stars=False)
    t = 'z = 0.35, 1.4e15 Msun, 92 members, sources at z 0.75 to 5; 110 arcsec wide'
    k = dict(fov=110, w=1200, h=1000, ss=3)
    r = [label(C.tone(C.picture(a, bend=False, **k), 2.0), 'Bending off\n' + t), label(C.tone(C.picture(a, **k), 2.0), 'Bending on\n' + t)]
    d = [label(C.tone(C.picture(b, bend=False, **k), 2.0), 'Dark matter only, bending off\nnothing to see at the lens'),
         label(C.tone(C.picture(b, **k), 2.0), 'Dark matter only, bending on\nsame haloes and subhaloes, no stars or gas')]
    sheet('05-cluster-and-dark-cluster', [r, d])


def ring():
    rows = []
    k = dict(fov=7.5, w=1200, h=1000, ss=3, seed=23, dens=0.10)
    c = C.Cluster(zl=0.3, m200=1.6e13, c=8, n=0, bcg=5.5e11, second=0, subhaloes=False, q=0.86, bcg_a=0.0045, bcg_re=0.0035)
    for off, t in ((0.03, 'source almost straight behind'), (0.40, 'source 0.4 arcsec off')):
        e = [(off, 0.3 * off, 2, 0.10, 9500, 1.5, 0.7)]
        rows.append([label(C.tone(C.picture(c, bend=b, extra=e, lum=0.55, **k), 1.5), ('Bending on' if b else 'Bending off') + '\nelliptical galaxy, z = 0.3, ' + t + ', z = 1.6; 7.5 arcsec wide') for b in (False, True)])
    sheet('06-galaxy-ring', rows)


def member_hole():
    import masses as M
    a = C.Cluster(); L = a.light
    i = 9 if len(L) > 9 else 3
    best = min(range(2, len(L)), key=lambda j: abs(math.hypot(L[j, 0], L[j, 1]) / a.D / C.ARCSEC - 27) + 3 * (L[j, 2] < np.median(L[:, 2])))
    x, y = L[best, 0], L[best, 1]; c = (x / a.D / C.ARCSEC, y / a.D / C.ARCSEC)
    sx, sy = C.behind(a, c[0] + 0.12, c[1] + 0.05, 2); e = [(sx, sy, 2, 0.10, 9000, 1.3, 0.7)]
    rows = [[], []]
    for on in (False, True):
        cl = C.Cluster()
        if on: cl.L.add(P.hole((x, y, a.D), 4e10 * M.MSUN_MPC * 1.35))
        t = 'member galaxy ' + ('with a 40 billion Msun hole' if on else 'without a central hole')
        rows[0].append(label(C.tone(C.picture(cl, fov=24, w=1200, h=800, ss=3, centre=c, extra=e), 2.0), t + '\n24 arcsec wide, cluster lens on'))
        rows[1].append(label(C.tone(C.picture(cl, fov=4, w=1200, h=800, ss=3, centre=c, lum=0.10, extra=e), 2.0), t + '\n4 arcsec wide, member light cut to a tenth; one small blue galaxy placed behind'))
    sheet('07-hole-in-cluster-member', rows)


def approach():
    L = P.Lenses().add(P.hole((0, 0, 0), 1.0)); f = []
    for D in (1e7, 1e5, 3000, 605, 595, 150, 40, 12):
        cam = S.camera((-D, 0, 0), (1, 0.0, 0), fov=60, w=1000, h=560)
        im, c = S.frame(cam, L, vols=GAL(), level=.05, ss=2, q=1.4)
        mode = 'single bends only' if D == 1e7 else ('integrated near the hole' if D > 600 else 'camera inside the integrated sphere')
        f.append(label(S.tone(im, 2.6), 'camera at %g GM/c²\n%s' % (D, mode)))
    sheet('08-approach-weak-to-strong', [f[i:i + 2] for i in range(0, 8, 2)])


def stored():
    import study_sky as Z, storedsky as K
    cam = S.camera(Z.EYE, Z.LOOK, fov=60, w=1000, h=640); L = P.Lenses().add(P.hole(Z.EYE + Z.LOOK * 60, 1.0)); v = Z.gal()
    sky = K.Sky(Z.EYE, v, int(math.pi / 2 / cam[2] / 1.5), q=1.6)
    im, cl, cnt, used, ft = sky.picture(cam, L, v, sharp=0.35, q=1.4)
    t, n = K.direct(*cam, 2, *L.arrays(), np.array(v), 1.0, P.FAST, 1.4)
    e = np.abs(Z.lum(im) - Z.lum(t)) / (Z.lum(t) + 0.02 * np.percentile(Z.lum(t), 99))
    g = np.clip(e / 0.10, 0, 1)[..., None] * 255 * np.ones(3)
    k = np.array([[25, 60, 110], [240, 170, 40], [0, 0, 0]], np.uint8)[cl]
    sheet('09-stored-sky', [[label(S.tone(t, 2.2), 'Galaxy marched along every bent ray\n%.0f gas samples a ray' % (n / cl.size / 4)), label(S.tone(im, 2.2), 'Stored sky looked up along the same rays\n%.1f gas samples a ray' % (cnt / cl.size))],
                            [label(g.astype(np.uint8), 'Brightness error: black 0, white 10%% or more\nmedian %.2f%%' % (100 * np.median(e))), label(k, 'Blue: from the store. Orange: magnified too far, real galaxy marched')]])


def disc():
    a = 0.7; TT, ri, _ = S.page_thorne(a, 40)
    L = P.Lenses().add(P.hole((0, 0, 0), 1.0, (0, 0, a))); rows = []
    D = S.disc_row(a, ri, 32, 9500, 0.04, 1.6, 0.6, 0.5, 1.5)
    for z, t in ((8, 'low view'), (30, 'high view')):
        cam = S.camera((-46, 0, z), (46, 0, -z), fov=62, w=W, h=H)
        r = []
        for b in (False, True):
            im, c = S.frame(cam, L, disc=D, TT=TT, bend=b, ss=2, dns=36, level=0.30)
            r.append(label(S.tone(im, 1.15), ('Bending on' if b else 'Bending off') + '\nmarched gas disc, spin 0.7, 9500 K at its hottest (cool on purpose: real ones are blue-white), ' + t))
        rows.append(r)
    sheet('10-hole-own-disc', rows)


if __name__ == '__main__':
    OUT = sys.argv[1]
    for n in sys.argv[2:]: globals()[n]()
