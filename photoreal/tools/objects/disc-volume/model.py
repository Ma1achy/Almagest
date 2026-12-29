"""One disc, from (mass, light, spin, feed) to the small tables the march reads.

Everything the march needs by radius is a row of R (ln r uniform); colour is a 1D table of a blackbody seen in three
channels, read at g*f*T, which carries the shift exactly because g^3 B(e/g, T) = B(e, gT)."""
import math
import numpy as np
import link, units as U, disc as D, rays as RY
import gas as G, swirl as SW

NR = 512
LT0, LT1 = math.log(300.), math.log(3e8)      # colour table in ln T
trap = getattr(np, 'trapezoid', None) or np.trapz


def _torque_raw(x, a): return 1.5 * np.sqrt(x) * D.omega(x, a)**2 / (D.energy(x, a) - D.omega(x, a) * D.angmom(x, a))**2


def torque_norm(a, _c={}):
    if a not in _c:
        x = float(RY.isco(a)) + np.geomspace(1e-7, 1e6, 60000); _c[a] = trap(_torque_raw(x, a) * D.energy(x, a), x)
    return _c[a]


def flux(r, a, m, lam, deta=0.):
    """Flux of one face, erg/s/cm2, outside the last stable orbit. deta = extra efficiency from a stressed inner edge
    (the constant of integration in Page and Thorne; idea of Agol & Krolik 2000), so that light = (eta + deta) Mdot c^2."""
    r = np.asarray(r, float); md = lam * U.EDD * m / (D.efficiency(a) + deta); x = np.maximum(r, float(RY.isco(a)) * 1.0000001)
    return md / (4 * np.pi * r * U.rg(m)**2) * (D.shape(r, a) + (_torque_raw(x, a) / torque_norm(a) * deta if deta else 0))


BANDS = {'xray': (.5e3, 1e4), 'uv': (5., 13.), 'nir': (.5, 1.2), 'mm': (6e-4, 1.2e-3)}  # eV


def onscreen(xyz):
    """Linear screen colour. Light redder than the screen's own red corner (black bodies under about 1900 K) is brought to its edge at the same hue and lightness (Oklab), not towards grey."""
    from develop import _M1, _M2
    c = np.asarray(xyz) @ U.XYZ_RGB.T; k = np.maximum(np.asarray(xyz)[:, 1:2], 1e-300); q = np.cbrt(c / k @ _M1.T) @ _M2.T; i1, i2 = np.linalg.inv(_M1).T, np.linalg.inv(_M2).T; back = lambda s: (np.concatenate([q[:, :1], q[:, 1:] * s], 1) @ i2)**3 @ i1; lo, hi = np.zeros((len(q), 1)), np.ones((len(q), 1)); out = c.min(1, keepdims=True) < 0
    for _ in range(30): m = (lo + hi) / 2; ok = back(m).min(1, keepdims=True) >= 0; lo, hi = np.where(ok, m, lo), np.where(ok, hi, m)
    return np.maximum(np.where(out, back(lo) * k, c), 0)


def channel(kind):
    """ln of the three-channel brightness of a blackbody against ln T. 'eye': cd/m2 in linear Rec.709. Others: mean I_nu
    in three equal log parts of the band, softest first. 'total': all light."""
    t = np.exp(np.linspace(LT0, LT1, 2048))
    if kind == 'xeye': c = onscreen(U.blackbody_xyz(np.maximum(t / 1000, 300.))) * np.exp(np.minimum(t / 3e5 - 1, 0) * 40)[:, None]     # X-rays for the eye: every photon's energy divided by 1000, so 1.8 to 3.1 keV fills the visible range
    elif kind == 'eye': c = onscreen(U.blackbody_xyz(t))
    elif kind == 'total': c = np.repeat((U.SIGMA * t**4 / np.pi)[:, None], 3, 1)
    else:
        e = np.geomspace(*BANDS[kind], 25); b = U.planck_nu(e[None] * U.KEV / 1e3 / U.H, t[:, None]); c = np.stack([b[:, k * 8:k * 8 + 9].mean(1) for k in range(3)], 1)
    return np.log(np.maximum(c, 1e-200))


