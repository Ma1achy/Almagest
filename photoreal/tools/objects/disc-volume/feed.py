"""What feeds the disc: a companion star, its falling stream, the bulge and spray where that lands, spiral shocks, and a wind.
These are extra terms of the same density, in the same march; a disc without them has E[0] = 0.

Shapes of the shocks, bulge and spray are taken over from tools/objects/compact-look/feed.py and rescaled to r_g.
EXACT: Roche shape, ballistic path. APPROXIMATE: shocks, bulge, spray, wind.
Frame: the pattern turns with the orbit; donor at azimuth E[3] + E[2] t."""
import math
import numpy as np
from numba import njit
import link, binary as B, units as U
from swirl import noise

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})
# E: 0 on (1 with a donor star, 2 stream only), 1 separation (r_g), 2 orbital rate, 3 azimuth of the donor, 4 q, 5 shock, 6 bulge, 7 impact azimuth, 8 impact radius / disc radius, 9 spot T,
#    10 spray, 11 stream half width (of A), 12 stream depth, 13 stream T at the star, 14 stream T at the end, 15 disc radius (r_g), 16 L1 / A,
#    17 donor T, 18 potential of the surface, 19 heat of the centre on the donor (L/(16 pi sigma A^2), K^4), 20 disc rim slope, 21 wind, 22 wind inner radius, 23 wind outer radius, 24 mean gravity on the donor, 25 clock of the stream (1/time)
NE = 26


@njit(**FM)
def sm(a, b, x): x = (x - a) / (b - a); x = 0.0 if x < 0 else (1.0 if x > 1 else x); return x * x * (3 - 2 * x)


@njit(**FM)
def turb(x, y, z, s, n):
    v = 0.0; a = 1.0; t = 0.0
    for i in range(n): v += a * noise(x, y, z, 1 << 20, s + i); t += a * a; a *= .62; x = x * 2 + 5.2; y = y * 2 + 1.3; z = z * 2 + 3.7
    return v / math.sqrt(t)


@njit(**FM)
def shape(lr, phi, t, E):
    """Height factor and shock strength of a disc stirred by its companion."""
    x = math.exp(lr) / E[15]; ph = phi - E[3] - E[2] * t; lx = math.log(x)
    u = 2 * (ph - .9 + 3.1 * lx + .12 * noise(math.cos(ph) * 1.7 + 9, math.sin(ph) * 1.7 + 9, x * 2.2, 1 << 20, 301)) / 6.283185307; u -= math.floor(u)
    sh = E[5] * sm(.12, .8, x) * (math.exp(-u / .16) * sm(0., .035, u) + .12 * math.exp(-(1 - u) / .03))
    d = (ph - E[7]) / 6.283185307; d = (d - math.floor(d + .5)) * 6.283185307; g = E[6] * math.exp(-(d if d > 0 else -6 * d) / 1.15) * sm(.62, .97, x)
    e = (d - 3.3) / 6.283185307; e = (e - math.floor(e + .5)) * 6.283185307; return 1 + .45 * sh + g + E[6] * .35 * math.exp(-(e / .7)**2) * sm(.7, 1., x), sh, d


@njit(**FM)
def stream(R, phi, z, t, d, E, PT, o):
    """Stream and spray: density per r_g and temperature (into o[0], o[1])."""
    o[0] = 0.0; o[1] = 5000.0; A = E[1]; ph = phi - E[3] - E[2] * t; r = R / A; x = r * math.cos(ph); y = r * math.sin(ph); zz = z / A; rd = E[15] / A; tt = t * E[25]
    if E[10] > 0 and abs(d) < 1.6:
        dp = d - .05; hz = rd * (.045 + .09 * sm(-.05, .5, dp) * math.exp(-max(dp, 0.) / .6)); e = (dp / (.55 if dp > 0 else .10))**2 + ((r - E[8] * rd * (1 - .10 * max(dp, 0.))) / (.085 * rd))**2 + (zz / hz)**2
        if e < 9: n = turb(dp * 5 - 9 * tt + 50, r / rd * 17, zz / rd * 15 - dp * 2.2 + 50, 431, 5); o[0] = E[10] * math.exp(-.9 * e + n) / A * 12; o[1] = E[9] * (.74 + .07 * n) * math.exp(-.16 * e)
    if (E[0] == 2 or (x > -.25 and y > -.35)) and abs(zz) < .07 and E[12] > 0 and r > .5 * rd:
        n = PT.shape[0]; best = 1e9; k = 0
        for i in range(0, n, 6):
            e = (x - PT[i, 0])**2 + (y - PT[i, 1])**2
            if e < best: best = e; k = i
        for i in range(max(k - 5, 0), min(k + 6, n)):
            e = (x - PT[i, 0])**2 + (y - PT[i, 1])**2
            if e < best: best = e; k = i
        vx, vy = PT[k, 2], PT[k, 3]; v = math.sqrt(vx * vx + vy * vy) + 1e-6; side = ((x - PT[k, 0]) * -vy + (y - PT[k, 1]) * vx) / v; along = ((x - PT[k, 0]) * vx + (y - PT[k, 1]) * vy) / v; w = E[11] * PT[k, 5]
        if best < 20 * w * w and abs(along) < w and k > 0 and r > .55 * E[8] * rd:
            tf = PT[k, 4] + along / max(v, .25) - tt; k1 = 1. if E[0] == 1 else 9.; n1 = turb(tf * 5. * k1 + 900, side / w * .5 + 50, zz / w * .5 + 50, 441, 5); n2 = turb(tf * 1.6 * k1 + 900, side / w * 1.9 + 50, zz / w * 1.9 + 50, 443, 4); wob = .35 * noise(tf * 4 * k1 + 900, 1.5, .3, 1 << 20, 445)
            e = (side / w - wob)**2 + (zz / (w * .8))**2; a = E[12] / (w * A) * math.exp(-.5 * e + .75 * n1 + .7 * n2) * min(1.3, .3 / v + .25) * sm(.55, .9, r / (E[8] * rd))
            if a > 0: p = sm(0., .62, 1 - r / E[16]); T = (E[13] * (1 - p) + E[14] * p) * (1 + .07 * n1); o[1] = (o[0] * o[1] + a * T) / (o[0] + a); o[0] += a


