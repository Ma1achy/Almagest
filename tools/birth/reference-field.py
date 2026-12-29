"""Numbers of the discs that had a renderer of their own (cloud/discs-systems field.py, transfer.py; sheets.py `ages` at .1 and 1 million years, key 79, and `cradle`): their arrays, for src/photometric/body/birth/field.json,
and what the port is held against. In that folder: python reference-field.py arrays.json reference.json"""
import json, math, sys, types, numpy as np
for m in ('matplotlib', 'matplotlib.pyplot'): sys.modules.setdefault(m, types.ModuleType(m))
sys.modules['matplotlib'].__file__ = ''; sys.modules['matplotlib'].rcParams = {}
import system as sy
from field import disc_params, from_record, dens, step_size, NP
import transfer as t
from core import *
f = lambda v, n=9: [f(x, n) for x in v] if isinstance(v, (list, tuple)) else f(v.tolist(), n) if isinstance(v, np.ndarray) else float(f'%.{n}g' % v) if isinstance(v, float) else v
VIS, NIR = (0.62, 0.545, 0.45), (2.2, 1.65, 1.25); white = lambda um: np.array([t.planck(C * 1e6 / u, 5772.0) for u in um])
all_, ref = {}, {}
for age in (0.1, 1):
    s = sy.generate(1.0, 0.12, age, 79); F = from_record(s, 0.25); all_['age-%g' % age] = (F, s.lum + s.accretion_lum, s.teff)
for name, disc, env, ang, L, Te in (('class-0', 60, 3000, 42, 6, 4000), ('class-1', 60, 900, 85, 3, 4000), ('outburst', 60, 900, 85, 270, 6500)):
    all_[name] = (disc_params(disc, 45, 0.15 * math.sqrt(L), h100=10, flare=1.2, h_mm=0.25, r_mm=45, noise_amp=0.3, seed=9, envelope=env, env_radius=1700, cavity_angle=math.radians(ang), f_large=0.9), L, Te)
json.dump({k: dict(p=f(F[0]), gap=f(F[1]), spi=f(F[2]), arc=f(F[3]), cpd=f(F[4]), lum=f(float(L)), teff=f(float(Te))) for k, (F, L, Te) in all_.items()}, open(sys.argv[1], 'w'), separators=(',', ':'))
for k, (F, L, Te) in all_.items():
    P = F[0]; rng = np.random.default_rng(4); o = ref[k] = {}; print(k, 'gaps', (F[1][:, 0] > 0).sum(), 'waves', (F[2][:, 0] > 0).sum(), 'arcs', (F[3][:, 0] > 0).sum(), 'own', (F[4][:, 3] > 0).sum(), 'rin %.3g rout %.4g' % (P[4], P[20]), 'warp', P[12], L, Te, flush=True)
    r = np.exp(rng.uniform(math.log(P[4]), math.log(P[20]), 90)); z = r * rng.normal(size=90) * np.where(np.arange(90) % 3 == 0, .5, .05); a = rng.uniform(0, 2 * math.pi, 90); q = np.sqrt(np.maximum(r * r - z * z, .01 * r * r))
    o['dens'] = [f([x, y, w]) + f(list(dens(*F, x, y, w)), 7) + f([step_size(P, F[1], F[4], x, y, w, .25, False), step_size(P, F[1], F[4], x, y, w, .25, True)], 7) for x, y, w in zip(q * np.cos(a), q * np.sin(a), z)]
    g = t.Grid(F, 30, 20, 1); o['grid'] = dict(r=f(g.r), th=f(g.th), rho=f(g.rho[::3, ::3, 0], 7))
    th = t.Thermal(g, L, Te, packets=20000, rounds=3); o['heat'] = f(th.T[::3, ::2], 7); o['heat_soft'] = f(th.smooth()[::3, ::2], 7)