def leaves(t0):
    """Light leaving one face of a layer of depth t0 to its middle, over pi, for a source of 1 and for a source t (1 - t/2 t0), t the depth from the nearer face
    (at most 6, as in the march). Exact in angle and depth; used to make light out equal heat in at every depth."""
    x, w = np.polynomial.legendre.leggauss(24); mu = (x + 1) / 2; o = []; g = np.geomspace(1e-4, 1e4, 200)
    for q in g:
        t = np.concatenate([[0], np.geomspace(1e-5 * min(q, 1), min(q, 40.), 400)]); far = 2 * q - t; k = np.minimum(t, 6.); b = k * (1 - .5 * k / q); f0 = f1 = 0.
        for m, a in zip(mu, mu * w): e = np.exp(-t / m) + np.exp(-far / m); f0 += a * trap(e, t) / m; f1 += a * trap(e * b, t) / m
        o.append((f0, f1))
    o = np.array(o); return [np.interp(np.log(t0), np.log(g), o[:, k]) for k in (0, 1)]


def opacity(d, band):
    """[radius] a, b: opacity in this band over the grey one is a + b D, D the density over that of the smooth mid-plane. a: free electrons, b: free-free absorption
    of hydrogen (Rybicki & Lightman 5.18), with the share of free electrons from Saha at the mid-plane. The grey depth of the record counts as 0.34 cm2/g and stands for
    visible and near infrared light, where H- and lines rule at these temperatures. MISSING: lines and photoelectric absorption (soft X-rays of neutral gas), dust."""
    o = np.ones(len(d.lr)); z = 0 * o
    if band not in ('xray', 'xeye', 'uv', 'nir', 'mm'): return o, z
    import march as X
    T = d.T * (.57 + 1.14 * d.R[:, 7] + .43 * np.minimum(d.tau, 6))**.25; grey = d.tau / (d.H * U.rg(d.m) * np.array([X.column(0., s) for s in d.R[:, 5]])); n = np.maximum(grey / .34 / 1.6735e-24, 1e-3)
    q = 2.4146e15 * T**1.5 * np.exp(-157800 / T) / n; x = 2 / (1 + np.sqrt(1 + 4 / np.maximum(q, 1e-30))); e0, e1 = BANDS['xray' if band == 'xeye' else band]; nu = math.sqrt(e0 * e1) * U.KEV / 1e3 / U.H
    g = np.maximum(9.77 * (1 + .13 * np.log10(T**1.5 / nu)), 1); ff = 3.7e8 / np.sqrt(T) * (n * x)**2 / nu**3 * -np.expm1(-4.799e-11 * nu / T) * g; es = 6.652e-25 * n * x
    return (o if band == 'nir' else es / grey), ff / grey


