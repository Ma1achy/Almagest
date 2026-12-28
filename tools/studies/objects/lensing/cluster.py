"""Cosmic-distance scenes: rich clusters and ring galaxies, through the same path.trace as holes.

Flat comoving space in Mpc along +z. Sources are galaxies on a few comoving distances; each is drawn
where the bent path crosses its distance, so different distances get different bends by themselves.
"""
import math
import json
from pathlib import Path
import subprocess
import numpy as np
from numba import njit, prange
import masses as M
import path as P
from scene import _h, fbm, planck, tone

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})
ARCSEC = math.pi / 648000


def distances(zl, mass):
    tool = Path(__file__).resolve().parents[1] / "universe" / "history.mjs"
    request = json.dumps(dict(lens=zl, massSolar=mass, sources=ZS))
    return json.loads(subprocess.check_output(["node", tool, "--lens"], input=request.encode()))


def member_mass(sig):
    """Bergamini 2019 scaling as quoted in lensing.md 1.2: total mass and cut radius (kpc)."""
    return 3.5e11 * (sig / 220) ** 4.43, 10.1 * (sig / 220) ** 2.43


class Cluster:
    def __init__(s, zl=0.35, m200=1.4e15, c=5.5, n=90, seed=4, bcg=1.3e12, second=0.22, stars=True, subhaloes=True, q=0.78, bcg_a=0.018, bcg_re=0.030):
        rng = np.random.default_rng(seed)
        geometry = distances(zl, m200)
        s.sources = np.array(geometry["sourcesMpc"])
        s.D = geometry["lensMpc"]; s.zl = zl; k = 1 + zl       # comoving size and mass factor
        s.L = P.Lenses(); s.light = []
        r200 = geometry["r200Kpc"] / 1e3
        def halo(m, cc, pos, qq, ang):
            r = r200 * (m / m200) ** (1 / 3)
            t = M.nfw(m * M.MSUN_MPC * k, cc, r * k, 12, (2e-3, 25))
            s.L.extended((pos[0] * k, pos[1] * k, s.D), t, qq, (math.cos(ang), math.sin(ang), 0), plane=1)
        f = 0.03 * n / 90 if subhaloes else 0
        halo(m200 * (1 - second - f), c, (0, 0), q, 0.5)
        if second: halo(m200 * second, 6.5, (0.17, 0.10), 0.8, 1.2)
        gal = [(0, 0, 330.0, 0.8, 0.5)]
        if second: gal.append((0.17, 0.10, 290.0, 0.8, 1.2))
        for i in range(n if subhaloes else 0):
            R = 0.6 * rng.random() ** 0.75 + 0.015; a = rng.random() * 6.2832
            sg = 220 * (0.10 + rng.exponential(0.28)) ** 0.28 * (1 if rng.random() < .9 else 1.12) * 0.9
            gal.append((R * math.cos(a), 0.85 * R * math.sin(a), sg, 0.6 + 0.4 * rng.random(), rng.random() * 3.1416))
        for i, (x, y, sg, qq, ang) in enumerate(gal):
            m, cut = member_mass(sg)
            if i == 0 or (second and i == 1):
                if not stars: continue
                t = M.hernquist(bcg * (1 if i == 0 else 0.5) * M.MSUN_MPC * k, bcg_a * k, 8)
            else:
                t = M.dpie(m * M.MSUN_MPC * k, 1e-4 * k, cut / 1e3 * k, 7)
            s.L.extended((x * k, y * k, s.D), t, qq, (math.cos(ang), math.sin(ang), 0), plane=1)
            if stars:
                re = (bcg_re if i == 0 else 0.022) if i < (2 if second else 1) else 0.0042 * (sg / 200) ** 1.6
                s.light.append((x * k, y * k, re * k, qq, ang, (0.9 if i < 2 else 2.6), 3900 + 500 * rng.random()))
        s.light = np.array(s.light) if s.light else np.zeros((0, 7))
    def arrays(s): return s.L.arrays()


@njit(**FM)
def src(x, y, D, lay, seed, dens, out):
    """Background galaxy light at comoving place (x,y) of source layer lay (angles x/D, y/D)."""
    cell = (3.4, 2.6, 2.2, 1.9, 1.7, 1.5)[lay] * ARCSEC * D
    u, v = x / cell, y / cell
    i, j = int(math.floor(u)), int(math.floor(v))
    out[0] = out[1] = out[2] = 0.0
    for p in range(-1, 2):
        for q in range(-1, 2):
            a, b = i + p, j + q
            if _h(a, b, lay, seed) > dens: continue
            cx, cy = a + _h(a, b, lay, seed + 1), b + _h(a, b, lay, seed + 2)
            re = 0.040 + 0.13 * _h(a, b, lay, seed + 3) ** 2
            th = 6.2832 * _h(a, b, lay, seed + 4); ax = 0.35 + 0.6 * _h(a, b, lay, seed + 5)
            c, s = math.cos(th), math.sin(th)
            dx, dy = u - cx, v - cy
            X, Y = (c * dx + s * dy) / re, (-s * dx + c * dy) / (re * ax)
            r = math.sqrt(X * X + Y * Y)
            if r > 5: continue
            k = _h(a, b, lay, seed + 6)
            red = k < 0.22
            br = (0.30 + 0.9 * _h(a, b, lay, seed + 7) ** 2) * (0.85, 0.75, 0.62, 0.52, 0.42, 0.34)[lay]
            T = (4300.0 if red else 6800 + 7000 * _h(a, b, lay, seed + 8)) * (1.0, 0.95, 0.9, 0.85, 0.75, 0.62)[lay]
            if red: f = br * math.exp(-1.7 * r) * (1 + 2.5 * math.exp(-5 * r))
            else:
                n = fbm(X, Y, k * 90, 1.1, 0.0, seed, 3)
                f = 0.8 * br * math.exp(-1.25 * r) * math.exp(2.2 * n) * (1 + 0.8 * math.exp(-5 * r))
            nz = planck(T, 1) + 1e-6
            f *= min((5 - r) / 2.5, 1.0)                # soft outline
            for e in range(3): out[e] += f * (planck(T, e) / nz) ** 0.8


