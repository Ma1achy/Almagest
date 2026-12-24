"""Draw the picture sheets: python3 sheets.py OUTDIR [name ...]. Each function is one sheet."""
import os, sys
import numpy as np
from PIL import ImageDraw
from units import *
import rays as R, disc as D, hotflow as H, neutron as N, pulsar as P, pbh as B, binary as X, transients as T, agn as A, population as Q, lenses as L
from draw import *

W, HH = 1200, 675


def screen_dirs(w, h, fov):
    y, x = np.mgrid[0:h, 0:w]; f = w / 2 / np.tan(np.radians(fov) / 2); d = np.stack([-np.ones((h, w)), -(h / 2 - (y + .5)) / f, ((x + .5) - w / 2) / f], -1); return d / np.linalg.norm(d, axis=-1, keepdims=True), f


def value_noise(x, y, seed, wrap=0):
    ix, iy = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64); fx, fy = x - ix, y - iy; fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    def h(a, b):
        if wrap: b = b % wrap
        n = (a * 374761393 + b * 668265263 + seed * 144665) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff) / 65535
    return (h(ix, iy) * (1 - fx) + h(ix + 1, iy) * fx) * (1 - fy) + (h(ix, iy + 1) * (1 - fx) + h(ix + 1, iy + 1) * fx) * fy


# --- a quiet hole in front of a star field -----------------------------------------------------------
def star_field(n=60000, seed=3):
    g = np.random.default_rng(seed); m = g.random(n) < .6; z = np.where(m, g.laplace(0, .12, n), g.uniform(-1, 1, n)); z = np.clip(z, -1, 1); p = g.random(n) * 2 * np.pi; s = np.sqrt(1 - z * z)
    v = np.stack([s * np.cos(p), s * np.sin(p), z], -1); t = np.array([[1, 0, 0], [0, .5, -.866], [0, .866, .5]]); return v @ t.T, 10**(g.exponential(.62, n)) * 1e-3, 10**np.clip(g.normal(3.75, .13, n), 3.45, 4.5), t


def band_light(d, t):
    b = d @ t; z, p = b[..., 2], np.arctan2(b[..., 1], b[..., 0]); q = (p / (2 * np.pi) + .5); o = 0
    for k, a in ((24, .5), (48, .3), (96, .2)): o = o + a * value_noise(z * k * .8, q * k * 2, k, 2 * k)
    dust = np.clip((o - .52) * 5, 0, 1) * np.exp(-(z / .10)**2); return (np.exp(-np.abs(z) / .13) * (1 - .85 * dust) + .02)**1.3


def quiet():
    v, f, tk, rot = star_field(); out = []
    for d, fov, name in ((10., 90, 'Near: 10 r_g'), (60., 60, 'Middle: 60 r_g'), (6000., 12, 'Far: 6000 r_g, 12 degree field')):
        w, h = W, HH; dirs, foc = screen_dirs(w, h, fov); st = L.StarTable(d); th = np.arccos(np.clip(-dirs[..., 0], -1, 1)); hole = st.theta.min(); off = np.interp(th, st.theta, st.off); chi = np.arctan2(dirs[..., 1], dirs[..., 2])
        sky = np.stack([-np.cos(off), np.sin(off) * np.sin(chi), np.sin(off) * np.cos(chi)], -1); shift = 1 / np.sqrt(1 - 2 / d)
        # light I/nu^3 is kept along the ray: a warm band, blue-shifted by the hovering camera, seen through T -> shift*T
        img = (blackbody_xyz(np.array(4800. * shift)) / blackbody_xyz(np.array(4800.))[1])[None, None] * band_light(sky, rot)[..., None] * (th > hole)[..., None] * .05
        beta = np.arccos(np.clip(-v[:, 0], -1, 1)); c = np.arctan2(v[:, 1], v[:, 2]); buf = np.zeros((h * w, 3)); col = blackbody_xyz(tk * shift) / blackbody_xyz(tk)[:, 1:2]
        for t, mu in st.images(beta, 2):
            ok = np.isfinite(t) & (np.abs(t) < 1.3) & np.isfinite(mu); X_ = foc * np.tan(t[ok]) * np.cos(c[ok]) + w / 2; Y_ = h / 2 + foc * np.tan(t[ok]) * np.sin(c[ok]); fl = f[ok] * np.minimum(mu[ok], 400)
            for dx in range(-3, 4):
                for dy in range(-3, 4):
                    ix, iy = np.floor(X_).astype(int) + dx, np.floor(Y_).astype(int) + dy; k = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h); g = np.exp(-((ix + .5 - X_)**2 + (iy + .5 - Y_)**2) / 1.1) / 3.46
                    np.add.at(buf, (iy[k] * w + ix[k]), (fl * g)[k][:, None] * col[ok][k] * 60)
        out.append(caption(tone(img + buf.reshape(h, w, 3), .55, .06), name + ', no gas, no spin', 'Stars are exact points (two images each); the band is looked up along the bent ray. Einstein ring %.1f deg, shadow radius %.2f deg.' % (np.degrees(np.interp(0, st.off, st.theta)), np.degrees(hole))))
    return stack(out)


# --- thin disc in true colour -----------------------------------------------------------------------
def streaks(r, p, a, t=0.):
    """Patches that shear with the orbit and are reborn, evaluated at any t: two overlapping lives of 6 orbits."""
    om = D.omega(r, a); o = 0; w = 0
    for k in (0, 1):
        life = 2 * np.pi * 6 / om; x = t / life + .5 * k + .37 * np.log(r); n = np.floor(x); age = (x - n); q = p - om * (age - .5) * life * .35
        for m, s in ((8, .6), (16, .4)): o = o + np.sin(np.pi * age)**2 * s * value_noise(np.log(r) * m * 1.6, (q / (2 * np.pi)) % 1 * m, 7 + k, m)
        w = w + np.sin(np.pi * age)**2
    return o / w


def disc_view(cam_or, a, m, lam, N_=26, rmax=400., mode='eye'):
    r, st = D.trace(cam_or, a, N_, rmax=rmax); xyz = np.zeros((r.u.size, 3)); clear = np.ones(r.u.size)
    for k in range(3):
        hit = st['hit'][k]; rr = np.where(hit, st['R'][k], 50.); t = D.t_eff(rr, a, m, lam); n = 1 + .5 * (streaks(rr, st['P'][k], a) - .5)
        f = D.colour_correction(t)
        if mode == 'eye': c = blackbody_xyz(st['g'][k] * f * t * n) / f[:, None]**4
        elif mode == 'film': c = blackbody_xyz(np.full(rr.shape, 4500.)) * (t[:, None] / t.max())**4
        else: c = np.array([.95, 1, 1.09]) * ((st['g'][k] * t)**4)[:, None]
        xyz += np.where(hit[:, None], c, 0) * clear[:, None]; clear = np.where(hit, 0, clear)
    return xyz, r


