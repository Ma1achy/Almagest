"""A cloud's edge lit by a hot star: one physical volume, its light by the exact solvers and by the tables.

The volume is a stack of planes through or beside the star. Star columns are followed inside each plane (APPROXIMATE for planes
off the star: the slant is kept in the distance, not in the path). The gas is a still, not a flow: the cloud's skin is where a
fixed column has boiled off, and the ionised gas in front of it has the density that uses up the light (OURS).
Run: python scene.py out/name.npz [width] [planes] [exact 0/1]
"""
import json, os, sys, time
import numpy as np
import matter as m, solve as so, chem as c, sheets as s, bands as bd
from solve import njit, prange
PC = 3.0857e18; Q0 = 10 ** 49.1; TSTAR = 38000.; WIDTH_PC = 2.4; G_1PC = 2.6e3; CAB, OAB = 1.6e-4, 3.2e-4; SEED = 11
AV_H = 1 / 1.87e21                                               # magnitudes per H (Bohlin, Savage & Drake 1978)
AB = np.array([m.ORION[e] for e in m.EL])
# ------------------------------------------------------------ noise
@njit(cache=True)
def _h(i, j, k, sd):
    h = np.uint32(i * 374761393 + j * 668265263 + k * 2147483647 + sd * 1274126177); h = np.uint32((h ^ (h >> np.uint32(13))) * np.uint32(1274126177)); h = np.uint32((h ^ (h >> np.uint32(15))) * np.uint32(2246822519)); return h ^ (h >> np.uint32(16))
@njit(cache=True)
def noise(x, y, z, sd):
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); fx, fy, fz = x - i, y - j, z - k; o = 0.
    u, v, w = (fx ** 3 * (fx * (fx * 6 - 15) + 10), fy ** 3 * (fy * (fy * 6 - 15) + 10), fz ** 3 * (fz * (fz * 6 - 15) + 10))
    for a in range(2):
        for b in range(2):
            for d in range(2):
                h = int(_h(i + a, j + b, k + d, sd)); t = (h & 1023) / 1023. * 2 * np.pi; q = ((h >> 10) & 1023) / 511.5 - 1; r = np.sqrt(max(1 - q * q, 0.))
                o += (u if a else 1 - u) * (v if b else 1 - v) * (w if d else 1 - w) * (np.cos(t) * r * (fx - a) + np.sin(t) * r * (fy - b) + q * (fz - d))
    return o * 1.55
@njit(cache=True)
def fbm(x, y, z, sd, n, gain):
    o = 0.; a = 1.; t = 0.
    for i in range(n): o += a * noise(x, y, z, sd + i); t += a * a; a *= gain; x, y, z = 2.03 * (.8 * x + .6 * y), 2.03 * (-.6 * x + .8 * y) + 7.1, 2.03 * z + 3.7
    return o / np.sqrt(t)
@njit(cache=True)
def cloud(x, y, z, fine):
    """Hydrogen density of the unlit cloud (cm-3); x to the right, y down, z away, in pc."""
    wx = .16 * fbm(1.7 * x, 1.7 * y, 1.7 * z, 31, 4, .5); wy = .16 * fbm(1.7 * x + 9, 1.7 * y, 1.7 * z, 41, 4, .5)
    d = .62 * (x - 1.18) + .80 * (y - .62) + .25 * abs(z) ** 1.5 + wx + wy; X, Y = x + wx, y + wy
    f = fbm(2.6 * X, 2.6 * Y, 2.6 * z, 1, fine, .62); r = 1 - abs(fbm(3.4 * X + 5, 3.4 * Y, 3.4 * z, 61, fine - 1, .6)) * 1.9
    return np.exp(np.log(5200.) + 1.45 * f + .9 * r - .7) / (1 + np.exp(-(d + .02) / .05)) + 4.
