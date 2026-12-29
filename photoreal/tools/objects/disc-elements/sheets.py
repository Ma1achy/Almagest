"""Draw the picture sheets: python3 sheets.py OUTDIR [name ...]. Needs the grid in out/."""
import os, sys, functools
import numpy as np
from PIL import Image, ImageDraw
import discs as DS, feeds as F, ironline as L, reflect as X, stability as ST, visiblelines as V, atmosphere as A, plasma as P, engine as En
from units import *
from draw import *

FEED = ['solar', 'he_wd', 'co_wd', 'rock', 'nucleus']
NAME = {'solar': 'hydrogen (solar)', 'he_wd': 'helium', 'co_wd': 'carbon-oxygen', 'rock': 'rock', 'nucleus': '3 x solar', 'tde': 'evolved star', 'fallback': 'fallback', 'poor': '1/100 solar', 'he_star': 'helium star'}
W, H = 1000, 562


def bin2(v, h, w, ss): return v.reshape(h, ss, w, ss, -1).mean((1, 3))


def diverging(m, lim):
    """Blue = brighter than hydrogen, orange = fainter, grey = same. m in magnitudes."""
    v = np.clip(m / lim, -1, 1)[..., None]; mid, a, b = np.array([.24, .24, .24]), np.array([.30, .66, 1.]), np.array([1., .50, .18]); c = mid + (np.where(v < 0, a, b) - mid) * np.abs(v); return Image.fromarray((c * 255).astype(np.uint8))


@functools.lru_cache(None)
def rays_for(half, inc, a, rmax, ss=2): return DS.trace(W * ss, H * ss, half, np.radians(inc), a, rmax)


M5, LAM, SPIN = 1e5, .3, .7  # a hole that can tear apart ordinary stars and white dwarfs alike


def hole_light(feed, half, band, inc=70, rmax=300.):
    st = rays_for(half, inc, SPIN, rmax); ss = 2
    if band == 'eye': return bin2(U_xyz(DS.shade(st, feed, M5, LAM, SPIN, DS.WAVE_E[::4])), H, W, ss)
    e = np.geomspace(*DS.BANDS[band], 7); i = DS.shade(st, feed, M5, LAM, SPIN, e); return bin2(np.trapezoid(i, e * P.EV / P.HP, axis=1), H, W, ss)[..., 0]