def disc():
    a, m, lam, i = .7, 1e8, .1, np.radians(80); out = []; w, h = W, HH
    for d, fov, rm, nm, gl in ((28., 75, 60., 'Near: camera 28 r_g away', .04), (150., 50, 300., 'Middle: 150 r_g', .05), (2500., 40, 900., 'Far: 2500 r_g', .06)):
        dirs, _ = screen_dirs(w, h, fov); xyz, r = disc_view(R.camera_local(dirs.reshape(-1, 3), d, i, a), a, m, lam, rmax=rm); q = xyz.reshape(h, w, 3); white = np.percentile(q[..., 1][q[..., 1] > 0], 70)
        out.append(caption(tone(q, white, gl), nm + ', eye colour', '1e8 solar masses, spin 0.7, 10%% of the Eddington light, seen 10 deg above the disc (dark plate edge at %g r_g). Mean %.0f ray steps.' % (rm, r.steps.mean())))
    y, x = np.mgrid[0:h, 0:w]; px = 60 / w; cam = R.camera_infinity(((x + .5) - w / 2).ravel() * px, (h / 2 - (y + .5)).ravel() * px, i, a)
    for mode, nm, s in (('eye', 'Same disc, eye colour', 'In visible light the bright side beats the dim side by only a few times.'), ('bol', 'Same disc, total light', 'Weighted by g^4: right for a bolometer, wrong for an eye. Many renderers show this.'), ('film', 'Same disc, film style', '4500 K everywhere and no Doppler shift. Not physical.')):
        q = disc_view(cam, a, m, lam, rmax=60., mode=mode)[0].reshape(h, w, 3); out.append(caption(tone(q, np.percentile(q[..., 1][q[..., 1] > 0], 75), .04), nm, s))
    return stack(out)


# --- hot flow ---------------------------------------------------------------------------------------
def hotflow():
    n = 480; m, d = 4.3e6, 8.28e3 * PC; fr = np.array([86e9, 230e9, 1.4e14]); half = 14.; y, x = np.mgrid[0:n, 0:n]; px = 2 * half / n; X_, Y_ = ((x + .5) * px - half).ravel(), (half - (y + .5) * px).ravel(); cam = R.camera_infinity(X_, Y_, np.radians(30), .9)
    n0 = 2.6e6
    f = H.Flow(X_.size, cam['lam'], .9, 1., H.riaf(fr, n0), m, sub=2, nchan=3); R.Rays(cam, .9, 34).run(f); I = f.I.reshape(n, n, 3); fl = I.sum((0, 1)) * (px * rg(m) / d)**2 / 1e-23; uas = px * rg(m) / d * 206265e6
    big = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((1000, 1000), Image.BICUBIC)).clip(0); q = I[..., 1]; s = 20 / 2.355 / uas; k = np.fft.fftfreq(2 * n); G2 = np.exp(-2 * (np.pi * s)**2 * (k[:, None]**2 + k[None]**2)); bl = np.fft.ifft2(np.fft.fft2(q, (2 * n, 2 * n)) * G2).real[:n, :n]
    out = [caption(ramp(big(I[..., 0] / I[..., 0].max()), 'orange'), '86 GHz', 'Partly opaque: the flow begins to fill in the ring. %.2f Jy.' % fl[0]), caption(ramp(big(q / q.max())**.8, 'orange'), '230 GHz', 'More transparent: photon ring and shadow. %.2f Jy.' % fl[1]),
           caption(ramp(big(bl / bl.max()), 'orange'), '230 GHz through a 20 microarcsecond beam', 'What an Earth-sized array can show of the same model.'), caption(ramp(big(I[..., 2] / I[..., 2].max())**.8, 'violet'), '2.2 micron', 'Thermal electrons only, so far fainter than observed: %.1e Jy.' % fl[2])]
    print('hot flow Jy', fl); return stack(out, 2)


# --- neutron star -----------------------------------------------------------------------------------
def neutron():
    s = N.Star(1.4, 12., 10.); flat = N.Star(1e-6, 12., 10.); caps = [(np.radians(70), 0, .32, 1.7e6), (np.radians(110), np.pi, .32, 1.7e6)]; base = N.dipole_temperature(1e6, np.radians(70), 0, .35); t = N.spots_map(base, caps, .03); out = []; n = 1000
    def xray(e, tmax): f = e['g'] * e['t']; b = planck_nu(.6 * KEV / H_, f) * e['beam']; return (b / planck_nu(.6 * KEV / H_, tmax))**.45
    H_ = 6.62607015e-27
    for st, nm, sub in ((flat, 'Without gravity', 'The far cap is hidden. 50% of the surface is seen.'), (s, 'With gravity (1.4 solar masses, 12 km)', '%.0f%% of the surface is seen, the disc looks %.0f%% wider, and the far cap comes round the edge.' % (100 * s.visible_fraction(), 100 * (1 / s.red - 1)))):
        e = st.image(n, 1.45, np.radians(80), t, .2, N.atmosphere_beam, st is s); out.append(caption(ramp(xray(e, 1.7e6 * .82), 'blue'), nm + ', 0.6 keV X-rays', sub))
    e = s.image(n, 1.45, np.radians(80), t, .2, N.atmosphere_beam); q = blackbody_xyz(e['g'] * e['t']) * e['beam'][..., None]; out.append(caption(tone(q, np.percentile(q[q[..., 1] > 0][:, 1], 60) * 1.2, .05), 'The same star by eye', 'At a million kelvin every part is the same blue-white, and brightness follows T, not T^4: caps are mild.'))
    f = N.Star(1.4, 12., 1 / 600.); e = f.image(n, 1.45, np.pi / 2, lambda a, b: 1.2e6 + 0 * a, 0, N.atmosphere_beam); out.append(caption(ramp(xray(e, 1.2e6), 'violet'), 'A uniform star turning 600 times a second', 'Doppler shift alone brightens the approaching (left) side. 0.6 keV X-rays.')); return stack(out, 2)