class Disc:
    def __init__(s, m=1e10, lam=.03, a=.7, rout=140., h=None, flare=.1, skin=(.05, .34), tau=3000., deta=.008, limb=.6, life=.8, sig=(.12, .95), sig_t=.17,
                 octaves=8, cells=5, slope=.62, warp=.45, seed=0, ridge=.45, irr=.45, taper=.6, wisps=.55, fold=.35, born=1.8, rough=.55, hump=.13, haze=2e-4, rim=.9, tear=.4, tall=3., crisp=.12, hin=1., wind=0., loss=0., rloss=12., gap=0., soft=14., thin=1., floor=0., lean=0., wide=1., ease=0., large=1., spread=0., sink=0., balance=True):
        """balance: lumps hide part of their own light, so lumpy gas must be hotter to lose its heat; measured ring by ring and given back as temperature.
        loss: a wind takes gas off on the way in, so the inflow outside rloss is lam (r/rloss)^loss and T falls as r^-(3-loss)/4, not r^-3/4.
        gap: opacity left, as a share, where gas is too cool for free electrons and too hot for dust (0: opacity does not follow temperature).
        lean: how far the sheets of the pattern lean, radius over height.
        floor: share of the gas that is spread evenly between the lumps, so that lanes are darker streaks and not holes.
        spread: the disc has no cut edge: beyond 10 GM/c^2 its column follows a viscous disc that spreads, r^-.25 exp(-(r/spread)^1.75) (Lynden-Bell & Pringle 1974). rout is then only where the code stops looking.
        sink: radius by which the disc has sunk to a third of its height; 0: rout.
        limb: darkening towards the edge of a deep layer, .6 for grey gas; 0 only for tests with one temperature in depth.
        large: strength of the lumps of the first size (`cells`) against the slope's law. With .5, most lumps are half that size and a few are of it.
        ease: smallest size of a lump over the local height. Hot gas closes narrower gaps by its own pressure, so gaps get a soft side.
        soft: how fast gas thins past the start of the rim, e^(-soft (1-x)^2); small is a long soft end.
        thin: column falls as r^-thin outside 20 GM/c^2; a disc 1e5 GM/c^2 wide needs about .25 to stay opaque to its edge, as real ones are.
        sig_t: spread of ln T, one number or (inside 10, outside 40 GM/c^2)."""
        if h is None: h = .095 * (max(lam, .003) / .01)**.3       # photosphere height over radius 0.11 at 1% of Eddington, 0.19 at 3%, 0.55 at 100% (Schnittman 2013), a slow law through them
        s.m, s.lam, s.a, s.rout, s.wind = m, lam, a, rout, wind; ri = s.ri = float(RY.isco(a)); s.rh = 1 + math.sqrt(1 - a * a)
        s.lr0, s.lr1 = math.log(s.rh * 1.005), math.log(rout * 1.6); lr = s.lr = np.linspace(s.lr0, s.lr1, NR); r = np.exp(lr)
        t = (np.maximum(flux(np.maximum(r, ri * 1.000001), a, m, lam, deta), 1e-300) / U.SIGMA)**.25
        if deta: t = np.where(r < ri, np.interp(ri * 1.001, r, t) * (r / ri)**.5, t)   # nearly flat inside (Zhu et al. 2012). APPROXIMATE
        t = s.T = t * (1 + (r / rloss)**4)**(loss / 16)
        st = sig_t if np.ndim(sig_t) == 0 else sig_t[0] + (sig_t[1] - sig_t[0]) * np.clip(np.log(r / 10) / math.log(4), 0, 1)
        hr = h * (np.maximum(r, ri) / 20)**flare; hr = np.where(r < ri, hr * (r / ri)**.5, hr); sunk = np.clip((r / (sink or rout) - .25) / .9, 0, 1); H = s.H = hr * r * hin * (1 - .72 * sunk * sunk * (3 - 2 * sunk))
        # column: slow drift outside, stretched by the fall itself inside, so mass flows in at one rate
        tau_r = tau * (np.maximum(r, ri) / 20)**np.where(r > 20, -thin, -.25) * (1 - .7 * np.exp(-np.clip((r - ri) / ri, 0, None) / .35))
        if spread: q = np.maximum(r, 10); left = np.exp((10 / spread)**1.75 - (q / spread)**1.75); tau_r = tau_r * np.where(r > 20, (r / 20)**(thin - .25), 1) * left; t = s.T = t * left**.25      # heat made on each face is (9/8) nu Sigma Omega^2 (Lynden-Bell & Pringle 1974; Pringle 1981); with nu as r^.25 the spreading disc has nu Sigma = steady value x exp(-(r/spread)^1.75), so T^4 falls by the same share as the column
        tri = np.interp(ri, r, tau_r); fall = 2 * lam / (D.efficiency(a) + deta)     # mass flow: electron-scattering depth = 2 (lam/eta) / (r u^r), DERIVED. At low rates the falling gas is clear
        ur = np.array([max(-G.velocity(q, 0., a, ri, 0., 0., 0.)[1], 0.) if q < ri else 0. for q in r])
        tau_r = np.where(r < ri, fall / (r * ur + fall / tri), tau_r)
        edge = 1 / (1 + np.exp(np.clip((r - rout * 1.25) / (taper * rout) * 4, -50, 50))); s.tau = tau_r * edge * np.clip((1.5 * rout - r) / (.35 * rout), 0, 1)**2     # nothing left at 1.5 rout, where the march ends: it stood there as a wall
        k = np.clip((r - 2.5 * ri) / (.9 * rout), 0, 1); sk = skin[0] + (skin[1] - skin[0]) * k * k * (3 - 2 * k)
        s.Z = H; H = s.H = H / (1 + sk * np.log(np.maximum(.24 * sk * s.tau, 1)))   # Z: where a smooth disc turns opaque; H: where its dense body ends
        s.R = np.stack([np.log(t), np.log(H), np.log(np.maximum(s.tau, 1e-12)), np.where(r < ri, .7, 1.) * sig[1], np.full(NR, st) if np.ndim(st) == 0 else st, sk], 1)
        s.F = np.array([a, life, cells, octaves, slope, warp, .06, tall, ridge, seed, sig[0], irr, wisps, fold, born, rough, hump, haze, math.log(rout), rim, tear, crisp, 0, 99, gap, soft, 0, 0, floor, lean, wide, ease * float(np.interp(math.log(max(.6 * rout, ri)), lr, s.H / r)), large, limb], float); s.F[26:28] = SW.mass_norm(s.F)
        # column 6: what keeps the mean of T^4. Column 7: T^4 added, over Teff^4, because thin gas radiates badly and must be hotter to lose the heat made in it (Hubeny 1990);
        # the depth before the rim taper; gas that falls inside the last stable orbit makes no heat and loses the excess over a tenth of that radius (a choice)
        t0 = np.maximum(tau_r, 1e-4); ex = 1 / (4 * t0); ex = np.where(r < ri, np.interp(ri * 1.001, r, ex) * np.exp(-np.clip((ri - r) / (.1 * ri), 0, 50)), ex)
        s.R = np.column_stack([s.R, SW.heat_norm(s.F, s.R[:, 4]), ex, *leaves(t0)])
        if balance and sig[1] > 0: s.settle()

    def settle(s):
        import rings as RG
        q = np.geomspace(s.ri * 1.15, max(.65 * s.rout, 1.5 * s.ri), 7); L = RG.over_law(s, 6, q); c = np.polyfit(np.log(q), np.log(L), 2); s.kept = np.exp(np.polyval(c, np.clip(s.lr, math.log(q[0]), math.log(q[-1])))); s.R[:, 8:10] *= s.kept[:, None]