@njit(**FM)
def wind(lr, phi, z, t, a, E):
    """Hot gas lifted off the disc, thinning as r^-2 along cones; density per r_g."""
    R = math.exp(lr); r = math.sqrt(R * R + z * z); mu = abs(z) / r
    if r > E[23]: return 0.0
    g = sm(.08, .35, mu) * (1 - sm(.80, .93, mu)) * sm(E[22] * .6, E[22] * 1.6, r) * (1 - sm(.6 * E[23], E[23], r))
    if g < 1e-4: return 0.0
    lg = math.log(r); fr = R / r; r0 = r * fr                                  # foot of the cone: the gas keeps some of its spin
    ph = phi - 2.2 * lg; n = turb(math.cos(ph) * fr * 2.6 + 40, math.sin(ph) * fr * 2.6 + 40, 1.6 * lg + 40 - .25 * t / E[22]**1.5, 451, 5)
    return E[21] * g * math.exp(.95 * n - .45) * E[22] / (r * r)


@njit(**FM)
def pot(x, y, z, q):
    m2 = q / (1 + q); return -(1 - m2) / math.sqrt(x * x + y * y + z * z) - m2 / math.sqrt((x - 1)**2 + y * y + z * z) - .5 * ((x - m2)**2 + y * y)


@njit(**FM)
def donor_hit(eye, d, t, E, n):
    """Path length to the donor along a straight ray (1e30: missed) and its outward normal, donor frame."""
    c, s = math.cos(E[3] + E[2] * t), math.sin(E[3] + E[2] * t); A = E[1]; o0 = (eye[0] * c + eye[1] * s) / A; o1 = (eye[1] * c - eye[0] * s) / A; o2 = eye[2] / A; d0 = d[0] * c + d[1] * s; d1 = d[1] * c - d[0] * s; d2 = d[2]; R = 1.02 * (1 - E[16]); q = E[4]
    b = (o0 - 1) * d0 + o1 * d1 + o2 * d2; D = b * b - ((o0 - 1)**2 + o1 * o1 + o2 * o2) + R * R
    if D <= 0 or -b + math.sqrt(D) <= 0: return 1e30
    lo = max(-b - math.sqrt(D), 0.); L = -b + math.sqrt(D) - lo; t0 = lo; hi = -1.
    for k in range(1, 49):
        u = t0 + L * k / 48
        if o0 + u * d0 > E[16] and pot(o0 + u * d0, o1 + u * d1, o2 + u * d2, q) < E[18]: hi = u; break
        lo = u
    if hi < 0: return 1e30
    for k in range(22):
        m = .5 * (lo + hi)
        if o0 + m * d0 > E[16] and pot(o0 + m * d0, o1 + m * d1, o2 + m * d2, q) < E[18]: hi = m
        else: lo = m
    x, y, z = o0 + hi * d0, o1 + hi * d1, o2 + hi * d2; m2 = q / (1 + q); a = (1 - m2) / (x * x + y * y + z * z)**1.5; b = m2 / ((x - 1)**2 + y * y + z * z)**1.5
    g0 = a * x + b * (x - 1) - (x - m2); g1 = (a + b - 1) * y; g2 = (a + b) * z; g = math.sqrt(g0 * g0 + g1 * g1 + g2 * g2); r = math.sqrt(x * x + y * y + z * z); r2 = math.sqrt((x - 1)**2 + y * y + z * z)
    n[0] = max(-(g0 * d0 + g1 * d1 + g2 * d2) / g, 0.); lit = max(-(x * g0 + y * g1 + z * g2) / (r * g), 0.) / (r * r) * sm(.55 * E[20], 1.6 * E[20], abs(z) / r)
    k = 9.; e = turb((x - 1) / r2 * k + 60, y / r2 * k + 60, z / r2 * k + 60, 71, 5); c = turb((x - 1) / r2 * 60 + 90, y / r2 * 60 + 90, z / r2 * 60 + 90, 77, 3)
    n[1] = g; n[2] = lit; n[3] = .035 * e + .02 * c - (.16 * sm(1.35, 1.9, e)); return hi * A