# --- pulsars ----------------------------------------------------------------------------------------
def pulsar():
    al, per = np.radians(60), .0334; m = P.caustic_map(al, per); m = m + m[::-1][:, ::-1] * 0; nz, npx = m.shape; z = np.arccos(np.linspace(-1, 1, nz)); view = np.radians(62); cz = np.cos(view); row = int((cz + 1) / 2 * nz)
    img = np.asarray(Image.fromarray(np.roll(m, npx // 4, 1)[::-1].astype(np.float32)).resize((W, 560), Image.BICUBIC)).clip(0); v = (img / np.percentile(img, 99.7))**.6; pic = ramp(v, 'violet'); d = ImageDraw.Draw(pic); y = (1 - cz) / 2 * 560; d.line([0, y, W, y], fill='#efefef'); d.text((10, y - 24), 'our line of sight, 62 deg from the spin axis', fill=INK, font=font(15)); d.text((10, 535), 'one turn, left to right; pole to pole, top to bottom', fill=INK, font=font(15))
    ph = np.arange(npx) / npx; gam = np.roll(m[row - 3:row + 4].mean(0), npx // 4); gam = np.convolve(np.tile(gam, 3), np.ones(5) / 5, 'same')[npx:2 * npx]; x = ph - .25; rad = P.cone_profile(x, al, view, P.radio_beam(per)) + P.cone_profile(x + .5, np.pi - al, view, P.radio_beam(per))
    s = N.Star(1.4, 12., per); cap = max(N.polar_cap(1.2e6, per), .05); _, th = s.pulse(view, [(al, 0, cap, .2), (np.pi - al, np.pi, cap, .2)], [1.], npx); th = np.roll(th[0], npx // 4)
    out = [caption(pic, 'Gamma rays over the whole sky of a 33 ms pulsar', 'Photons thrown forward along the last open field lines, with aberration and flight time. The bright folds are caustics; each line of sight gets its own light curve.'),
           chart('One line of sight, three bands', 'The same star: radio from the cone over the pole, gamma rays from the outer field, heat from the polar caps with bent light.', 'phase (0 = magnetic pole)', 'share of peak', [('gamma', x, gam / gam.max()), ('radio', x, rad / rad.max()), ('hot caps, 1 keV', x, th / th.max())], (-.25, .75), (0, 1.08))]
    q = np.arange(512) / 512; e = P.Exposure(P.crab_optical(q)); out.append(chart('A Crab-like optical pulse', 'Closed-form shape: peaks 0.40 of a turn apart, bridge, floor at 1.2% of the peak.', 'phase', 'flux / peak', [('', np.linspace(-.3, 1.2, 2000), np.interp(np.linspace(-.3, 1.2, 2000) % 1, np.append(q, 1), np.append(e.f, e.f[0])))], (-.3, 1.2), (0, 1.1)))
    t = np.arange(120) / 60; f = 29.95; out.append(chart('The same pulsar at 60 frames a second', '29.95 turns a second is almost half the frame rate. Point samples and even exact exposures jump on every frame. Fading fast rates to the mean does not.', 'time (s)', 'flux / mean', [('one sample a frame', t, np.interp(f * t % 1, np.append(q, 1), np.append(e.f, e.f[0])) / e.mean), ('exact exposure', t, e.box(f * t, f / 60) / e.mean), ('shown', t, P.display_flux(e, f, t) / e.mean)], (0, 2), (0, 9)))
    r = np.geomspace(.02, 10, 400); out.append(chart('What is left of the pulse after exposure', 'Peak-to-peak swing over the mean for an exactly averaged 1/60 s frame, and after the fade that starts at 3 Hz.', 'turns per second', 'swing / mean', [('exact exposure', r * 10, [np.ptp(e.box(q, k * 10 / 60)) / e.mean for k in r]), ('shown', r * 10, [np.ptp(P.display_flux(e, k * 10, q / (k * 10))) / e.mean for k in r])], (.2, 100), (0, 9), xlog=True)); return stack(out)


def profiles():
    s = N.Star(1.4, 12., .005); out = []; x = np.arange(256) / 256
    for (i, t, nm) in ((90, 90, 'Both caps cross the front'), (60, 30, 'One cap always in view')):
        L_ = []
        for lab, st in (('bent light', N.Star(1.4, 12., 10.)), ('no gravity', N.Star(1e-6, 12., 10.)), ('bent light, 5 ms spin', s)):
            f = st.pulse(np.radians(i), [(np.radians(t), 0, .15, .2), (np.radians(180 - t), np.pi, .15, .2)], [1.], 256, N.atmosphere_beam)[1][0]; L_.append((lab, np.append(x, x + 1), np.tile(f / f.mean(), 2)))
        out.append(chart('Hot-cap pulse: ' + nm.lower(), 'Observer %d deg and cap %d deg from the spin axis, 1 keV, two equal opposite caps, hydrogen-like beaming.' % (i, t), 'phase', 'flux / mean', L_, (0, 2), (0, 2.6)))
    b = np.linspace(0, 1, 400); st = N.Star(1.4, 6 * rg(1.4) / 1e5, 1); p = np.radians(np.linspace(1, 118, 300)); out.append(chart('How far round can we see?', 'Emission angle against angle from the sub-observer point for R = 3 Schwarzschild radii. Past 90 deg flat space shows nothing.', 'angle round the star (deg)', 'angle to the surface normal (deg)', [('exact', np.degrees(p), np.degrees(st.alpha_of(p))), ('cosine rule', np.degrees(p), np.degrees(st.beloborodov(p))), ('flat space', np.degrees(p), np.where(p < np.pi / 2, np.degrees(p), np.nan))], (0, 120), (0, 95), dash=('cosine rule',))); return stack(out)


def bowshock():
    """H-alpha from a momentum-balance shock: the light of a thin sheet, integrated along each pixel."""
    out = []
    e, n, v = 1e34, .3, 500.; r0 = P.standoff(e, n, v)
    for half, i, nm in ((3., 75., 'Near'), (14., 55., 'Middle'), (90., 65., 'Far')):
        w, h = W, HH; inc = np.radians(i); N_ = 12000000; j = np.arange(N_) + .5; th = np.pi * .985 * ((j * .7548776662466927) % 1)**.8; r = P.wilkin(th); dr = (P.wilkin(th + 1e-3) - r) / 1e-3; f = (j * .5698402909980532) % 1 * 2 * np.pi
        f = f + np.random.default_rng(4).normal(0, .02, N_)
        jac = np.pi * .985 * .8 * (th / np.pi / .985)**(-.25); area = r * np.sin(th) * np.sqrt(r * r + dr * dr) * jac; cosn = np.abs((r * np.cos(th) + dr * np.sin(th))) / np.sqrt(r * r + dr * dr)
        wob = 1 + .06 * np.cos(3 * np.log(r + .2) * 3 + .7 * np.sin(f)); X_, R_ = r * np.cos(th), r * np.sin(th) * wob; y, z = R_ * np.cos(f), R_ * np.sin(f); sx = X_ * np.sin(inc) + z * np.cos(inc); wt = area * cosn  # neutral atoms swept per area
        px = 2 * half / w; ix, iy = np.floor((-sx + half * .55) / px).astype(int), np.floor(y / px + h / 2).astype(int); k = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h); q = np.bincount(iy[k] * w + ix[k], wt[k], w * h).reshape(h, w)
        for _ in range(3): q[[0, -1]] = 0; q[:, [0, -1]] = 0; q = (np.roll(q, 1, 0) + 2 * q + np.roll(q, -1, 0)) / 4; q = (np.roll(q, 1, 1) + 2 * q + np.roll(q, -1, 1)) / 4
        c = np.array([1., .16, .12]); val = 1 - np.exp(-q / np.percentile(q[q > 0], 97)); im = Image.fromarray((srgb(val[..., None] * c) * 255).astype(np.uint8)); d = ImageDraw.Draw(im); a, b = half * .55 / px, h / 2; d.ellipse([a - 3, b - 3, a + 3, b + 3], fill='#cfe0ff'); bar = 10**np.floor(np.log10(half * r0 / PC)); L_ = bar * PC / r0 / px; d.line([30, h - 30, 30 + L_, h - 30], fill=INK, width=2); d.text((30, h - 54), '%g pc' % bar, fill=INK, font=font(15))
        out.append(caption(im, nm + ': H-alpha bow shock of a runaway pulsar', '1e34 erg/s, 500 km/s, 0.3 atoms/cm3: standoff %.4f pc. Thin sheet, brightest where seen edge-on.' % (r0 / PC)))
    return stack(out)


# --- interacting binaries ---------------------------------------------------------------------------
def scene(m1, m2, p_hr, mdot, r_in, l_x, t_star, inc, phase, fov_a, w, h, rd=None, hr=.05, stream_t=9000., centre=.45, spot=14000.):
    q = m2 / m1; a = X.separation(m1, m2, p_hr); inc, ph = np.radians(inc), 2 * np.pi * phase; k = np.array([np.sin(inc) * np.cos(ph), np.sin(inc) * np.sin(ph), np.cos(inc)]); rt = np.array([-np.sin(ph), np.cos(ph), 0]); up = np.cross(k, rt); rd = rd or X.tidal_radius(q)
    y, x = np.mgrid[0:h, 0:w]; px = fov_a / w; c = np.array([centre, 0, 0]); o = c + ((x + .5) - w / 2)[..., None] * px * rt + (h / 2 - (y + .5))[..., None] * px * up + 6 * k; d = np.broadcast_to(-k, o.shape); O, D_ = o.reshape(-1, 3), d.reshape(-1, 3); xyz = np.zeros((h * w, 3)); depth = np.full(h * w, np.inf)
    t = X.donor_surface(q, D_, O); on = np.isfinite(t); p = O[on] + t[on, None] * D_[on]; tt, n = X.donor_temperature(p, q, t_star, l_x, a, shield=hr); mu = np.abs(n @ k); xyz[on] = blackbody_xyz(tt) * (1 - .6 * (1 - mu))[:, None]; depth[on] = t[on]
    # disc: flared faces z = +-hr rd (r/rd)^(9/7) near the plane, and the rim
    rgrid = np.geomspace(r_in / a, rd, 500); T_ = X.disc_temperature(rgrid * a, m1, mdot, r_in, l_x, hr=hr); H_ = lambda r: hr * rd * (r / rd)**(9 / 7)
    s = np.sign(k[2]) or 1; td = (0 - O[:, 2]) / D_[:, 2]
    for _ in range(25): P_ = O + td[:, None] * D_; r = np.minimum(np.hypot(P_[:, 0], P_[:, 1]), rd * 1.3); td = td * .5 + .5 * (s * H_(r) - O[:, 2]) / D_[:, 2]
    P_ = O + td[:, None] * D_; r = np.hypot(P_[:, 0], P_[:, 1]); hit = (r < rd) & (r > r_in / a) & (td < depth); az = np.arctan2(P_[:, 1], P_[:, 0]); tm = np.interp(r, rgrid, T_) * (1 + .05 * (value_noise(np.log(np.maximum(r, 1e-6)) * 9, (az / 2 / np.pi - .8 * np.log(np.maximum(r, 1e-6))) % 1 * 12, 5, 12) - .5)); xyz[hit] = blackbody_xyz(tm[hit]) * (.4 + .6 * abs(k[2])); depth[hit] = td[hit]
    A_ = D_[:, 0]**2 + D_[:, 1]**2; B_ = (O * D_)[:, :2].sum(1); C_ = O[:, 0]**2 + O[:, 1]**2 - rd * rd; dq = B_ * B_ - A_ * C_; tr = (-B_ - np.sqrt(np.maximum(dq, 0))) / np.maximum(A_, 1e-9); P_ = O + tr[:, None] * D_; rim = (dq > 0) & (np.abs(P_[:, 2]) < H_(rd)) & (tr < depth); path = X.stream(q, rd * .98); e = path[-1]; a0 = np.arctan2(e[1], e[0]); az = (np.arctan2(P_[:, 1], P_[:, 0]) - a0 + np.pi) % (2 * np.pi) - np.pi
    tr4 = (T_[-1] * .9)**4 + spot**4 * np.exp(-np.where(az > 0, az / .35, -az / .06)); xyz[rim] = blackbody_xyz(tr4[rim]**.25) * .8; depth[rim] = tr[rim]
    pp = path[::max(1, len(path) // 500), :2]; S_ = np.column_stack([pp, 0 * pp[:, 0]]); sx, sy, sd = (S_ - c) @ rt, (S_ - c) @ up, 6 - (S_ - c) @ k; gl = np.zeros(h * w); col = np.zeros((h * w, 3)); wid = .010 + .012 * np.linspace(1, 0, len(S_)); ds = np.linalg.norm(np.gradient(np.column_stack([sx, sy]), axis=0), axis=1)
    for j in range(len(S_)):
        cx, cy, R_ = sx[j] / px + w / 2, h / 2 - sy[j] / px, 3 * wid[j] / px; x0, x1, y0, y1 = [int(np.clip(v_, 0, m_)) for v_, m_ in ((cx - R_, w), (cx + R_ + 1, w), (cy - R_, h), (cy + R_ + 1, h))]
        if x1 <= x0 or y1 <= y0: continue
        yy, xx = np.mgrid[y0:y1, x0:x1]; g = np.exp(-((xx + .5 - cx)**2 + (yy + .5 - cy)**2) * (px / wid[j])**2 / 2) * ds[j] / wid[j] / 2.5; id_ = (yy * w + xx); gl[id_] += g * (sd[j] < depth[id_])
    xyz += blackbody_xyz(np.array(stream_t))[None] * (1 - np.exp(-.15 * gl))[:, None]; r1 = np.hypot(((O - 0) @ rt), ((O - 0) @ up)); return xyz.reshape(h, w, 3), dict(a=a, q=q, rd=rd, T=T_, jet=None, c=c, k=k, rt=rt, up=up, px=px)


def add_jet(xyz, g, length, theta, level, colour=(.95, 1., 1.6)):
    h, w = xyz.shape[:2]; y, x = np.mgrid[0:h, 0:w]; u = ((x + .5) - w / 2) * g['px'] + g['c'] @ g['rt']; v = (h / 2 - (y + .5)) * g['px'] + g['c'] @ g['up']; sz = np.array([0, 0, 1.]) @ g['up']; z = v / sz; cth = g['k'][2]
    for s in (1, -1):
        zz = np.maximum(s * z, 1e-9); r = zz * theta + .006; f = np.exp(-(u / r)**2) * np.exp(-zz / length) * (z * s > .01) * (.05 / (zz + .05))**.8; b = A.boost(2., np.arccos(s * cth)); xyz = xyz + level * f[..., None] * b * np.array(colour)
    return xyz


def xrb():
    out = []; mdot = 2e17; lx = .1 * mdot * C * C
    # a black hole transient at the top of an outburst
    for fov, i, ph, nm in ((1.05, 72, .33, 'Near'), (2.4, 66, .28, 'Middle')):
        xyz, g = scene(8., .7, 8., mdot, 6 * rg(8.), lx, 4400., i, ph, fov, W, HH, centre=.12 if fov < 2 else .45, hr=.07); y = xyz[..., 1]; wh = np.percentile(y[y > 0], 80) * 1.3; wh0 = wh; out.append(caption(tone(xyz, wh, .05), nm + ': black hole transient in outburst (thermal state, no jet)', '8 + 0.7 solar masses, 8 h orbit, separation %.1f solar radii, X-rays %.0e erg/s. The X-rays heat the disc and the facing side of the star.' % (g['a'] / RSUN, lx)))
    xyz, g = scene(8., .7, 8., mdot * .02, 300 * rg(8.), lx * .01, 4400., 66, .28, 2.4, W, HH, hr=.05); y = xyz[..., 1]; wh = np.percentile(y[y > 0], 80) * 1.5; ratio = wh0 / wh; xyz = add_jet(xyz, g, .5, .05, wh * .5); out.append(caption(tone(xyz, wh, .05), 'The same system in the hard state', 'Inner disc gone, 100 times fainter in X-rays, compact jet on (jet light drawn at a chosen level: in visible light it is faint). Exposure is about %.0f times longer.' % ratio))
    e = np.geomspace(.01, 500, 300); L_ = []
    for s, lam, nm in ((True, .2, 'soft, 0.2 Eddington'), (False, .03, 'hard, 0.03 Eddington')): a, b = X.xrb_spectrum(e, 8., lam, s); L_.append((nm, e, a + b))
    out.append(chart('X-ray states of an 8 solar mass hole', 'Disc sum plus power law; each integrates to its share of the Eddington light.', 'photon energy (keV)', 'nu L_nu (erg/s)', L_, (.01, 500), (1e34, 1e39), xlog=True, ylog=True)); return stack(out)


def whitedwarf():
    out = []
    for fov, i, ph, md, nm, sub in ((1.0, 75, .36, 3e17, 'Near: dwarf nova in outburst', 'The dark dot is the star, cooler than the inner disc'), (2.3, 70, .30, 3e17, 'Middle: the same outburst', ''), (2.3, 70, .30, 3e15, 'Middle: quiescence', 'Bright spot and red star now show')):
        xyz, g = scene(.8, .16, 4., md, 7e8, 0., 3400., i, ph, fov, W, HH, centre=.1 if fov < 2 else .45, hr=.03, spot=12000.); a = g['a']; h, w = xyz.shape[:2]; y, x = np.mgrid[0:h, 0:w]; u = ((x + .5) - w / 2) * g['px'] + g['c'] @ g['rt']; v = (h / 2 - (y + .5)) * g['px'] + g['c'] @ g['up']; rr = np.hypot(u, v) * a / 7e8; wd = (rr < 1) & (v > -.0003); xyz[wd] = blackbody_xyz(np.array(16000. if md < 1e16 else 30000.)); yv = xyz[..., 1]; wh = np.percentile(yv[yv > 0], 88) * 1.3
        out.append(caption(tone(xyz, wh, .06), nm, '0.8 solar mass white dwarf + 0.16 solar mass star, 4 h orbit, %.2f solar radii apart, %.0e g/s. %s' % (a / RSUN, md, sub)))
    t = np.linspace(0, 160, 3000); out.append(chart('Dwarf nova light curve', 'Closed form, any time, no history: outbursts every 40 days.', 'days', 'magnitudes above quiescence', [('', t, X.dwarf_nova(t))], (0, 160), (0, 5)))
    t = np.geomspace(.1, 1000, 500); out.append(chart('Nova light curves', 'Peak from the decline rate, then t^-1.75 and t^-3.5. Plotted as minus magnitude, so up is brighter. Real scatter about 0.6 mag.', 'days after peak', '-M_V', [('fades 2 mag in %g d' % k, t, -T.nova_mv(t, k)) for k in (3., 15., 80.)], (.1, 1000), (-4, 10), xlog=True)); return stack(out)


# --- active nuclei ----------------------------------------------------------------------------------
def fbm(p, seed, octaves=3):
    """Value noise on 3D points (n, 3), used for clumps here only."""
    o = 0; a = .5
    for k in range(octaves):
        i = np.floor(p).astype(np.int64); f = p - i; f = f * f * (3 - 2 * f); v = 0
        for c in range(8):
            b = [(c >> j) & 1 for j in range(3)]; n = ((i[:, 0] + b[0]) * 374761393 + (i[:, 1] + b[1]) * 668265263 + (i[:, 2] + b[2]) * 2147483647 + (seed + k) * 144665) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
            v = v + (((n ^ (n >> 16)) & 0xffff) / 65535) * np.prod([f[:, j] if b[j] else 1 - f[:, j] for j in range(3)], 0)
        o = o + a * v; a *= .5; p = p * 2.03 + 11.3
    return o


def scaled(p, r):
    """Clumps whose size grows with radius: noise at two neighbouring powers of two, crossfaded."""
    l = np.log2(np.maximum(r, .5)) + 1; n = np.floor(l); f = l - n; f = f * f * (3 - 2 * f); a, b = [fbm(p * (4.2 / 2**(n + k))[:, None] + ((n + k) * 7.3)[:, None], 3) for k in (0, 1)]
    return .44 + ((a - .44) * (1 - f) + (b - .44) * f) / np.sqrt((1 - f)**2 + f * f)


def torus_view(inc, half, w=560, h=315, n=90):
    """Clumpy dust beyond the sublimation radius (length unit), lit by the nucleus: starlight-band scattering and 12 micron heat."""
    k = np.array([np.sin(inc), 0, np.cos(inc)]); up = np.array([-np.cos(inc), 0, np.sin(inc)]); y, x = np.mgrid[0:h, 0:w]; px = 2 * half / w; X_, Y_ = ((x + .5 - w / 2) * px).ravel(), ((h / 2 - y - .5) * px).ravel(); o = X_[:, None] * np.array([0, 1., 0]) + Y_[:, None] * up
    s_ = np.linspace(-1, 1, n) * min(half * 1.25, 22); ds = s_[1] - s_[0]; tau = np.zeros(w * h); vis = np.zeros(w * h); ir = np.zeros(w * h)
    for t in s_[::-1]:
        p = o + t * k; r = np.sqrt((p * p).sum(1)); R_ = np.hypot(p[:, 0], p[:, 1]); lat = np.arctan2(np.abs(p[:, 2]), R_); env = np.exp(-(lat / np.radians(38))**2) * (r > 1.05) * np.exp(-(r / 9.5)**4) / np.maximum(r, 1)**1.3; on = env > 2e-3
        c = np.zeros(w * h); c[on] = np.clip((scaled(p[on] * [1, 1, 1.5], r[on]) - .47) * 7, 0, 1.5); rho = 9 * env * c
        wind = .012 * np.exp(-((np.pi / 2 - lat) / .5)**2) / np.maximum(r, .3)**2 * (r > .3); lit = np.exp(-3.5 * env * r * .8) / np.maximum(r, .2)**2; td = 1500 * np.maximum(r, 1)**-.5; e = np.exp(-tau - .5 * rho * ds); vis += e * ds * (rho * .5 * lit * .05 + wind * .6); ir += np.exp(-.05 * tau) * ds * rho * planck_nu(2.5e13, td) / planck_nu(2.5e13, 1500.); tau += rho * ds
    f = lambda q: np.asarray(Image.fromarray(q.reshape(h, w).astype(np.float32)).resize((W, HH), Image.BICUBIC)).clip(0); return f(vis), f(ir), f(tau), px * w / W


def nucleus():
    out = []
    for i, half, nm in ((62, 4.5, 'Near'), (75, 16., 'Middle')):
        v, r, t, px = torus_view(np.radians(i), half); y, x = np.mgrid[0:HH, 0:W]; b = np.hypot(x - W / 2, y - HH / 2); clear = np.exp(-t[HH // 2, W // 2] * .5); core = np.exp(-(b / 2.2)**2) * 60 * clear; a = np.array([.95, 1., 1.25]); q = v[..., None] / np.percentile(v, 97) * a + core[..., None] * a; out.append(caption(tone(q, 1., .12), nm + ': dusty torus in visible light, %d deg from the axis' % i, 'Lengths in dust-edge radii (0.4 pc for 1e45 erg/s); picture %.0f wide. Clouds from noise, hidden or clear by chance along the line of sight.' % (2 * half)))
        if half > 5: out.append(caption(ramp((r / np.percentile(r, 99.8))**.5, 'orange'), nm + ': the same at 12 micron', 'Dust hides nothing here; heat falls outward as r^-1/2 in temperature.'))
    # jet, core to lobes, 1.4 GHz
    y, x = np.mgrid[0:HH, 0:W]; L_ = A.lobe_length(3e44, 4e7); px = 2.5 * L_ / W; u, z = (x - W / 2) * px, (HH / 2 - y) * px; c, s = np.cos(.45), np.sin(.45); a, b = u * c + z * s, -u * s + z * c; q = np.zeros((HH, W)); s_i = np.sin(np.radians(70))
    for sg in (1, -1):
        t = np.clip(sg * a / L_, 1e-6, 1); t2 = np.clip(sg * a / L_ / 1.05, 0, 1); wd = L_ * .19 * np.sqrt(np.clip(4 * t2**1.4 * (1 - t2), 0, None)) + 1e-3; pts = np.stack([a.ravel() / L_ * 9 + 40 * sg, b.ravel() / L_ * 9, 0 * a.ravel()], 1); nz = fbm(pts + .5 * fbm(pts * .7, 9)[:, None], 21, 4).reshape(HH, W); n2 = 1 - np.abs(2 * nz - .95); ch = np.sqrt(np.clip(1 - (b / wd)**2, 0, 1)); q += .35 * ch * (sg * a > 0) * (sg * a < L_ * 1.05) * (.1 + 1.1 * nz + .35 * n2**5 + .8 * t**2)
        jw = L_ * .004 + L_ * .02 * t; q += (sg * a > 0) * (sg * a < L_ * .97) * np.exp(-(b / jw)**2) * 1.6 * A.boost(2.5, np.radians(70) if sg > 0 else np.radians(110)) / A.boost(2.5, np.radians(70)) * (.4 + .6 * nz); q += 5 * np.exp(-((sg * a - L_ * .97)**2 + b * b) / (L_ * .018)**2)
    q += 6 * np.exp(-(a * a + b * b) / (px * 3)**2); im = ramp((q / 3.2)**.6, 'orange'); out.append(caption(im, 'Far: radio galaxy, jets to lobes', 'Jet power 3e44 erg/s for 40 million years gives %.0f kpc a side; the near jet is boosted, the far one is not.' % L_))
    nu = np.geomspace(1e11, 1e20, 400); L2 = [(nm, nu, A.sed(nu, m, l)[0]) for nm, m, l in (('1e7 Msun at 0.05', 1e7, .05), ('1e8 at 0.1', 1e8, .1), ('1e9 at 0.3', 1e9, .3))]; out.append(chart('Light of an unobscured nucleus', 'Disc, warm layer, hot corona and re-heated dust. The parts share the Eddington fraction.', 'frequency (Hz)', 'nu L_nu (erg/s)', L2, (1e11, 1e20), (1e41, 1e48), xlog=True, ylog=True))
    t = np.linspace(0, 3000, 3000); out.append(chart('Flicker of two nuclei', 'Damped random walk computed at any date from the seed alone: 256 cosines, no stored past.', 'days', 'magnitudes', [('1e7 Msun, 45 d memory', t, A.flicker(t, 45., .2, 1)), ('1e9 Msun, 260 d memory', t, A.flicker(t, 260., .2, 2))], (0, 3000), (-.8, .8))); return stack(out)


# --- explosions -------------------------------------------------------------------------------------
def swatches(title, sub, items):
    w, h = W, 330; q = np.zeros((h, w, 3)); y, x = np.mgrid[0:h, 0:w]; n = len(items); m = max(r for _, _, r in items)
    for i, (l, t, r) in enumerate(items): cx = (i + .5) * w / n; R_ = 8 + 92 * r / m; mu = np.sqrt(np.clip(1 - ((x - cx)**2 + (y - 140)**2) / R_**2, 0, 1)); c = blackbody_xyz(np.array(float(t))); q += (mu > 0)[..., None] * c / c[1] * (.4 + .6 * mu)[..., None]
    im = tone(q, .8); d = ImageDraw.Draw(im)
    for i, (l, t, r) in enumerate(items): s = '%s: %d K' % (l, round(t, -2)); d.text(((i + .5) * w / n - d.textlength(s, font=font(15)) / 2, 285), s, fill=INK, font=font(15))
    return caption(im, title, sub)


def explosions():
    out = []; d = np.array([.2, .5, 1., 2., 4.]); L_, T_, R_ = T.kilonova(d); out.append(swatches('Kilonova: colour and size, 5 hours to 4 days', 'Blackbody of the photosphere, sizes to scale, brightness reset for each. Largest here is %.0f AU in radius.' % (R_.max() / AU), [('%g d' % a, b, c) for a, b, c in zip(d, T_, R_)]))
    t = np.geomspace(.1, 20, 300); l = T.kilonova(t)[0]; out.append(chart('Kilonova light', 'Three-part shell model. The 2017 event was near 1e42 erg/s on day one and fell about as t^-0.95 from day 1 to 6.', 'days', 'erg/s', [('all parts', t, l), ('blue part', t, T.kilonova(t, ((.02, .27, .5),))[0]), ('red parts', t, T.kilonova(t, ((.047, .15, 3.), (.011, .14, 10.)))[0])], (.1, 20), (1e39, 1e43), xlog=True, ylog=True))
    t = np.geomspace(10, 3000, 500); out.append(chart('Tidal disruption: total light', 'Fallback of half a solar mass, softly capped near twice Eddington. Time from the disruption.', 'days', 'erg/s', [('%g million Msun' % m, t, np.maximum(T.tde(t, m)[1], 1)) for m in (.3, 3., 30.)], (10, 3000), (1e41, 1e46), xlog=True, ylog=True))
    t = np.linspace(-2, 45, 3000); out.append(chart('Gamma-ray burst: three seeds', 'Sums of fast-rise slow-decay pulses, each defined at any time from the seed.', 'seconds', 'flux (relative)', [('seed %d' % s, t, T.prompt(t, s)) for s in (3, 4, 5)], (-2, 45), (0, 12)))
    t = np.geomspace(1e-3, 100, 400); out.append(chart('Afterglow on the jet axis', 'Forward shock at 6.5 Gpc: X-ray, red light, radio. The bend near one day is the jet edge coming into view.', 'days', 'mJy', [(n, t, T.afterglow(f, t, d28=2.)) for n, f in (('2 keV', 4.8e17), ('red light', 4.7e14), ('10 GHz', 1e10))], (1e-3, 100), (1e-7, 1e2), xlog=True, ylog=True))
    t = np.concatenate([np.geomspace(1e-3, .2, 100), np.linspace(.201, 400, 6000)]); out.append(chart('Giant magnetar flare', 'A 0.2 s spike, then a trapped fireball that shrinks while the star turns once in 7.56 s.', 'seconds', 'erg/s', [('', t, np.maximum(P.giant_flare(t), 1e30))], (1e-2, 500), (1e39, 1e48), xlog=True, ylog=True)); return stack(out)


def primordial():
    """HYPOTHETICAL objects."""
    out = []; m = np.geomspace(1e13, 1e24, 300); vis = np.array([B.band_power(k) for k in m])
    out.append(chart('HYPOTHETICAL: light from primordial black holes', 'None has been found. Hawking power against mass. Below 1e15 g a hole would be gone or going; the visible part peaks near 1e22 g and is tiny.', 'mass (g)', 'erg/s', [('all particles', m, B.power(m)), ('direct photons', m, B.photon_power(m)), ('visible photons', m, np.maximum(vis, 1e-30))], (1e13, 1e24), (1e-10, 1e22), xlog=True, ylog=True))
    e = np.geomspace(1e-3, 1e4, 500); out.append(chart('HYPOTHETICAL: Hawking photon spectra', 'Solved from the wave equation. The low side falls as energy^4, far below a blackbody, so hot holes stay dark to the eye. Fragment photons are left out.', 'photon energy (MeV)', 'nu L_nu (erg/s)', [('%.0e g' % k, e, np.maximum(e * KEV * 1e3 / 6.62607015e-27 * B.photon_spectrum(k, e * KEV * 1e3 / 6.62607015e-27), 1e-9)) for k in (5e14, 5e15, 5e16)], (1e-3, 1e4), (1e6, 1e19), xlog=True, ylog=True))
    m = np.geomspace(3e13, 1e17, 120); out.append(chart('HYPOTHETICAL: time left', 'Lifetime against mass, with species switching on as the hole heats.', 'mass (g)', 'years', [('', m, B.lifetime_yr(m))], (3e13, 1e17), (1e5, 1e18), xlog=True, ylog=True, marks=((5.4e14, 13.8e9, 'age of the universe, 5.4e14 g'),))); return stack(out)


# --- lens rules -------------------------------------------------------------------------------------
def twoholes():
    out = []; w, h = 500, 260; y, x = np.mgrid[0:h, 0:w]; half = 22.; px = 2 * half / w; k = np.array([0, -1., 0]); c, s = np.cos(.35), np.sin(.35); H_ = [(np.array([-7 * c, -7 * s, 0]), 1.), (np.array([7 * c, 7 * s, 0]), 1.)]; far = 3000.
    o = np.stack([((x + .5) * px - half).ravel(), np.full(w * h, far), ((h / 2 - y - .5) * px).ravel()], -1); v = np.tile(k, (w * h, 1))
    def paint(v, cap): lon, lat = np.arctan2(v[:, 0], -v[:, 1]), np.arcsin(np.clip(v[:, 2], -1, 1)); g = (np.floor(lon / (np.pi / 18)) + np.floor(lat / (np.pi / 18))) % 2; e = np.where(np.minimum(np.abs(lon), 9) < 0, 0, .35 + .5 * g); col = np.stack([e * np.where(v[:, 0] > 0, 1, .35), e * .62, e * np.where(v[:, 0] > 0, .35, 1.)], -1); col[cap] = 0; return Image.fromarray((srgb(col.reshape(h, w, 3)) * 255).astype(np.uint8)).resize((1000, 520), Image.LANCZOS)
    _, v1, c1 = L.mp_trace(o, v, H_, far, .05); _, v2, c2 = L.index_rule(o, v, H_, far, .05); b = np.geomspace(3.9, 3000, 500); q = np.stack([np.full(500, -1e6), b, 0 * b], -1); _, dd, cc = L.mp_trace(q, np.tile([1., 0, 0], (500, 1)), [(np.zeros(3), 1.)], 1e6, .04); a = -np.unwrap(np.where(cc, 0, np.arctan2(dd[:, 1], dd[:, 0]))[::-1])[::-1]; tb, ta = b[~cc], a[~cc]
    _, v3, c3 = L.thin_rule(o, v, H_, lambda z: (np.interp(np.log(z), np.log(tb), ta), z < tb[0]))
    for a_, b_, nm, su in ((v1, c1, 'Two holes 14 r_g apart: exact solution', 'Charged test holes: an exact static pair. The sky is a 10 deg checker, warm on one side. All of this lies inside the Einstein ring, so the sky is flipped.'), (v2, c2, 'One march with multiplied indices', 'The rule for a close pair.'), (v3, c3, 'One exact turn per hole', 'The rule for wide systems, used here far too close: only the outer parts are right.')): out.append(caption(paint(a_, b_), nm, su))
    import measure_lenses as M
    q = M.deflector(); ds = np.array([10., 20, 40, 100, 300, 1000, 4000]); r = [M.compare(d, q, 120) for d in ds]; out.append(chart('Error of the two rules against the exact pair', 'Median direction error of rays passing 4 to 40 r_g from one hole. A pixel at 60 deg and 1920 across is 5.5e-4 rad.', 'separation (r_g)', 'error (rad)', [('multiplied indices', ds, [k[3][0] for k in r]), ('one turn per hole', ds, [k[2][0] for k in r]), ('one pixel', ds, 0 * ds + 5.5e-4)], (10, 4000), (1e-5, 1e-1), xlog=True, ylog=True, w=1000)); return stack(out)


def counts():
    out = []; c = Q.counts(); rows = [('neutron stars', c['neutron_stars'], 'cold, dark, far flung'), ('black holes', c['black_holes'], 'almost all alone'), ('cataclysmic variables', c['cataclysmic'], 'white dwarf binaries')]; p = Q.pulsars(); al = p['alive'].sum() * p['weight']
    rows += [('live radio pulsars', al, 'about a tenth beam at us'), ('millisecond pulsars', c['millisecond_pulsars'], ''), ('cooling stars under 1 Myr', c['xdins_like'], ''), ('low-mass X-ray binaries', c['low_mass_xrb'], 'above 2e35 erg/s'), ('high-mass X-ray binaries', c['high_mass_xrb'], 'above 2e35 erg/s'), ('magnetars', c['magnetars'], 'near 30 known'), ('novae each year', c['novae_per_year'], ''), ('collapses each century', c['core_collapse_per_century'], '')]
    out.append(bars('Compact objects in a Milky-Way-like galaxy', 'Expected counts from its star-formation history: 1e11 solar masses formed, 1.65 a year now.', rows, (1, 1e9)))
    k = p['alive']; g = np.random.default_rng(0).choice(np.nonzero(k)[0], 3000, replace=False); im = chart('Live pulsars drawn from the birth laws', 'Each closed-form track is evaluated at its age. 3000 shown; the lower right edge is the assumed death line.', 'period (s)', 'period derivative', [('', [1], [1e-30])], (.01, 20), (1e-19, 1e-11), xlog=True, ylog=True); d = ImageDraw.Draw(im); X0, X1, Y0, Y1 = 92, W - 30, 560 - 62, 104
    for a, b in zip(p['p'][g], p['pdot'][g]):
        x, y = X0 + np.log10(a / .01) / np.log10(2000) * (X1 - X0), Y0 - np.log10(b / 1e-19) / 8 * (Y0 - Y1)
        if X0 < x < X1 and Y1 < y < Y0: d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=SERIES[0])
    out.append(im)
    for s, nm in ((0., 'No kick (the birth disc)'), (50., 'Black holes: 50 km/s kicks'), (200., 'Neutron stars: 200 km/s kicks')):
        x, v = Q.kicked(s, 4000, 1.2); R_ = np.hypot(x[:, 0], x[:, 1]); near = (R_ > 6) & (R_ < 10); rg_ = np.random.default_rng(3); gone = np.linalg.norm(x, axis=1) > 50; q = np.zeros((420, W)); 
        for i in range(24): a = rg_.random(len(x)) * 2 * np.pi; X_ = x[:, 0] * np.cos(a) - x[:, 1] * np.sin(a); ix, iy = np.floor(X_ / 40 * W + W / 2).astype(int), np.floor(210 - x[:, 2] * (1 + .12 * rg_.normal(size=len(x))) * (-1)**i / 40 * W).astype(int); o = (ix >= 0) & (ix < W) & (iy >= 0) & (iy < 420); np.add.at(q, (iy[o], ix[o]), 1)
        K = np.exp(-.5 * (np.arange(-6, 7) / 2.2)**2); K /= K.sum(); q = np.apply_along_axis(np.convolve, 1, np.apply_along_axis(np.convolve, 0, q, K, 'same'), K, 'same'); out.append(caption(ramp((q / 1.9)**.5 * .8, 'blue'), nm + ', edge on, 40 kpc wide', 'After 1.2 billion years. Median height at 6 to 10 kpc: %.2f kpc. Beyond 50 kpc: %.0f%%.' % (np.median(np.abs(x[near, 2])), 100 * gone.mean())))
    return stack(out)


if __name__ == '__main__':
    o = sys.argv[1]; os.makedirs(o, exist_ok=True)
    for k in sys.argv[2:]: globals()[k]().save(os.path.join(o, k + '.png'), optimize=True); print('done', k)
