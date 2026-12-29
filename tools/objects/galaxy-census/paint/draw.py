"""Draw a census galaxy: a march through stars, glowing gas and dust on the CPU.

Everything comes from the record and its past; only the camera is chosen.
Stars of three ages are separate layers with the scale length of the discs
they formed in, so colour changes with radius by itself. The light of each
layer is summed over the galaxy's own history with the renderer's star table.

EXACT: total light of each layer (normalised volume sums, 1-2 %), absorption
along the ray. APPROXIMATE: light scattered by dust is one bounce of the
smooth disc; texture is sheared lognormal noise, not a flow; tidal tails are a
shape, not an orbit. noise.py and film.py come from cloud/early-universe.
"""
from __future__ import annotations
import functools
import json
import pathlib
import sys
import numpy as np
from numba import njit, prange

here = pathlib.Path(__file__).parent
sys.path[:0] = [str(here), str(here.parent)]
import census
import film
from noise import fbm, ridge, perlin

_T = json.loads((here / "../../../../src/generated/default_sed_v2.json").read_text())
WAVE = np.array(_T["scrubber"]["wavelength_um"])
K = np.array(_T["scrubber"]["k_ext"]); K = K / np.interp(.55, WAVE, K)
LOGZ, AGE = np.array(_T["grids"]["log10_z_solar"]), 10 ** np.array(_T["grids"]["log10_age_yr"])
_ML = np.array(_T["grids"]["mass_to_light_r_solar"])[..., None]
STAR, NEB = np.array(_T["scrubber"]["star_cont"]) / _ML, np.array(_T["scrubber"]["star_neb_delta"]) / _ML
KRGB = np.interp([.612, .550, .455], WAVE, K)
RGB = lambda L: film.to_rgb(WAVE, L)
# colours of the stars, linear: [metals][age][rgb] per solar mass formed; nebulae apart
C_STAR = np.array([[RGB(STAR[z, a]) for a in range(len(AGE))] for z in range(len(LOGZ))])
C_ALL = np.array([[RGB(STAR[z, a] + NEB[z, a]) for a in range(len(AGE))] for z in range(len(LOGZ))])
C_NEB = np.maximum(C_ALL - C_STAR, 0)


def _cum(C):
    """Integral over age, linear between table ages: a steady 1 Msun/yr."""
    out = np.zeros_like(C); out[:, 0] = C[:, 0] * AGE[0]
    for a in range(1, len(AGE)): out[:, a] = out[:, a - 1] + .5 * (C[:, a] + C[:, a - 1]) * (AGE[a] - AGE[a - 1])
    return out


CUM = _cum(C_STAR)
CUMN = _cum(C_NEB)


def light(rate, young, old, metals, table=CUM):
    """RGB of rate (Msun/yr) held between two ages (yr)."""
    z = np.clip(metals, LOGZ[0], LOGZ[-1]); j = np.clip(np.searchsorted(LOGZ, z, "right") - 1, 0, len(LOGZ) - 2); f = ((z - LOGZ[j]) / (LOGZ[j + 1] - LOGZ[j]))
    t = table[j] * (1 - f) + table[j + 1] * f
    c = lambda a: np.array([np.interp(a, np.r_[0, AGE], np.r_[0, t[:, i]]) for i in range(3)])
    return rate * (c(old) - c(young))