def U_xyz(i4):
    """XYZ from every fourth wavelength, by interpolating in log."""
    k = np.arange(0, len(WAVE), 4); full = np.arange(len(WAVE)); j = np.minimum(full // 4, len(k) - 2); f = (full - k[j]) / 4; l = np.log(np.maximum(i4, 1e-300)); out = 0
    for n in range(len(WAVE)): out = out + (np.exp(l[:, j[n]] * (1 - f[n]) + l[:, j[n] + 1] * f[n]) * (i4[:, 0] > 0))[:, None] * W_XYZ[n]
    return out


import units as _u
W_XYZ = _u._W


def donors():
    """Rows of feeds, columns of bands; then differences in magnitudes."""
    rows, diff = [], []; half = 60; white = {}; ref = {}
    for feed in ('solar', 'he_wd', 'co_wd'):
        for band, tint in (('eye', None), ('ultraviolet', 'violet'), ('X-ray', 'blue')):
            v = hole_light(feed, half, band); y = v[..., 1] if band == 'eye' else v
            if feed == 'solar': white[band] = np.percentile(y[y > 0], 99.5); ref[band] = y
            unit = {'eye': 'by eye', 'ultraviolet': '4 to 13 eV', 'X-ray': '0.3 to 5 keV'}[band]
            im = tone(v, white[band] / 2.2, .12) if band == 'eye' else ramp((y / white[band])**.5 * .85, tint)
            rows.append(caption(im, f'{NAME[feed]}: {unit}', 'same exposure down each column; ' + ('camera curve with glare' if band == 'eye' else 'square-root scale')))
            if feed != 'solar':
                m = np.where((y > 0) & (ref[band] > 0), -2.5 * np.log10(np.maximum(y, 1e-300) / np.maximum(ref[band], 1e-300)), 0); tot = -2.5 * np.log10(y.sum() / ref[band].sum())
                diff.append(caption(diverging(m, 1.), f'{NAME[feed]} minus hydrogen: {unit}', f'blue brighter, orange fainter, full colour at 1 magnitude; whole view {tot:+.2f} mag'))
    return {'donors-hole.png': stack(rows, 3), 'donors-hole-difference.png': stack(diff, 3)}


def views():
    """Near, middle, far by eye with the lensed background."""
    out = []
    for feed in ('solar', 'he_wd'):
        for half, tag in ((14, 'near: 28 r_g across'), (110, 'middle: 220 r_g across'), (1600, 'far: 3200 r_g across')):
            rm = 900. if half > 100 else 300.; st = rays_for(half, 72, SPIN, rm); v = bin2(U_xyz(DS.shade(st, feed, M5, LAM, SPIN, DS.WAVE_E[::4])), H, W, 2); y = v[..., 1]; wt = np.percentile(y[y > 0], 90) / 1.5
            b = band_light(st['dir']) * ~st['hit'][0] * ~st['cap']; b = bin2(b, H, W, 2) * wt * .22 * (blackbody_xyz(np.array(4800.)) / blackbody_xyz(np.array(4800.))[1]); out.append(caption(tone(v + b, wt, .15), f'{NAME[feed]}, {tag}', 'by eye, exposed for each view; background: made-up band of starlight, bent by the hole'))
    return {'views.png': stack(out, 3)}


def band_light(d):
    """Soft band with dust, made up, periodic in angle."""
    t = np.array([[1, 0, 0], [0, .5, -.866], [0, .866, .5]]); b = d @ t; z, p = b[..., 2], np.arctan2(b[..., 1], b[..., 0]) + 0.7; r = np.random.default_rng(5); o = 0
    for k in range(60):
        f = r.integers(2, 40); o = o + np.cos(f * p + r.uniform(4, 60) * z * r.choice([-1, 1]) + r.uniform(0, 6.28)) / f**.6
    dust = np.clip(.35 * o, 0, 1) * np.exp(-(z / .10)**2); return (np.exp(-np.abs(z) / .16) * (1 - .8 * dust) + .03)**1.3


def whitedwarf():
    """The disc of a white-dwarf binary, flat space: three feeds by eye, then ultraviolet, then differences."""
    r, t, g = DS.white_dwarf(1e16, rout=2.0e10); ss = 2; y, x = np.mgrid[0:H * ss, 0:W * ss]; half = 2.15e10; px = 2 * half / (W * ss); i = np.radians(62); X_ = ((x + .5) - W * ss / 2) * px; Y_ = (H * ss / 2 - (y + .5)) * px / np.cos(i); R_ = np.hypot(X_, Y_); on = (R_ > r[0]) & (R_ < r[-1])
    out, diff, ref = [], [], {}; star = (np.hypot(X_, Y_ * np.cos(i)) < 7e8)
    for feed in ('solar', 'he_wd', 'co_wd'):
        for band in ('eye', 'ultraviolet'):
            e = DS.WAVE_E if band == 'eye' else np.geomspace(4.1, 13, 30); prof = DS.light(feed, e, t, g, np.cos(i)); p = xyz_of(prof) if band == 'eye' else np.trapezoid(prof, e * P.EV / P.HP, axis=1)[:, None]
            v = np.stack([np.interp(R_, r, p[:, c]) * on for c in range(p.shape[1])], -1).reshape(H * ss, W * ss, -1)
            if band == 'eye': v = np.where(star[..., None], blackbody_xyz(np.array(2.0e4)), v)
            v = bin2(v.reshape(-1, v.shape[-1]), H, W, ss); q = v[..., 1] if band == 'eye' else v[..., 0]
            if feed == 'solar': ref[band] = (q, np.percentile(q[q > 0], 97))
            w = ref[band][1]; im = tone(v, w / 1.6, .12) if band == 'eye' else ramp((q / w)**.5 * .8, 'violet'); out.append(caption(im, f'{NAME[feed]}: ' + ('by eye' if band == 'eye' else '4 to 13 eV'), '0.8 solar mass white dwarf, 1e16 g/s, 4e10 cm across; same exposure down each column'))
            if feed != 'solar': m = np.where((q > 0) & (ref[band][0] > 0), -2.5 * np.log10(np.maximum(q, 1e-300) / np.maximum(ref[band][0], 1e-300)), 0); diff.append(caption(diverging(m, 1.), f'{NAME[feed]} minus hydrogen: ' + ('by eye' if band == 'eye' else '4 to 13 eV'), f'blue brighter, orange fainter, full colour at 1 magnitude; whole view {-2.5 * np.log10(q.sum() / ref[band][0].sum()):+.2f} mag'))
    return {'donors-whitedwarf.png': stack(out + diff, 2)}


def iron():
    """Observed energy of the 6.4 keV line over the disc, the line light, and the summed profiles."""
    ims = []
    for a in (0., .998):
        st = DS.trace(W * 2, H * 2, 18, np.radians(40), a, 100., 26); h = st['hit'][0]; g = np.where(h, st['g'][0], np.nan); e = 6.4 * g; mid, lo, hi = np.array([.80, .80, .80]), np.array([1., .38, .12]), np.array([.22, .55, 1.]); s = np.where(h, np.clip(np.where(e < 6.4, (e - 6.4) / 3.4, (e - 6.4) / 1.6), -1, 1), 0)[:, None]
        c = (mid + (np.where(s < 0, lo, hi) - mid) * np.abs(s)) * h[:, None]
        k = np.floor(np.where(h, e, 0) * 2).reshape(H * 2, W * 2); edge = np.zeros_like(k, bool); edge[:-1] |= k[:-1] != k[1:]; edge[:, :-1] |= k[:, :-1] != k[:, 1:]; c = np.where((edge.ravel() & h)[:, None], .08, c); im = Image.fromarray((bin2(c, H, W, 2) * 255).astype(np.uint8)); d = ImageDraw.Draw(im); q = np.nan_to_num(e).reshape(H * 2, W * 2)[::2, ::2]
        for lab in (3., 4., 5., 6., 7.):
            ys, xs = np.nonzero((abs(q - lab) < .04) & (np.hypot(*(np.mgrid[0:H, 0:W] - np.array([H / 2, W / 2])[:, None, None])) > 90))
            if len(xs): j = len(xs) // 3; d.text((xs[j], ys[j]), f'{lab:g} keV', fill='#101010', font=font(16, True), stroke_width=3, stroke_fill='#ffffff')
        ims.append(caption(im, f'Where a 6.4 keV iron line arrives, spin {a:g}', 'orange arrives lower, blue higher, grey unmoved; lines every 0.5 keV; 40 degrees from the pole, 36 r_g across'))
        b = np.where(h, st['g'][0]**4 * np.maximum(st['R'][0], 1)**-3., 0); b = bin2(b, H, W, 2)[..., 0]; ims.append(caption(ramp((b / b.max())**.35 * .95, 'blue'), f'Light of the line, spin {a:g}', 'emission falling as r^-3, times g^4; strongly stretched scale (power 0.35)'))
    bins = np.linspace(1, 10, 361); lines = []; lines2 = []
    for a in (0., .998): st = L.polar_screen(np.radians(40), a, nr=500, nphi=720); e, f = L.profile(st, bins=bins); lines.append((f'spin {a:g}', e, L.smooth(f, 5)))
    for i in (10, 30, 60, 80): st = L.polar_screen(np.radians(i), .998, nr=500, nphi=720); e, f = L.profile(st, bins=bins); lines2.append((f'{i} degrees', e, L.smooth(f, 5)))
    m = max(f.max() for _, _, f in lines + lines2) * 1.05; c1 = chart('Summed iron line, seen 40 degrees from the pole', 'one narrow 6.4 keV line, emission r^-3 out to 400 r_g; equal photons in both', 'keV', 'photons per keV', lines, (1, 10), (0, m), w=W); c2 = chart('Summed iron line at spin 0.998 by viewing angle', 'same emission law', 'keV', 'photons per keV', lines2, (1, 10), (0, m), w=W)
    return {'iron-line.png': stack(ims + [c1, c2], 2)}


def reflection():
    ch = []; r = {n: X.reflect(F.mass_fractions(n), 1.9, 12_000_000, bins=170) for n in ('solar', 'he_wd', 'co_wd', 'rock', 'nucleus')}
    ln = [(NAME[n], v['e'], L.smooth(v['out'].sum((0, 1)) * v['e'], 3) / np.interp(20, v['e'], v['inc'] * v['e'])) for n, v in r.items()]; ch.append(chart('X-rays sent back by a cold disc surface', 'power law of slope 1.9 falling on it; e x F(e), incident light = about 1 at 20 keV', 'keV', 'e F(e), relative', ln, (.5, 200), (1e-4, 3), xlog=True, ylog=True, xt=[.5, 1, 2, 5, 10, 20, 50, 100, 200]))
    st = L.polar_screen(np.radians(40), .7, nr=400, nphi=360); out = []
    for n in ('solar', 'he_wd', 'co_wd'):
        v = r[n]; e = np.linspace(2, 12, 401); o = np.interp(e, v['e'], L.smooth(v['out'][0].sum(0), 3) / (v['e'] * v['dle'])); d = v['e'] * v['dle']; inc = np.interp(e, v['e'], v['inc'] / d); w = X.equivalent_width(v, .7) * 1e-3 * np.interp(6.4, v['e'], v['inc'] / d); c, f = L.profile(st, bins=np.linspace(1.9875, 12.0125, 402)); out.append((NAME[n], e, 1 + (w * L.smooth(f, 5)) / inc))
    ch.append(chart('The same iron line as a telescope would see it', 'ratio to the direct power law, spin 0.7, 40 degrees; line only, smooth reflected light left out', 'keV', 'ratio to power law', out, (2, 12), (.98, 1.12))); return {'reflection.png': stack(ch)}


def spectra():
    ch = []; e = np.geomspace(.3, 1e4, 700)
    for name, key, xl in (('White dwarf disc, 1e17 g/s', 'white dwarf disc, bright', (.6, 60)), ('10 solar mass hole at 10% of Eddington', '10 Msun hole, 10%', (.6, 1e4)), ('1e5 solar mass hole at 30%: any of these stars can be torn apart here', None, (.6, 2e3)), ('1e8 solar mass hole at 10%, galactic-centre gas against solar', '1e8 Msun hole, 10%', (.6, 100))):
        r, t, g = DS.SYSTEMS[key]() if key else DS.hole(M5, LAM, SPIN, 1e3); r = r * (rg({'10 Msun hole, 10%': 10, None: M5, '1e8 Msun hole, 10%': 1e8}[key]) if key is None or 'hole' in key else 1)
        ln = [(NAME[n], e, L.smooth(DS.flat_spectrum(n, e, r, t, g, .7), 3)) for n in (('solar', 'nucleus', 'poor') if key and '1e8' in key else ('solar', 'he_wd', 'co_wd'))]; m = max(l[2].max() for l in ln); ch.append(chart(name, 'smooth light only (lines are separate); no shifts or bending', 'photon energy, eV (visible is 1.65 to 3.3)', 'nu L_nu, erg/s', ln, xl, (m * 2e-3, m * 3), xlog=True, ylog=True, bands=[(1.65, 3.3, 'visible')]))
    return {'spectra.png': stack(ch, 2)}


def lines():
    """Visible spectra with the thermal lines, spread by the disc's own turning."""
    out = []; r, t, g = DS.white_dwarf(1e17, rout=1.2e10, n=26); wave = np.linspace(3900, 6900, 3001); inc = np.radians(30); vk = np.sqrt(G * MSUN * .8 / r) * np.sin(inc) / C
    for n in ('solar', 'he_wd', 'co_wd', 'rock'):
        x = F.mass_fractions(n); w = 2 * np.pi * r * np.gradient(r); num = np.zeros_like(wave); den = np.zeros_like(wave)
        for k in range(0, r.size):
            if t[k] < 5012: continue
            s = A.solve(t[k], A.gravity(g[k], t[k]), x); c = DS.light(n, DS.HC * 1e4 / wave, t[k:k + 1], g[k], np.cos(inc))[0]; d = np.zeros_like(wave)
            for q, L_ in V.LINES.items():
                if not wave[0] - 100 < L_[0] < wave[-1] + 100: continue
                ew, u, p = V.width(q, s, 3)
                if u is None or abs(ew) < .01: continue
                ph = np.linspace(0, 2 * np.pi, 48, endpoint=False)
                for a in ph: d += np.interp(wave / (1 + vk[k] * np.sin(a)), u, 1 - p) / 48
            num += w[k] * c * np.maximum(1 - d, .05); den += w[k] * c
        out.append((NAME[n], wave, num / den))
    offs = [(n, x_, y + .25 * (3 - i)) for i, (n, x_, y) in enumerate(out)]; marks = [(6563, 1.80, 'H alpha'), (4861, 1.80, 'H beta'), (4340, 1.80, 'H gamma'), (4471, 1.53, 'He I 4471'), (5876, 1.53, 'He I 5876'), (6678, 1.53, 'He I 6678'), (4267, 1.28, 'C II 4267'), (4481, 1.03, 'Mg II 4481'), (3945, 1.03, 'Ca II'), (6355, 1.03, 'Si II 6355')]
    c1 = chart('Lines in the visible spectrum of a bright white-dwarf disc, by feed', 'smooth light divided out, each spectrum shifted up by 0.25; thermal dark lines; real discs add emission from irradiated and thin gas', 'wavelength, Angstrom', 'relative light + offset', offs, (3900, 6900), (.75, 1.9), marks=marks)
    v = np.linspace(-2500, 2500, 501); k = [(f'{a} degrees', v, L.smooth(L.kepler_profile(v, 700., np.radians(a)), 5)) for a in (20, 50, 80)]; c2 = chart('Emission line of a thin turning disc', 'outer edge turning at 700 km/s; peaks sit at the outer edge speed times sin(angle)', 'km/s', 'light, peak = 1', k, (-2500, 2500), (0, 1.1)); return {'lines.png': stack([c1, c2])}


def stability():
    ln = []
    for n in ('solar', 'he_wd', 'co_wd', 'rock'): te, s, tc = ST.curve(n); k = np.argsort(tc); ln.append((NAME[n], s[k], te[k]))
    return {'outburst.png': chart('Equilibrium of a disc ring: the backward stretch cannot last, and drives outbursts', '1e10 cm from 1 solar mass, alpha 0.1; where the curve runs back to the left the ring jumps between cold and hot', 'surface density, g/cm2', 'surface temperature, K', ln, (30, 5000), (2800, 30000), xlog=True, ylog=True, h=640, xt=[30, 100, 300, 1000, 3000], yt=[3000, 5000, 10000, 20000, 30000])}


def table():
    """Engine table against the reference: colour of a patch by temperature."""
    T = En.Table(); lt = np.linspace(3.72, 6.9, 140); ch = []
    for n in ('solar', 'co_wd'):
        s = DS.surface(n); e = np.geomspace(1.65, 3.3, 24); a = np.array([np.trapezoid(s.intensity(e, 10**l, 4., .5)[0], e) for l in lt]); b = np.array([np.trapezoid(T.intensity(n, e, 10**l, 4., .5)[0], e) for l in lt]); p = np.array([np.trapezoid(np.exp(En.lnb(e, 10**l)), e) for l in lt])
        ch.append(chart(f'Visible light of a surface patch: {NAME[n]}', 'error against the solved atmosphere; the engine table keeps three numbers per temperature, gravity and mix', 'temperature, K', 'magnitudes', [('engine table', 10**lt, -2.5 * np.log10(b / a)), ('plain blackbody', 10**lt, -2.5 * np.log10(p / a))], (5e3, 8e6), (-1, 1), xlog=True, w=W, h=460))
    return {'engine-table.png': stack(ch, 1)}


ALL = dict(donors=donors, views=views, whitedwarf=whitedwarf, iron=iron, reflection=reflection, spectra=spectra, lines=lines, stability=stability, table=table)
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for n in sys.argv[2:] or ALL:
        for f, im in ALL[n]().items(): im.save(os.path.join(out, f)); print(f, im.size, flush=True)