def companion(d, m2, p_hr, t2, shock=.7, bulge=.8, spray=4., st_tau=.9, t_spot=None, az=0., mdot_tr=None):
    """Extra row E and stream path for a disc d fed by a star of m2 suns every p_hr hours. Sets the disc radius to the tidal limit first: see fed()."""
    q = m2 / d.m; A = B.separation(d.m, m2, p_hr) / U.rg(d.m); rd = B.tidal_radius(q); xl = B.l1(q); p = B.stream(q, .05 * rd); r = np.hypot(p[:, 0], p[:, 1]); f = np.argmax(np.diff(r) > 0) or len(r); p, r = p[:f], r[:f]; i = int(np.argmax(r < rd))
    ds = np.hypot(*np.diff(p[:, :2], axis=0).T); sp = np.hypot(p[:, 2], p[:, 3]); L = np.r_[0, np.cumsum(ds)]; tf = np.r_[0, np.cumsum(2 * ds / np.maximum(sp[1:] + sp[:-1], .5))]; g = np.linspace(0, L[-1], 420)
    wid = np.interp(g, L, np.clip(1.15 - (xl - r) / xl, .42, 1.15) * (1 + .9 * np.exp(-L / .045))); PT = np.stack([np.interp(g, L, k) for k in (p[:, 0], p[:, 1], p[:, 2], p[:, 3], tf)] + [wid], 1)
    import disc as D
    lum = d.lam * U.EDD * d.m; md = mdot_tr or lum / (D.efficiency(d.a) * U.C**2); cm = A * U.rg(d.m); ts = t_spot or float(np.clip((U.G * U.MSUN * d.m * md / (2 * rd * cm) / (U.SIGMA * 2 * .03 * (rd * cm)**2))**.25, 6500, 22000))
    E = np.zeros(NE); E[:21] = [1, A, 2 * np.pi / (p_hr * 3600) * U.rg(d.m) / U.C, az, q, shock, bulge, math.atan2(p[i, 1], p[i, 0]), .97, ts, spray, .0125, st_tau, t2, min(max(.6 * ts, 4300), 9000), rd * A, xl, t2, B.potential(xl, 0, 0, q) - 2e-3, .5 * lum / (4 * np.pi * U.SIGMA * cm**2), .06]
    E[25] = E[2]; E[24] = float(np.linalg.norm(B.gradient(np.array([1., 0, .9 * B.roche_lobe(q)]), q))); return E, PT


def disc_radius(m, m2, p_hr): return B.tidal_radius(m2 / m) * B.separation(m, m2, p_hr) / U.rg(m)


def debris(d, rp, reach=700., bulge=.8, spray=3., st_tau=6., width=.014, t_star=16000., t_end=30000., spot=60000., az=0.):
    """The bound half of a star torn apart, coming back on a near-parabola of pericentre rp (r_g) and running into the disc it made."""
    A = reach; rd = d.rout / A; p = rp / A; th = -np.linspace(math.acos(max(2 * p - 1, -1)), .02, 420); r = 2 * p / (1 + np.cos(th)); x, y = r * np.cos(th), r * np.sin(th); v = np.sqrt(2 / r); vr = np.gradient(r, th); s = np.hypot(vr, r); vx = (vr * np.cos(th) - y) / s * v; vy = (vr * np.sin(th) + x) / s * v
    c, w = math.cos(-th[0]), math.sin(-th[0]); rot = lambda a, b: (a * c - b * w, a * w + b * c); x, y = rot(x, y); vx, vy = rot(vx, vy); ds = np.r_[0, np.hypot(np.diff(x), np.diff(y))]; tf = np.cumsum(ds / v); PT = np.stack([x, y, vx, vy, tf, np.clip(1.1 * r**.6, .25, 1.1)], 1); i = int(np.argmax(r < rd))
    E = np.zeros(NE); E[:21] = [2, A, 0, az, .01, .5, bulge, math.atan2(y[i], x[i]), .97, spot, spray, width, st_tau, t_star, t_end, d.rout, 1., 0, 0, 0, .1]; E[25] = A**-1.5; E[24] = 1; return E, PT