def hash01(seed, lane, n=1):
    x = np.uint64((seed * 0x9E3779B97F4A7C15 + lane * 0x632BE59BD9B4E019) % 2**64) + np.arange(n, dtype=np.uint64) * np.uint64(0xD6E8FEB86659FD93)
    x = (x ^ (x >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9); x = (x ^ (x >> np.uint64(27))) * np.uint64(0x94D049BB133111EB)
    return ((x ^ (x >> np.uint64(31))) >> np.uint64(11)).astype(float) / 2**53 + 1e-17


def gauss(seed, lane, n=1):
    return np.sqrt(-2 * np.log(hash01(seed, lane, n) + 1e-12)) * np.cos(2 * np.pi * hash01(seed, lane + 1000, n))


def rows(g):
    """Split a census.record dict into one dict per galaxy."""
    n = len(g["id"]); ks = census.kinds()
    out = [{k: v[i] for k, v in g.items() if k != "past"} | ({"past": {k: v[i] for k, v in g["past"].items()}} if "past" in g else {}) for i in range(n)]
    for r in out: r["kind"] = ks[int(r["kind"])]
    return out


# p: 0 Rd old, 1 Rd mid, 2 Rd young, 3 height, 4 gas height, 5 arms, 6 cot pitch, 7 arm contrast, 8 texture strength, 9 bend, 10 lopsided,
#    11 bar, 12 bar length, 13 bar angle, 14 bulge radius, 15 bulge axis, 16 index shape, 17 ring, 18 ring radius, 19 outer ring, 20 tail, 21 wind, 22 hole, 23 Rd dust, 24 quiet, 25 clumpy, 26 grain, 27 reach, 28 share of middle-aged stars still in clumps,
#    29 flow (0 torn both ways, 1 drawn out along the turning), 30 unevenness of the arms, 31 flare
NP = 32


@njit(fastmath=True, cache=True)
def fields(x, y, z, p, c, octv, seed, out):
    """Relative densities: old disc, middle-aged disc, bulge, young stars, nebulae, dust."""
    Rd = p[1]
    far = np.sqrt(x * x + y * y + z * z) / p[27]          # everything ends softly inside the marched ball
    if far > 1:
        out[:] = 0.0
        return
    far = (1 - far * far) ** 2 if far > .0 else 1.0
    if p[9] > .01:
        k = .5 / Rd; a = p[9] * Rd
        x, y, z = x + a * perlin(x * k + 3.1, y * k, z * k, seed + 50), y + a * perlin(x * k, y * k + 9.2, z * k, seed + 51), z + .5 * a * perlin(x * k, y * k, 5.5, seed + 52)
    rs = np.sqrt(x * x + y * y + (z / p[15]) ** 2) + 1e-6
    b = rs / p[14]
    out[2] = b ** -(3 - p[16]) * (1 + b) ** -(p[16] + 1.0) / (p[14] ** 3 * p[15]) * far
    x = x + p[10] * Rd * (1 - np.exp(-(x * x + y * y) / (6 * Rd * Rd)))
    R2 = x * x + y * y
    R = np.sqrt(R2) + 1e-9
    ph = np.arctan2(y, x)
    lr = np.log(R / Rd + .1)
    arm, garm, lane = 1.0, 1.0, 1.0
    if p[5] > 0:
        w = 1.1 * fbm(x * .5 / Rd, y * .5 / Rd, 1.7, seed + 60, min(3.0, octv), .6) * (.35 + .5 * p[8])
        # each arm has its own bends and gaps, and its winding changes outwards
        u = p[30]
        w += u * (.55 * np.sin(2.3 * lr + 6.28 * p[13]) + .9 * perlin(1.3 * np.cos(ph) + 7, 1.3 * np.sin(ph), 1.6 * lr, seed + 61))
        s0 = p[5] * (ph - p[13] + lr * p[6]) + w
        gap = perlin(1.7 * np.cos(ph + 1.2 * lr) + 3, 1.7 * np.sin(ph + 1.2 * lr), 2.1 * lr + 5, seed + 62)
        start = p[12] * .9 if p[11] > 0 else .55 * Rd
        amp = p[7] / (1 + np.exp(-(R - start) / (.18 * start + .05 * Rd))) * np.exp(-(R / (4.6 * Rd)) ** 4) * min(1.35, max(.15, 1 + 2.2 * u * gap))
        cs = np.cos(s0)
        arm = 1 + .55 * amp * (cs + .3 * cs * abs(cs))
        cg = np.cos(s0 - .10)
        garm = np.exp(2.3 * amp * (cg - .55))
        cl = np.cos(s0 + .42)                 # lanes sit on the inner edge
        lane = .35 + 4.2 * amp * np.exp(-(1 - cl) * 11.0) + .55 * np.exp(1.2 * amp * (cg - .6))
    fl = 1 + p[31] * (R / (2.5 * Rd)) ** 2 if R < 5 * Rd else 1 + 4 * p[31]
    h = p[3] * fl
    v = 1 / np.cosh(min(abs(z) / h, 18.0)) ** 2 / h
    edge = 1.0 if R < 3.3 * Rd else np.exp(-.75 * (R / Rd - 3.3))
    ring = 1.0
    if p[17] > 0: ring += 2.2 * p[17] * np.exp(-((R * (1 + .07 * np.cos(2 * (ph - p[13])) + .10 * perlin(x * 1.1 / Rd, y * 1.1 / Rd, 7.7, seed + 90)) - p[18]) / (.17 * p[18])) ** 2) * (1 + .9 * perlin(x * 1.4 / Rd, y * 1.4 / Rd, 2.2, seed + 91))
    if p[19] > 0:                              # an outer ring is two loose arms that nearly close: oval, uneven, broken
        q_ = R * (1 + .08 * np.cos(2 * (ph - p[13]) + .9) + .16 * perlin(x * .5 / Rd, y * .5 / Rd, 4.4, seed + 92)) - 2.1 * p[18]
        ring += 2.6 * p[19] * np.exp(-(q_ / (.34 * p[18])) ** 2) * max(0.0, 1 + 1.8 * perlin(x * .8 / Rd, y * .8 / Rd, 6.1, seed + 93))
    old = np.exp(-R / p[0]) / (p[0] * p[0]) * v * edge * (1 + .5 * (arm - 1)) * ring
    if p[11] > 0:
        ca, sa = np.cos(p[13]), np.sin(p[13]); xb, yb = x * ca + y * sa, -x * sa + y * ca; L = p[12]
        e = np.sqrt(np.sqrt((xb / L) ** 4 + (yb / (.34 * L)) ** 4) + (z / (.22 * L)) ** 2)
        old += p[11] * 2.4 * np.exp(-1.0) / (p[0] * p[0]) * np.exp(-2.6 * e * e) / h * min(1.0, h / (.22 * L)) * 1.3
    out[0] = old * far
    mid = np.exp(-R / p[1]) / (p[1] * p[1]) * v * edge * arm * ring
    if p[20] > 0:                              # tails: two loose arms thrown outside
        for j in range(2):
            d = ph - p[13] + 1.05 * lr - np.pi * j
            d = (d + np.pi) % (2 * np.pi) - np.pi
            t = np.exp(-(d * R / ((.16 + .10 * R / Rd) * Rd)) ** 2) * np.exp(-R / (3.4 * Rd)) / (1 + np.exp(-(R / Rd - 1.8) / .3)) * (1.0 if j == 0 else .5)
            mid += p[20] * .4 * t * np.exp(.7 * fbm(x / Rd, y / Rd, z / Rd, seed + 70, min(octv, 5.0), .6)) / (Rd * Rd) * v
    mid *= far
    out[1] = mid
    hg = p[4] * fl
    q = abs(z) / hg
    if q > 5 or p[24] > .985:
        out[3] = out[4] = out[5] = 0.0
        return
    vg = np.exp(-.5 * q * q) / hg
    wd = p[21] * np.log(R / Rd + .35)
    cw, sw = np.cos(wd), np.sin(wd)
    xs, ys = x * cw - y * sw, x * sw + y * cw
    k = p[26] / Rd
    o3 = max(octv, 1.0)
    # Gas is drawn out along the turning disc: on a cone of (angle, ln R), sheared as the disc turns, eddies are
    # some three times longer along the flow than across it and keep that shape at every radius.
    f_ = p[29]; ir = 1 / (R + .12 * Rd); ax, ay = 1.6 * p[26] * xs * ir, 1.6 * p[26] * ys * ir
    b_ = 2.6 * p[26] * lr
    X, Y, Zq = xs * k * (1 - f_) + f_ * ax, ys * k * (1 - f_) + f_ * ay, z * k * 1.6 + f_ * b_
    q1, q2 = perlin(X * .6, Y * .6, Zq * .6, seed + 1), perlin(X * .6 + 5.2, Y * .6 + 1.3, Zq * .6, seed + 2)
    n = fbm(X + q1 * .9, Y + q2 * .9, Zq + .5 * q1, seed + 3, o3, .60)
    r = ridge(X * 1.1 + q2 * .9 + .25 * n, Y * 1.1 + q1 * .9 - .25 * n, Zq * 1.1 + .6 * q2, seed + 20, o3, .58)
    # outside the star-forming disc the gas is warm and smooth: no threads, and soon no young stars
    out_ = 1 / (1 + np.exp((R / Rd - 2.5) / .28)); sg = p[8] * (.25 + .75 * out_); r = r * (.25 + .75 * out_) + .30 * (1 - out_) * .75
    tex = np.exp(sg * n - .5 * sg * sg) * (.45 + 1.5 * r * r)
    base = far * np.exp(-R / p[23]) / (p[23] * p[23]) * vg * edge
    hole = 1 - p[22] * np.exp(-(R / (.55 * Rd)) ** 2)
    if p[11] > 0: hole *= 1 - .75 * np.exp(-(R / (.75 * p[12])) ** 4) * (1 - .9 * np.exp(-(R / (.12 * p[12])) ** 2))
    if p[17] > 0: hole *= ring
    out[5] = base * hole * tex * lane
    # stars of the last two billion years still show where they were born
    out[1] = mid * np.exp(.38 * p[8] * n - .072 * p[8] * p[8]) * (.82 + .5 * r)
    yb_ = far * np.exp(-R / p[2]) / (p[2] * p[2]) * vg * edge * hole * (.04 + .96 / (1 + np.exp((R / Rd - 3.0) / .30)))
    out[3] = yb_ * garm * np.exp(1.25 * sg * n - .8 * sg * sg) * (.3 + 2.0 * r)
    ne = yb_ * garm ** 1.3 * np.exp(1.9 * sg * n - 1.8 * sg * sg) * r * r * r * 3
    cl_ = 0.0
    for i in range(c.shape[0]):
        s = c[i, 3]
        dx, dy, dz = x - c[i, 0], y - c[i, 1], (z - c[i, 2]) * max(1.0, s / (1.4 * hg))
        d2 = (dx * dx + dy * dy + dz * dz) / (s * s)
        if d2 > 24: continue
        # torn, not round: the edge follows the gas, and the light sits in its threads
        # a bright heart in a soft wide skirt, bent by the gas around it
        m_ = fbm(dx * .6 / s + 3 * i, dy * .6 / s, dz * .6 / s, seed + 100 + i, min(3.0, octv), .45)
        d1 = np.sqrt(d2) * np.exp(-.16 * m_ - .14 * n)
        cl_ += c[i, 4] / (s * s * s) * (.42 * np.exp(-1.6 * d1) * 1.55 + .22 * np.exp(-.5 * d1 * d1)) * (.45 + 1.1 * r)
        out[5] += .10 * p[25] * c[i, 4] / (s * s * s) * np.exp(-(np.sqrt(d2) - 1.7) ** 2 / .5) * r
    # both parts integrate to about one: a share p[25] of the young light sits in clumps
    if c.shape[0]:
        q = p[25]
        out[3] = out[3] * .064 * (1 - q) + cl_ * q * .055
        out[4] = ne * .064 * (1 - q) + cl_ * q * .055 * (.4 + r)
        out[1] += cl_ * .055 * q * 12 * p[28]
    else:
        out[3] *= .064
        out[4] = ne * .064


@njit(parallel=True, fastmath=True, cache=True)
def volumes(p, c, seed, n, box, hz):
    s = np.zeros((n, 6))
    for i in prange(n):
        o = np.zeros(6)
        for j in range(n):
            for k in range(n // 2):
                # cells crowd to the middle and the plane
                a, b, d = 2 * (i + .5) / n - 1, 2 * (j + .5) / n - 1, 2 * (k + .5) / (n // 2) - 1
                w = 27 * a * a * b * b * d * d
                fields(box * a ** 3, box * b ** 3, hz * d ** 3, p, c, 3.0, seed, o)
                for m in range(6): s[i, m] += o[m] * w
    return np.array([s[:, m].sum() for m in range(6)]) * 8 * box * box * hz / (n * n * (n // 2))


@njit(parallel=True, fastmath=True, cache=True)
def march(W, H, px, eyedir, right, up, p, c, seed, E, kap, J0, steps, rmax, zmax):
    """Parallel rays: a far camera. px: kpc a pixel. E: light per volume sum, [layer][rgb]."""
    img = np.zeros((H, W, 3)); Tr = np.ones((H, W, 3))
    detail = .7 * p[1] / p[26] / (1 + .6 * abs(p[21]))
    for iy in prange(H):
        o = np.zeros(6)
        for ix in range(W):
            u, v = (ix + .5 - W / 2) * px, (H / 2 - iy - .5) * px
            ox, oy, oz = u * right[0] + v * up[0], u * right[1] + v * up[1], u * right[2] + v * up[2]
            r2 = u * u + v * v
            if r2 > rmax * rmax: continue
            q = np.sqrt(rmax * rmax - r2); t0, t1 = -q, q
            if abs(eyedir[2]) > 1e-6:
                a, b = (-zmax - oz) / eyedir[2], (zmax - oz) / eyedir[2]
                t0, t1 = max(t0, min(a, b)), min(t1, max(a, b))
            if t1 <= t0: continue
            # steps crowd where the ray meets the plane
            tm = min(max(-oz / eyedir[2] if abs(eyedir[2]) > .02 else 0.0, t0), t1)
            j = abs(np.sin(ix * 12.9898 + iy * 78.233) * 43758.5453) % 1.0
            tr = np.ones(3); col = np.zeros(3)
            for half in range(2):
                n = steps // 2; L = tm - t0 if half == 0 else t1 - tm
                if L <= 0: continue
                for i in range(n):
                    f0, f1 = i / n, (i + 1) / n
                    if half == 0: a0, a1 = 1 - (1 - f0) ** 2.2, 1 - (1 - f1) ** 2.2; ta, tb = t0 + L * a0, t0 + L * a1
                    else: ta, tb = tm + L * f0 ** 2.2, tm + L * f1 ** 2.2
                    dt = tb - ta; t = ta + j * dt
                    x, y, z = ox + t * eyedir[0], oy + t * eyedir[1], oz + t * eyedir[2]
                    oc = min(max(np.log2(detail / max(px, .35 * dt)), 1.0), 7.0)
                    fields(x, y, z, p, c, oc, seed, o)
                    R = np.sqrt(x * x + y * y)
                    for m in range(3):
                        em = o[0] * E[0, m] + o[1] * E[1, m] + o[2] * E[2, m] + o[3] * E[3, m] + o[4] * E[4, m]
                        ka = o[5] * kap[m]
                        em += ka * J0[m] * np.exp(-R / p[1])
                        x_ = ka * dt; e_ = np.exp(-x_)
                        col[m] += tr[m] * em * ((1 - e_) / ka if x_ > 1e-4 else dt)
                        tr[m] *= e_
            for m in range(3): img[iy, ix, m] = col[m]; Tr[iy, ix, m] = tr[m]
    return img, Tr


@njit(parallel=True, fastmath=True, cache=True)
def point_tau(pts, toeye, p, c, seed, k, rmax):
    out = np.zeros(len(pts))
    for i in prange(len(pts)):
        o = np.zeros(6); L = min(rmax, 5 * p[4] / max(abs(toeye[2]), .06)); s = 0.0
        for j in range(40):
            f = (j + .5) / 40
            t = L * f * f
            fields(pts[i, 0] + toeye[0] * t, pts[i, 1] + toeye[1] * t, pts[i, 2] + toeye[2] * t, p, c, 4.0, seed, o)
            s += o[5] * 2 * f * L / 40
        out[i] = s * k
    return out


def setup(g):
    seed = int(g["id"]) & 0xFFFFFFF
    h = lambda lane: float(hash01(seed, lane)[0])
    P, T, now, zf = g["past"], census.times(), g["t"], g["metals"]
    quiet = 1 / (1 + np.exp((g["offset"] + 1.0) / .18))
    # light and scale length of three ages, straight from the past
    oldc, midc, bul, rr = np.zeros(3), np.zeros(3), np.zeros(3), np.zeros((2, 2))
    nstep = int(np.searchsorted(T, now - 1e-9)); lm = np.clip((np.log10(g["stars"]) - 9.6) / 1.6, 0, 1); rich = .5 * lm * lm * (3 - 2 * lm)
    formed = brought = 0.
    for k in range(min(nstep, len(P["rate"]))):
        a, b = max(now - min(T[k + 1], now), 0) * 1e9, (now - T[k]) * 1e9
        fe = 1.15 * (P["oxygen"][k] - 8.69) + rich
        for lo, hi, i in ((max(a, 2e9), b, 0), (max(a, 1e8), min(b, 2e9), 1)):
            if hi <= lo: continue
            q = light(P["rate"][k], lo, hi, fe); w = q[1]
            if i == 0: oldc += q * (1 - P["centre"][k]); bul += q * P["centre"][k]
            else: midc += q
            rr[i] += w * np.log(max(P["disc"][k], .02)), w
        brought += P["brought"][k]
    allold = oldc + bul + light(brought / .6 / 1e9, 9e9, 10e9, min(-.2, zf - .2))
    bt = float(g["bulge"])
    oldc, bul = allold * (1 - bt), allold * bt
    if bt > .7: bul, midc = bul + .8 * midc, .2 * midc
    r0, r1 = (np.exp(rr[i, 0] / rr[i, 1]) if rr[i, 1] > 0 else g["discScale"] for i in (0, 1))
    # keep the record's half-light size: the layers share its scale
    f = g["discScale"] / max(1e-3, (oldc[1] * r0 + midc[1] * r1) / max(1e-30, oldc[1] + midc[1])); r0, r1 = np.clip(r0 * f, .5 * g["discScale"], 2 * g["discScale"]), np.clip(r1 * f, .5 * g["discScale"], 2 * g["discScale"])
    fe = 1.15 * (g["oxygen"] - 8.69) + rich
    young, neb = light(g["sfr"], 0, 1e8, fe), light(g["sfr"], 0, 1e8, fe, CUMN)
    un = 1 - g["settled"]
    Rd = r1; arms = int(g["arms"])
    flat = g["thickness"] * g["discScale"]
    p = np.zeros(NP)
    # gas lies as low as its own turbulence lets it: a thin lane only in fast, calm discs (Dalcanton et al. 2004)
    # Full of gas and dust, a restless disc wears its dust outside its stars: it reddens like a screen (Calzetti 1997), not greys.
    dusty = np.clip((g["av"] - .8) / 1.4, 0, 1)
    order = 1.2 * g["speed"] / 1.25 / g["dispersion"]; calm = np.clip((order - 9) / 9, 0, 1)
    p[:5] = r0, r1, r1 * 1.12, flat * .8, flat * (.95 - .62 * calm + .50 * (1 - calm) * dusty)
    p[5], p[6], p[7] = arms, 1 / np.tan(np.radians(g["pitch"])), g["armStrength"] * (1 - .6 * quiet)
    p[8] = .75 + .5 * un + .35 * g["flocculence"]
    p[9] = .9 * un + .5 * min(g["disturbed"], 1) + .04; p[10] = (.55 * un + .5 * g["disturbed"]) * h(3)
    p[11] = g["bar"] * (1 - .3 * bt); p[12] = max(g["barLength"], .2 * Rd); p[13] = 2 * np.pi * h(4)
    p[14] = g["bulgeRadius"] / (1.82 if bt > .5 else 1.6); p[15] = g["spheroidAxis"] if bt > .5 else .65 + .3 * h(5)
    p[16] = 1.55 if bt > .5 else 1.75
    p[17], p[18], p[19] = .55 * g["ring"], (1.15 * g["barLength"] if g["bar"] else (1.2 + h(6)) * Rd), g["outerRing"]
    p[20] = 1.6 * g["disturbed"] * (g["disturbed"] > .25); p[21] = (1 - un) * (np.clip(.85 * p[6], 1.4, 3.2) if arms else .3 + 1.1 * np.clip((np.log10(g["stars"]) - 8.9) / .9, 0, 1)) * (1 if h(7) < 2 else -1); p[22] = .75 * bt ** .4 * (1 - un)
    slow = np.clip((np.log10(g["stars"]) - 8.9) / .9, 0, 1) if arms == 0 else 1.      # small discs turn like a wheel: nothing draws their gas out
    p[29] = np.clip((g["settled"] - .35) / .5, 0, 1) * .75 * slow; p[30] = .35 + .65 * h(8); p[31] = .25 + .35 * (1 - calm)
    p[9] += .22 * (1 - calm)
    p[23] = g["gasScale"]; p[24] = quiet; p[25] = 0; p[26] = 1.15 + .35 * (1 - un)
    # clumps: few and big where discs are restless, small knots in dwarfs
    nc = 9 if g["clumpy"] > .15 or g["settled"] < .6 else 0
    if quiet >= .9: nc = 0
    c = np.zeros((nc, 5))
    if nc:
        R = Rd * (.35 + 2.1 * hash01(seed, 20, nc)); a = 2 * np.pi * hash01(seed, 21, nc); m = np.minimum(hash01(seed, 22, nc) ** -.8, 9); m /= m.sum()
        s = Rd * (.10 + .20 * min(1, g["clumpy"])) * (m / m.max()) ** .33 * (.8 + .5 * hash01(seed, 23, nc))
        c[:] = np.stack([R * np.cos(a), R * np.sin(a), .5 * p[4] * gauss(seed, 24, nc), s, m], 1)
        p[25] = min(.6, .75 * g["clumpy"])
    p[28] = max(.5 * un, min(.6, 1.3 * (g["clumpy"] - .12)))
    box = max(7.5 * max(Rd, r0), (30 if bt > .3 else 12) * p[14])
    zmax = min(box, max(6 * max(p[3], p[4]) * (1 + 3.2 * p[31]), (30 if bt > .3 else 12) * p[14] if bt > .04 else 0))
    if p[20] > 0: box *= 1.5
    p[27] = box
    vol = volumes(p, c, seed, 72, box, zmax)
    # dust per area: the record's mass; A_V = 1.086 * 7.3 * Msun/pc2
    kap = 7.3e-6 * g["dust"] * KRGB / KRGB[1] / max(vol[5], 1e-30)
    # Clouds the young sit in: the record's own depth. Its youngest tenth is buried, stars of 10 to 100 Myr half freed.
    bury = 10 ** (-.4 * g["birthAv"] * KRGB / KRGB[1]); own = .4 * bury + .6 * bury ** .45
    pts, knots = .12, .55                                         # share of young starlight in clusters drawn as points
    E = np.stack([oldc / vol[0], midc / vol[1], bul / vol[2], young * own * (1 - pts) / max(vol[3], 1e-30), neb * own * (1 - knots) / max(vol[4], 1e-30)])
    tau0 = kap[1] * vol[5] / (4 * np.pi * Rd * Rd)
    J0 = .5 * (oldc + midc + bul * .3 + young * own) / (4 * np.pi * 2 * np.pi * Rd * Rd) / (1 + 1.6 * tau0 * KRGB / KRGB[1]) * 2.2          # deep in dust the light that scatters is dim and red
    return dict(p=p, c=c, seed=seed, E=E, kap=kap, J0=J0, box=box, zmax=zmax, young=young * own * pts, knot=neb * own * knots, quiet=quiet, g=g)


def view(incl, roll):
    i = np.radians(incl); d = np.array([np.sin(i), 0, -np.cos(i)])      # from eye into the scene
    r = np.array([0., 1, 0]); u = np.cross(r, d) * -1; c, s = np.cos(roll), np.sin(roll)
    return d, c * r + s * u, -s * r + c * u


def clusters(s, n):
    g, p, c, seed = s["g"], s["p"], s["c"], s["seed"]
    R = p[2] * -np.log(hash01(seed, 31, n) * hash01(seed, 32, n) + 1e-12) * .85; a = 2 * np.pi * hash01(seed, 33, n)
    if p[5]:
        j = np.floor(hash01(seed, 34, n) * p[5]); on = hash01(seed, 35, n) < .75 * min(1, p[7] + .2)
        a = np.where(on, p[13] - p[6] * np.log(R / p[1] + .1) + (2 * np.pi * j + .38 * gauss(seed, 36, n)) / p[5], a)
        inner = p[12] * .85 if p[11] else 0; R = np.where(R < inner, inner * (1 + .1 * gauss(seed, 37, n)), R)
    x = np.stack([R * np.cos(a), R * np.sin(a), .5 * p[4] * gauss(seed, 38, n)], 1)
    if len(c) and p[25] > 0:
        inn = hash01(seed, 39, n) < .75 * p[25]; k = np.minimum(np.searchsorted(np.cumsum(c[:, 4]), hash01(seed, 40, n)), len(c) - 1)
        off = np.stack([gauss(seed, 41 + q, n) for q in range(3)], 1) * c[k, 3:4] * [.9, .9, .4]; x = np.where(inn[:, None], c[k, :3] + off, x)
    L = np.minimum(hash01(seed, 45, n) ** -.95, n / 18) * np.exp(-(np.hypot(x[:, 0], x[:, 1]) / (3.1 * p[1])) ** 6) + 1e-9; return x, L / L.sum()


def render(g, px, half=None, incl=None, roll=None, ss=2, steps=96):
    """Linear RGB (light per kpc2) and transmission at px kpc a pixel."""
    s = setup(g); seed = s["seed"]
    incl = np.degrees(np.arccos(hash01(seed, 60)[0])) if incl is None else incl
    roll = 2 * np.pi * hash01(seed, 61)[0] if roll is None else roll
    half = half or min(s["box"], 5.2 * g["radius"] + .3)
    N = max(8, int(np.ceil(half / px)) * 2); d, r, u = view(incl, roll)
    def grid(n, q, m):
        a = march(n * m, n * m, q / m, d, r, u, s["p"], s["c"], seed, s["E"], s["kap"], s["J0"], steps, s["box"], s["zmax"])
        return [v.reshape(n, m, n, m, 3).mean((1, 3)) for v in a]
    # the faint outskirts are smooth: three times coarser there, blended over a fifth of the inner half-width
    inner = int(np.ceil(3.0 * g["radius"] * (1.5 if g["disturbed"] > .25 else 1) / px / 3)) * 6; f3 = 2 if s["quiet"] > .9 else 3
    if s["quiet"] > .9: inner = min(inner, 6 * int(np.ceil(1.0 * g["radius"] / px / 3)))
    if inner < .75 * N and N > 60:
        N = int(np.ceil(N / (2 * f3))) * 2 * f3; from scipy.ndimage import zoom
        img, tr = (np.stack([zoom(v[..., k], f3, order=1, grid_mode=True, mode="nearest") for k in range(3)], -1) for v in grid(N // f3, px * f3, 1))
        a, b = grid(inner, px, ss); o = (N - inner) // 2; q = np.hypot(*(np.mgrid[:inner, :inner] - inner / 2 + .5)) / (inner / 2); e = np.clip((1 - q) / .2, 0, 1)[..., None]; e = e * e * (3 - 2 * e)
        w = (slice(o, o + inner),) * 2; img[w] += e * (a - img[w]); tr[w] += e * (b - tr[w])
    else: img, tr = grid(N, px, ss)
    if s["quiet"] < .9:
        n = int(np.clip(700 * (g["sfr"] / .05) ** .7, 150, 9000)); x, L = clusters(s, n); tau = point_tau(x, -d, s["p"], s["c"], seed, s["kap"][1], s["box"])
        dim = np.exp(-tau[:, None] * s["kap"] / s["kap"][1]) / px**2
        # a cluster spreads and fades as it ages; the youngest fifth light nebulae
        age = hash01(seed, 46, n); L2 = L * (1.6 - 1.2 * age); L2 /= L2.sum()
        X, Y = (x @ r) / px + N / 2 - .5, N / 2 - .5 - (x @ u) / px
        deposit(img, X, Y, L2[:, None] * s["young"] * dim * (1 + np.array([[-.10, 0, .14]]) * (1 - 2 * age[:, None])), np.maximum((.010 + .05 * age) / px, .42))
        t = age < .2; w = L[t] / L[t].sum()
        size = (.03 + .09 * (w / w.max()) ** .33) * (.7 + .8 * hash01(seed, 47, n)[t])
        for f_, k_ in ((.5, .55), (.5, 1.3)):                         # bright core, faint skirt
            deposit(img, X[t], Y[t], f_ * w[:, None] * s["knot"] * dim[t], np.maximum(k_ * size / px, .42))
    return img, tr, dict(s, incl=incl, half=half)


@njit(fastmath=True, cache=True)
def _deposit(img, x, y, c, s):
    H, W = img.shape[:2]
    for i in range(len(x)):
        k = int(np.ceil(3.2 * s[i])) + 1; X, Y = int(np.round(x[i])), int(np.round(y[i])); q = 1 / (2 * s[i] * s[i]); t = 0.0
        for a in range(-k, k + 1):
            for b in range(-k, k + 1): t += np.exp(-q * ((X + b - x[i]) ** 2 + (Y + a - y[i]) ** 2))
        for a in range(max(-k, -Y), min(k + 1, H - Y)):
            for b in range(max(-k, -X), min(k + 1, W - X)):
                w = np.exp(-q * ((X + b - x[i]) ** 2 + (Y + a - y[i]) ** 2)) / t
                for m in range(3): img[Y + a, X + b, m] += w * c[i, m]


def deposit(img, x, y, c, s):
    """Soft round dots of true total light."""
    ok = (x > -60) & (y > -60) & (x < img.shape[1] + 60) & (y < img.shape[0] + 60)
    _deposit(img, x[ok], y[ok], np.ascontiguousarray(np.broadcast_to(c, (len(x), 3))[ok]), np.broadcast_to(s, len(x))[ok].astype(float))