# ------------------------------------------------------------ light and matter along rays from the star, one plane
@njit(cache=True, parallel=True)
def gas(z, W, H, px, xs, ys, fine):
    """Log density of the unlit cloud and the texture of its ionised skin, on the picture's grid."""
    n0 = np.zeros((H, W), np.float32); q = np.zeros((H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            x, y = (i + .5) * px, (j + .5) * px; n0[j, i] = np.log(cloud(x, y, z, fine)); q[j, i] = fbm(5 * x, 5 * y, 5 * z, 91, fine, .6)
    return n0, q
@njit(cache=True)
def _bil(A, x, y):
    H, W = A.shape; x = min(max(x, 0.), W - 1.001); y = min(max(y, 0.), H - 1.001); i, j = int(x), int(y); f, g = x - i, y - j
    return (1 - g) * ((1 - f) * A[j, i] + f * A[j, i + 1]) + g * ((1 - f) * A[j + 1, i] + f * A[j + 1, i + 1])
@njit(cache=True, parallel=True)
def plane(z, L0, tex, px, xs, ys, nth, nr, dr):
    """Fields on (angle, radius): density, share of ionising light left (0 in neutral gas), G, T, H2 share, C+, CO, ice, Av from the
    star. Rays stop at the picture's edge."""
    F = np.zeros((9, nth, nr), np.float32); H, W = L0.shape; aB = 2.59e-13 * .8 ** -.83
    for t in prange(nth):
        th = 2 * np.pi * (t + .5) / nth; cx, sy = np.cos(th), np.sin(th); n0 = np.zeros(nr); N = 0.; end = nr; front = -1
        for i in range(nr):
            r = (i + .5) * dr; x, y = (xs + r * cx) / px - .5, (ys + r * sy) / px - .5
            if x < -3 or y < -3 or x > W + 2 or y > H + 2: end = i; break
            n0[i] = np.exp(_bil(L0, x, y))
            if front < 0:
                N += n0[i] * dr * PC
                if N > 5.5e21 * (.12 + r * r / (r * r + .6)): front = i
        hit = front >= 0
        if not hit: front = end
        rf = (front + .5) * dr; R2f = rf * rf + z * z; h = .11 * max(np.sqrt(R2f), .2); absorbed = 1e-9; nII = 0.
        if hit: nII = np.sqrt(Q0 / (4 * np.pi * R2f * PC * PC) / (aB * h * PC * .5))
        for i in range(front):
            r = (i + .5) * dr; e = (rf - r) / h; q = _bil(tex, (xs + r * cx) / px - .5, (ys + r * sy) / px - .5); R2 = r * r + z * z
            # A wind keeps the gas round the star thin.
            n0[i] = (38. + nII * (.72 * np.exp(-e) + .28 / (1 + e) ** 2)) * np.exp(.55 * q) * (.04 + .96 * (1 - np.exp(-(R2 / .16) ** 1.5))); absorbed += aB * n0[i] ** 2 * 4 * np.pi * R2 * dr * PC ** 3
        k = min(np.sqrt(.985 * Q0 / absorbed), 3.) if hit else min(1., np.sqrt(.97 * Q0 / absorbed)); left = 1.; Av = 0.; NH2 = 0.; NCO = 0.
        for i in range(end):
            r = (i + .5) * dr; R2 = r * r + z * z
            if i < front and left > 2e-3:
                n = n0[i] * k; F[0, t, i] = n; F[1, t, i] = left; left -= aB * n * n * 4 * np.pi * R2 * dr * PC ** 3 / Q0; F[2, t, i] = G_1PC / R2 * np.exp(-1.8 * Av); F[3, t, i] = 8000.; F[8, t, i] = Av; Av += n * dr * PC * AV_H * .5
            else:
                n = n0[i] if i >= front else n0[i] * k * 20; Av += .5 * n * dr * PC * AV_H; G = G_1PC / R2 * np.exp(-1.8 * Av) + .5; x2 = c.h2_share(n, G, NH2)
                cp, cn, co = c.carbon(n, G, Av, x2, CAB, OAB, NH2, NCO, 30.); fz = c.ice(n, G, OAB, 30., 12.2 * G ** .2 + 5.)
                F[0, t, i], F[2, t, i], F[4, t, i], F[5, t, i], F[6, t, i], F[7, t, i], F[8, t, i] = n, G, x2, cp, co * (1 - .55 * fz), fz, Av
                dN = n * dr * PC; NH2 += .5 * x2 * dN; NCO += CAB * co * dN; Av += .5 * dN * AV_H
        for i in range(end, nr):
            for f in range(9): F[f, t, i] = F[f, t, end - 1]
    return F
@njit(cache=True, parallel=True)
def to_image(F, xs, ys, W, H, px, dr):
    """Polar fields on the picture's grid. Ionised and neutral gas are not blended: a pixel takes the kind of its nearest cell."""
    nf, nth, nr = F.shape; O = np.zeros((nf, H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            x, y = (i + .5) * px - xs, (j + .5) * px - ys; r = np.sqrt(x * x + y * y) / dr - .5; t = (np.arctan2(y, x) / (2 * np.pi)) % 1. * nth - .5
            r = min(max(r, 0.), nr - 1.001); a = int(r); f = r - a; b = int(np.floor(t)); g = t - b; b0, b1 = b % nth, (b + 1) % nth; near = F[1, b1 if g > .5 else b0, a + (f > .5)] > 0; w = 0.
            for p, q, wt in ((b0, a, (1 - f) * (1 - g)), (b0, a + 1, f * (1 - g)), (b1, a, (1 - f) * g), (b1, a + 1, f * g)):
                if (F[1, p, q] > 0) == near:
                    w += wt
                    for k in range(nf): O[k, j, i] += wt * F[k, p, q]
            for k in range(nf): O[k, j, i] /= w
            if not near: O[3, j, i] = c.pdr_T(float(O[0, j, i]), float(O[2, j, i]), float(O[4, j, i]), CAB * float(O[5, j, i]), OAB, float(O[8, j, i]))
    return O
# ------------------------------------------------------------ the pictures' bands
LINE_BANDS = ["nb.sii", "nb.ha", "nb.oiii", "sdss.i", "sdss.r", "sdss.g", "jwst.nircam.f187n", "jwst.nircam.f212n", "jwst.nircam.f335m", "jwst.miri.f770w", "h2.line"]
RADIO = ["CO10", "CO32", "HCO10", "ff10GHz", "CII158", "HI21"]
KEXT = np.array([.74, .82, 1.13, .60, .85, 1.18, .145, .115, .058, .05, .115])     # A(band)/A(V): Fitzpatrick 1999, silicate-free mid-infrared (PRIOR)
WL = bd.matrix(LINE_BANDS, so.UM) * 1e-4 / m.C                     # line erg to band-mean per Hz
WH2 = bd.matrix(LINE_BANDS, [m.h2_um(k) for k in m.H2L]) * 1e-4 / m.C; H2ON = [k for i, k in enumerate(m.H2L) if WH2[:, i].max() > 0]; WH2 = WH2[:, [i for i, k in enumerate(m.H2L) if k in H2ON]]
def _dust():
    """Band light of dust per H against the field (Draine & Li 2007 set already in the engine), normal and nearly free of PAHs."""
    d = json.load(open(os.path.join(m.PHYS, "dust-ir.json"))); lam = np.array(d["lambdaUm"]); U = np.array(d["log10U"]); P = np.array(d["powerPerH"]); L = np.array(d["log10LnuPerP"]); L = L.reshape(len(U), len(d["qPAH"]), len(lam)) if L.shape[:2] == (len(U), len(d["qPAH"])) else np.transpose(L, (1, 0, 2))
    out = np.zeros((2, len(U), len(LINE_BANDS)))
    for a, q in enumerate((6, 0)):
        for b, n in enumerate(LINE_BANDS):
            x, t, _ = bd.CURVES[n]
            if x[0] < 1. or n == "h2.line": continue          # the last band is the bare H2 line: no grains, no starlight
            w = t / x; f = 10 ** np.array([np.interp(np.log(x), np.log(lam), L[u, q]) for u in range(len(U))]); out[a, :, b] = np.trapezoid(f * w, x, axis=1) / np.trapezoid(w, x) * P[:, q]
    return U, out
DU, DB = _dust()
E_, NU, A_, QR = so.rotor("CO", 10); EH, NUH, AH, QH = so.rotor("HCO+", 10)
def radio_exact(T, n2, X, dv, pack):
    """erg/s per molecule. X: molecules per cm3 over the velocity gradient (km/s per cm)."""
    return so.rotor_lines(T, n2, X, *pack)[0]
SRC = s.Source("star", TSTAR); AX = s.Axes(25, 19, rows=np.linspace(0, 12, 8)); GT = [np.linspace(.85, 2.7, 17), np.linspace(0, 6.2, 17), np.linspace(11, 18.5, 17)]; HT = [np.linspace(1., 4., 65), np.linspace(1, 6.5, 17), np.linspace(0, 1, 5)]
def tables():
    """The palettes of this object: ionised gas (3 axes), two rotors, warm H2 and the H2 cascade."""
    L = s.library(SRC, AX, AB) @ WL.T; M = [10 ** g.ravel() for g in np.meshgrid(*GT, indexing="ij")]; sh = [len(g) for g in GT] + [-1]
    co = so.rotor_lines(*M, E_, NU, A_, QR)[0][:, [0, 2]].reshape(sh); hc = so.rotor_lines(M[0], M[1], M[2] / 1e4, EH, NUH, AH, QH)[0][:, [0]].reshape(sh)
    T, n, x = (g.ravel() for g in np.meshgrid(*HT, indexing="ij")); z = [len(g) for g in HT] + [-1]
    hot = (c.h2_lines(10 ** T, 10 ** n, x, 0 * x, H2ON).T @ WH2.T).reshape(z); casc = ((c.h2_lines(10 ** T, 10 ** n, x, 0 * x + 1., H2ON) - c.h2_lines(10 ** T, 10 ** n, x, 0 * x, H2ON)).T @ WH2.T).reshape(z); return dict(neb=L, co=np.maximum(co, 1e-60), hco=np.maximum(hc, 1e-60), hot=hot, casc=casc)
def light(F, tab, exact, dl):
    """Emission per cm3 [cell, band] (band-mean erg/s/Hz) and radio [cell, 6] (erg/s; HI as atoms) of one plane."""
    n, left, G, T, x2, cp, co, fz, _ = (f.ravel().astype(float) for f in F); N = len(n); J = np.zeros((N, len(LINE_BANDS))); R = np.zeros((N, len(RADIO))); ion = left > 0; ne = ~ion
    # Ionised gas
    phi = F.phi.ravel()[ion]; row = SRC.row(left[ion]); ni = n[ion]; U = np.log10(phi / ni / m.C); v = np.log10(ni)
    if exact:
        for a in range(0, len(ni), 400000): q = slice(a, a + 400000); J[np.flatnonzero(ion)[q]] = so.nebula(phi[q], ni[q], row[q].copy(), SRC.G, SRC.Q, AB, so.NL)[0] @ WL.T
    else: J[ion] = s.read(tab["neb"], (AX.rows, AX.u, AX.v), (row, U, v), "sqrt", True) * (ni * ni)[:, None]
    R[ion, 3] = 6.8e-38 * 8000 ** -.5 * 5.2 * ni ** 2 * 1.1
    # Neutral gas: H2 lines, dust and PAH glow, molecules
    a, g, t, x = n[ne], G[ne], T[ne], x2[ne]; pump = c.PUMP * c.R_H2 * a * (1 - x)
    h = c.h2_lines(t, a, x, pump, H2ON).T @ WH2.T if exact else s.read(tab["hot"], HT, (np.log10(t), np.log10(a), x), "log", False) + pump[:, None] * s.read(tab["casc"], HT, (np.log10(t), np.log10(a), x), "sqrt", True)
    J[ne] += h * a[:, None]; lu = np.log10(np.maximum(G / 1.14, .1))
    for k, w in ((0, ne), (1, ion)):
        for b in range(len(LINE_BANDS)):
            if DB[k, :, b].any(): J[w, b] += np.exp(np.interp(lu[w], DU, np.log(DB[k, :, b] + 1e-60))) * n[w]
    grad = .9 / PC * np.sqrt(np.maximum(a, 1) / 1e3) + 1. / PC; X = CAB * co[ne] * a; use = X > 1e-7; Y = X[use]; r = np.zeros((len(a), 3)); lt, l2 = np.log10(t[use]), np.log10(np.maximum(a * x / 2, 1.))[use]; col = Y / grad[use]; ch = 2e-5 * Y * 1.; cl = ch / grad[use]
    if exact: r[use, :2] = so.rotor_lines(10 ** lt, 10 ** l2, col, E_, NU, A_, QR)[0][:, [0, 2]] * Y[:, None]; r[use, 2] = so.rotor_lines(10 ** lt, 10 ** l2, cl, EH, NUH, AH, QH)[0][:, 0] * ch
    else:
        r[use, :2] = s.read(tab["co"], GT, (lt, l2, np.log10(col)), "sqrt", True) * Y[:, None]; r[use, 2] = s.read(tab["hco"], GT, (lt, l2, np.log10(cl) + 4), "sqrt", True)[:, 0] * ch
    R[ne, 0], R[ne, 1], R[ne, 2] = r.T; cH = 7.6e-10 * (t / 100) ** .14 * (1 - x) + 3.8e-10 * (t / 100) ** .14 * x / 2; R[ne, 4] = so.two_level(a * cH, 2.3e-6, 2 * np.exp(-91.2 / t), 0) * CAB * cp[ne] * a * 2.3e-6 * 1.26e-14; R[ne, 5] = a * (1 - x)
    return J, R
class Fields(np.ndarray): phi = None
def star_nu(um):
    """Star's light, erg/s/Hz, from its ionising rate and temperature."""
    f = lambda nu: 2 * m.H * nu ** 3 / m.C ** 2 / np.expm1(m.H * nu / m.K / TSTAR); nu = np.geomspace(3.288e15, 6e16, 4000); area = Q0 / (np.pi * np.trapezoid(f(nu) / (m.H * nu), nu)); return np.pi * f(m.C / (um * 1e-4)) * area
def run(W=800, nz=32, exact=False, both=False, depth=1.1, fine=7, keep=None):
    H = W * 9 // 16; px = WIDTH_PC / W; xs, ys = .17 * WIDTH_PC, .20 * WIDTH_PC * 9 / 16; GW, GH = int(W * 1.18), int(H * 1.3); rmax = np.hypot(GW * px - xs, GH * px - ys) + 5 * px; nr = int(rmax / px); nth = int(4 * nr)
    tab = tables(); kinds = [False, True] if both else [exact]; B = len(LINE_BANDS); I = {k: np.zeros((H * W, B)) for k in kinds}; Rr = {k: np.zeros((H * W, len(RADIO))) for k in kinds}; tau = np.zeros((H, W)); dz = depth / nz
    um = np.array([bd.CURVES[b][0].mean() for b in LINE_BANDS]); star = np.array([star_nu(u) for u in um]); alb = np.where(um < 1, .62, np.where(um < 2.5, .25, 0.)); alb[LINE_BANDS.index("h2.line")] = 0; tms = 0.; ice = np.zeros((H, W)); mid = None
    yy, xx = np.mgrid[:H, :W]; r2 = ((xx + .5) * px - xs) ** 2 + ((yy + .5) * px - ys) ** 2
    for k in range(nz):
        z = -(depth / 2) + (k + .5) * dz; L0, tex = gas(z, GW, GH, px, xs, ys, fine); F = to_image(plane(z, L0, tex, px, xs, ys, nth, nr, px), xs, ys, W, H, px, px).astype(float).view(Fields); d2 = r2 + z * z; F.phi = Q0 * np.asarray(F[1]) / (4 * np.pi * d2 * PC ** 2); dA = np.asarray(F[0] * np.where(F[1] > 0, .5, 1.)) * dz * PC * AV_H
        for e in kinds:
            J, Rk = light(F, tab, e, dz * PC); Rr[e] += Rk * dz * PC / (4 * np.pi)
            for b in range(B):
                kx = KEXT[b] * .921; t = kx * dA; J2 = J[:, b].reshape(H, W) / (4 * np.pi) + alb[b] * kx * np.asarray(F[0] * np.where(F[1] > 0, .5, 1.)) * AV_H * star[b] * np.exp(-kx * np.asarray(F[8])) / (4 * np.pi * d2 * PC ** 2) / (4 * np.pi)
                I[e][:, b] += (J2 * dz * PC * np.exp(-kx * tau) * np.where(t > 1e-4, -np.expm1(-t) / np.maximum(t, 1e-9), 1)).ravel()
        tau += dA; ice += np.asarray(F[7] * F[0]) * dz * PC * c.ICE_O_SHARE * OAB
        if keep is not None and k == nz // 2: keep.update(F=np.asarray(F), phi=F.phi, dz=dz * PC)
    return dict(I={k: v.reshape(H, W, B).astype(np.float32) for k, v in I.items()}, R={k: v.reshape(H, W, -1).astype(np.float32) for k, v in Rr.items()}, Av=tau.astype(np.float32), ice=ice.astype(np.float32), star=star, xs=xs / px, ys=ys / px, px=px)
if __name__ == "__main__":
    out, W, nz, ex = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]); t = time.time(); k = {}; r = run(W, nz, both=bool(ex), keep=k); print("seconds", round(time.time() - t, 1), flush=True)
    np.savez_compressed(out, Av=r["Av"], ice=r["ice"], star=r["star"], pos=[r["xs"], r["ys"], r["px"]], I=r["I"][False], R=r["R"][False], **(dict(Ix=r["I"][True], Rx=r["R"][True]) if ex else {}), F=k["F"], phi=k["phi"], dz=k["dz"])