json.dump(ref, open(sys.argv[2], 'w'), separators=(',', ':'))
# --- whole rays, on small tables: test.json as the third argument ---
def tables(F, L, Te, um, sand, heat, many, ns, col, packets, warm):
    """transfer.py `Scene` with sizes of its own."""
    P = F[0]; g = t.Grid(F, *heat); th = t.Thermal(g, L, Te, packets=warm); mid = lambda q: (np.sqrt(q.r[1:] * q.r[:-1]), 0.5 * (q.th[1:] + q.th[:-1])); tr, tt = mid(g); T = th.smooth()[:, :, None, None]
    if sand: return np.array([1., 2.]), np.array([0., 3.]), np.zeros((2, 2, 1, 2), np.float32), np.array([1., 2.]), np.array([0., 3.]), np.full((len(um), 2, 2, 1, 4), -99.0), tr, tt, T
    n, m, nf, seg = col; hr = P[7] * (P[2] * 0.3 / 100)**P[8] / (P[2] * 0.3); cr = np.concatenate([np.linspace(P[4] * 0.6, P[4] * 2, 60), np.geomspace(P[4] * 2, P[20], n)[1:]])
    u = np.linspace(-1, 1, m + 1); k = np.arcsinh(math.pi / 2 / (0.7 * hr)); cth = math.pi / 2 + 0.7 * hr * np.sinh(k * u); cth[0], cth[-1] = 1e-4, math.pi - 1e-4
    c = np.log(t.star_columns(*F, cr, cth, nf, seg) + 1e-12); g = t.Grid(F, *many, ns); mr, mt = mid(g); out = []
    for b, l in enumerate(um):
        a, _, _ = t.scatter_mc(g.rho, g.r, g.th, g.ph, t.dust.optics(l), packets, 4, 11 + b); out.append(0.5 * (a + np.roll(a, 1, 2)) if many[2] > 1 else a)
    out = np.array(out); j = np.maximum(out[..., :1], 1e-30); ms = np.concatenate([np.log(j), out[..., 1:] / j], -1)
    if many[2] > 1:
        from scipy.ndimage import gaussian_filter
        ms = gaussian_filter(ms, (0, 1.0, 1.0, 1.2, 0), mode=('nearest', 'nearest', 'nearest', 'wrap', 'nearest'))
    return cr, cth, c, mr, mt, ms, tr, tt, T
def rays(name, um, sand, fine, view, small, wide=20, high=12):
    F, L, Te = all_[name]; q = tables(F, L, Te, um, sand, **small); nu = C * 1e6 / np.array(um); star = np.array([math.pi * t.planck(n, Te) for n in nu]) * (math.sqrt(L) * (TSUN / Te)**2 * RSUN / AU)**2
    inc, dist, fov, az, lean = view; a, z = math.radians(inc), math.radians(az); c = t.Camera((dist * math.sin(a) * math.sin(z), -dist * math.sin(a) * math.cos(z), dist * math.cos(a)), fov=fov, width=wide, height=high); c.r, c.u = c.r * math.cos(lean) + c.u * math.sin(lean), c.u * math.cos(lean) - c.r * math.sin(lean)
    d = c.dirs(); I, T, n = t.march(*F, c.eye, d, np.array([t.dust.optics(u) for u in um]), nu, star, *q, fine, sand, True, not sand, np.full(len(d), 1e30))
    print(name, um, 'steps', n.mean(), n.max(), 'light', (I / white(um)).mean(0), flush=True); r = dict(kind=name, um=list(um), sand=sand, fine=fine, eye=f(c.eye), dirs=f(d, 12), light=f(I / white(um), 7), clear=f(T, 7), many=f(q[5].reshape(-1)[::997], 7), columns=f(q[2].reshape(-1)[::997].astype(float), 7), heat=f(q[8].reshape(-1)[::97], 7)); return r
if len(sys.argv) > 3:
    one = dict(heat=(110, 72, 1), many=(90, 60, 1), ns=5, col=(165, 144, 1, 3), packets=20000, warm=8000); rnd = dict(heat=(60, 40, 1), many=(50, 40, 16), ns=3, col=(120, 80, 32, 2), packets=40000, warm=8000)
    json.dump(dict(plans=dict(one=one, round=rnd), rays=[rays('age-0.1', NIR, False, .25, (55, 9000, 38, 20, 0), one), rays('age-1', NIR, False, .25, (55, 2000, 17, 20, 0), one), rays('age-0.1', (1250.0,) * 3, True, .25, (55, 2000, 11, 20, 0), one), rays('age-1', (1250.0,) * 3, True, .25, (55, 2000, 11, 20, 0), one),
        rays('class-1', VIS, False, .35, (68, 14000, 34, 10, .35), rnd), rays('outburst', NIR, False, .35, (68, 14000, 34, 10, .35), rnd)]), open(sys.argv[3], 'w'), separators=(',', ':'))