@njit(parallel=True, cache=True)
def render(L, T, light, Dl, chis, cx, cy, pix, w, h, ss, bend, seed, dens, lum, extra):
    """cx, cy: centre in arcsec; pix in arcsec."""
    im = np.zeros((h, w, 3))
    opt = P.FAST
    for j in prange(h):
        V = np.empty((4 * L.shape[0] + 8, 10)); KN = np.empty((1, 13)); o = np.empty(3)
        x0 = np.zeros(3)
        for i in range(w):
            for k in range(ss * ss):
                tx = (cx + (i + (k % ss + 0.5) / ss - w / 2) * pix) * ARCSEC
                ty = (cy - (j + (k // ss + 0.5) / ss - h / 2) * pix) * ARCSEC
                d = P.nrm(np.array([tx, ty, 1.0]))
                if bend: n, st, _, _, _ = P.trace(x0, d, L, T, V, KN, opt)
                else: n = 1; st = 0; V[0, :3] = 0; V[0, 3:6] = d
                X, Y = tx * Dl, ty * Dl
                tr = 1.0
                for g in range(light.shape[0]):
                    q = light[g]
                    dx, dy = X - q[0], Y - q[1]
                    c, s = math.cos(q[4]), math.sin(q[4])
                    r = math.sqrt((c * dx + s * dy) ** 2 + ((-s * dx + c * dy) / q[3]) ** 2) / q[2]
                    if r < 14:
                        f = lum * q[5] * math.exp(-7.67 * ((r + 0.004) ** 0.25 - 1)) * 0.10 * max(1 - r / 14, 0.0)
                        nz = planck(q[6], 1)
                        for b in range(3): im[j, i, b] += f * planck(q[6], b) / nz / (ss * ss)
                if st: continue
                leg = 0
                for lay in range(chis.shape[0]):
                    z = chis[lay]
                    while leg + 1 < n and V[leg + 1, 2] < z: leg += 1
                    t = (z - V[leg, 2]) / V[leg, 5]
                    src(V[leg, 0] + V[leg, 3] * t, V[leg, 1] + V[leg, 4] * t, z, lay, seed, dens, o)
                    for b in range(3): im[j, i, b] += o[b] / (ss * ss)
                    for g in range(extra.shape[0]):         # named sources: x", y", layer, r_e", T, brightness, axis ratio
                        q = extra[g]
                        if int(q[2]) != lay: continue
                        dx = ((V[leg, 0] + V[leg, 3] * t) / z / ARCSEC - q[0]) / q[3]; dy = ((V[leg, 1] + V[leg, 4] * t) / z / ARCSEC - q[1]) / (q[3] * q[6])
                        r = math.sqrt(dx * dx + dy * dy)
                        if r < 6:
                            f = q[5] * min((6 - r) / 3, 1.0) * math.exp(-1.4 * r) * (1 + 3 * math.exp(-6 * r)) * math.exp(1.8 * fbm(dx, dy, 3.3, 1.3, 0.0, seed, 4)) / (ss * ss)
                            for b in range(3): im[j, i, b] += f * (planck(q[4], b) / planck(q[4], 1)) ** 0.8
    return im


ZS = (0.75, 1.1, 1.6, 2.2, 3.2, 5.0)


def picture(cl, fov=100.0, w=1200, h=900, centre=(0, 0), bend=True, ss=2, seed=11, dens=0.34, lum=1.0, extra=None):
    L, T = cl.arrays()
    return render(L, T, cl.light, cl.D, cl.sources, centre[0], centre[1], fov / w, w, h, ss, bend, seed, dens, lum, np.zeros((0, 7)) if extra is None else np.array(extra, float))


def behind(cl, x, y, lay):
    """Where on source layer `lay` the picture position (x, y) arcsec comes from, in arcsec."""
    L, T = cl.arrays(); d = np.array([x * ARCSEC, y * ARCSEC, 1.0]); d /= np.linalg.norm(d)
    st, p, e, _, _ = P.final(np.zeros(3), d, L, T, P.FAST); z = cl.sources[lay]
    q = p + e * (z - p[2]) / e[2]
    return q[0] / z / ARCSEC, q[1] / z / ARCSEC