def self_light(d, C, nr=22, na=14, nd=40, rmin=6., rmax=None):
    """Light of the inner disc falling on places above the outer disc: table [ln r, |cos theta|/0.8] -> ln W, ln T_c, ln T_h^4, meaning a mean
    intensity (over the whole sky) W B(T_c) in this band, and sigma T_h^4/pi of all light, which is what heats. Traced along bent rays from each place to the smooth thin disc, own neighbourhood left out."""
    import rays as RR
    r1 = rmax or d.rout * 1.5; rs = np.geomspace(rmin, r1, nr); mu = np.linspace(0, .8, na); out = np.zeros((nr, na, 3)); lt = np.linspace(LT0, LT1, 2048)
    lum = np.exp(C) @ np.array([.2126, .7152, .0722]); a = d.a
    for i, r in enumerate(rs):
        for j, c in enumerate(mu):
            th = math.acos(max(c, .02)); ps = math.asin(min(12 * 1.6 / r, 1.)) if r > 20 else math.pi  # cone towards the hole
            u = (np.arange(nd) + .5) / nd; ca = 1 - (1 - math.cos(ps)) * u; ph = (np.arange(nd) + .5) / nd * 2 * np.pi; CA, PH = np.meshgrid(ca, ph); SA = np.sqrt(1 - CA**2)
            cam = RR.camera_local(np.stack([-CA, SA * np.cos(PH), SA * np.sin(PH)], -1).reshape(-1, 3), r, th, a); ry, st = D.trace(cam, a, 24, None, d.rout, 1)
            hit = st['hit'][0] & (st['R'][0] < .5 * r); g = st['g'][0][hit]; T = np.interp(st['R'][0][hit], np.exp(d.lr), d.T)
            x = np.log(np.maximum(g * T, 1)); L = np.interp(x, lt, lum)
            if L.sum() <= 0: out[i, j] = -60, 8, -60; continue
            tc = (L * x).sum() / L.sum(); mean = L.sum() / CA.size * (1 - math.cos(ps)) / 2; out[i, j] = math.log(mean / np.interp(tc, lt, lum)), tc, math.log(np.exp(4 * x).sum() / CA.size * (1 - math.cos(ps)) / 2)
    return out, math.log(rmin), math.log(r1)
