"""The disc as a body: density, motion, source and the front-to-back march along the bent ray.

Radiative transfer. In the gas's own frame d tau = kappa rho nu d(affine), and I/nu^3 is carried:
    I_seen = sum T_k (1 - exp(-d tau_k)) S_k.
All gas is a black body at its own temperature. A layer whose surface has Teff and sends out (1-u+u mu)/(1-u/2) at angle mu is a body with
    T^4 = Teff^4 ((1-u) + u tau)/(1-u/2),      tau = vertical optical depth above the point, u = 0.6 (grey gas).
So a smooth disc gives back the tested flat-surface answer, and lumps, plumes and gaps show the light their own depth
allows: skin dark, body bright.

Light of the hot centre landing on the disc is a source W B(T_c), shadowed by the gas on the way, with the two-stream
answer for a scattering body lit at a slant (derived in the design note)."""
import math
import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
import link, gas as G, swirl as SW, feed as FD, path as P
from model import NR, LT0, LT1

LID = 9.0                                     # nothing of the disc itself above this many heights H
FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})


@njit(**FM)
def lnprof(p, skin):
    """Gas held up by radiation is nearly even in height and ends sharply at Z (Shakura & Sunyaev 1973). Its skin, held by gas and
    magnetic pressure, falls off over `skin` Z: thin near the hole, deep in the cooler outer disc, and steeper again high up as gravity grows with height."""
    return -p * p if p < 1 else -1.0 - (p - 1) / skin - (.6 * (p - 2)**2 if p > 2 else 0.0)


@njit(**FM)
def column(p, sk):
    """The integral of exp(lnprof) from p outwards, exact."""
    q = max(p - 2, 0.0); c = 1 / (2 * sk * math.sqrt(.6)); u = math.sqrt(.6) * q + c      # beyond 2: exp(-y/sk - .6 y^2)
    if u > 5: t = math.exp(-1 - 1 / sk - q / sk - .6 * q * q) / (2 * u * math.sqrt(.6)) * (1 - .5 / (u * u))
    else: t = math.exp(-1 - 1 / sk + c * c) * math.sqrt(math.pi / .6) * .5 * math.erfc(u)
    if p < 2: t += sk * (math.exp(-1 - max(p - 1, 0.0) / sk) - math.exp(-1 - 1 / sk))
    if p < 1: t += .5 * math.sqrt(math.pi) * (math.erf(1.0) - math.erf(p))
    return t


@njit(**FM)
def grey(t, t0, u):
    """Source over that of Teff at depth t in a layer of depth t0 to its middle, open on both sides (Hubeny 1990), in the form that gives a deep body its surface law."""
    return ((1 - u) + u * t * (1 - .5 * t / t0)) / (1 - .5 * u)


@njit(**FM)
def row(R, lr, lr0, dlr, k):
    x = (lr - lr0) / dlr; x = 0.0 if x < 0 else (NR - 1.001 if x > NR - 1.001 else x); i = int(x); x -= i
    return R[i, k] * (1 - x) + R[i + 1, k] * x


@njit(**FM)
def kap(lT, tau, gap):
    """ln of opacity over that of hot gas, at surface temperature exp(lT) and depth tau (grey: T^4 = Ts^4 (3/4 tau + 1/2)). Free electrons go below
    about 6000 K and leave only `gap` of the opacity; dust brings it back, threefold, below about 1500 K. The shape follows the known regimes; the
    depth of the gap is softened on purpose (true gas this thin would be clearer still). APPROXIMATE."""
    if gap <= 0: return 0.0
    l = lT + .25 * math.log(.75 * min(tau, 60.0) + .5); x = min(max((l - 8.10) / .68, 0.0), 1.0); x = x * x * (3 - 2 * x)
    return math.log(gap + (1 - gap) * x + 3 / (1 + math.exp(min(25 * (l - 7.31), 60.0))))


def tops(U, Q, dr, tau=1e-4):
    """[upper or lower face, ln r, azimuth]: |z/H| above which less than `tau` of gas lies, the highest within one leap (0.06 r) around.
    A ray along the rim meets tens of times the vertical depth, hence the low limit: 5e-4 is enough face-on."""
    n = U.shape[2] // 2; q = Q * (np.arange(n) + 1.) / n; o = []
    for u in (U[:, :, n:], U[:, :, :n][:, :, ::-1]): h = np.where(u > math.log(tau), q, 0).max(2); h = maximum_filter1d(maximum_filter1d(h, 2 * int(.06 * U.shape[1] / 6.283 + 1.5) + 1, 1, mode='wrap'), 2 * int(.06 / dr + 1) + 1, 0); o.append(h)
    return np.array(o, np.float32)


@njit(**FM)
def amount(o, a, k, h, top, F):
    """Gas here over that of the smooth disc, mean 1. a: height over H, k: thinning of the rim, top: contrast high up, h: local stretch of the height."""
    s = F[10] + (top * (1.6 - .6 * k) - F[10]) * min(max(a / h / .9 - .2 + (1 - k), 0.0), 1.0)
    return F[28] + (1 - F[28]) * math.exp(s * (o[0] * math.sqrt(1 - F[8]) - o[1] * math.sqrt(F[8])) - s * s * (F[26] + F[27] * s) * (1 - o[3]))


NOMAP = np.zeros((1, 1, 1, 1, 4), np.float32), np.zeros(12)


# MK: 0 ln r of the first row, 1 of the last, 2 time of the map, 3 shear of its columns, 4 heights reach from -this to +this H, 5 azimuth cell, 6 turns the gas on for the light delay, 8-10 likeness of neighbouring heights, 11 channel 1 holds the amount of gas in place of o1: gas blends without loss, its logarithm does not
@njit(parallel=True, cache=True)
def lay(R, lr0, dlr, F, MK, nz, nr, npn):
    """The pattern of the present moment, stored: [height, ln r, azimuth sheared to lie along the mean arm]. o0, o1, o2 and the variance too fine to store."""
    M = np.empty((nz, nr, npn, 4), np.float32); dr = (MK[1] - MK[0]) / nr
    for i in prange(nr):
        W = np.empty((4, 4)); o = np.empty(10); lr = MK[0] + dr * (i + .5); H = math.exp(row(R, lr, lr0, dlr, 1) - lr)
        for k in range(nz):
            q = 0.0 if nz == 1 else MK[4] * (2 * k / (nz - 1) - 1)
            for j in range(npn):
                SW.fields(lr, (j + .5) * 2 * math.pi / npn - MK[3] * (lr - MK[0]), q * H, MK[2], F, max(.45 * dr, 1e-9), W, o)
                if MK[11] > 0: o[1] = amount(o, abs(q), 1.0, 1.0, row(R, lr, lr0, dlr, 3), F)
                for b in range(4): M[k, i, j, b] = o[b]
    return M


def halve(M):
    """Next size down: means of 2x2, with the variance lost added to channel 3."""
    q = M.reshape(M.shape[0], M.shape[1] // 2, 2, M.shape[2] // 2, 2, 4); m = q.mean((2, 4)); m[..., 3] = np.minimum(m[..., 3] + q[..., 0].var((2, 4)), 1); return m


def levels(M, n=5):
    P = np.zeros((n,) + M.shape, np.float32)
    for k in range(n): P[k, :, :M.shape[1], :M.shape[2]] = M; M = halve(M)
    return P


@njit(**FM)
def stored(MP, MK, lr, phi, q, zr, t, F, foot, W, o):
    """One filtered read of the stored pattern in place of all its noise. Earlier light: the pattern is turned back at the gas's own rate."""
    n, nz, nr, npn, _ = MP.shape; ph = phi + MK[6] * (MK[2] - t) / (math.exp(1.5 * lr) + F[0]) + MK[3] * (lr - MK[0]); dr = (MK[1] - MK[0]) / nr
    lv = min(max(math.log(max(foot * 2.2 / dr, 1.0)) / math.log(2.0), 0.0), n - 1.001); l0 = int(lv); fl = lv - l0; zz = 0.0 if nz == 1 else min(max((q / MK[4] + 1) * .5 * (nz - 1), 0.0), nz - 1.001); k0 = int(zz); fz = zz - k0
    for b in range(4): o[b] = 0.0
    for l in range(2):
        wl = fl if l else 1 - fl; nr_, np_ = nr >> (l0 + l), npn >> (l0 + l)
        if wl < 1e-6: continue
        x = min(max((lr - MK[0]) / (MK[1] - MK[0]) * nr_ - .5, 0.0), nr_ - 1.001); y = ph / (2 * math.pi) * np_ - .5; y -= math.floor(y / np_) * np_; i = int(x); j = int(y); x -= i; y -= j; j %= np_; J = (j + 1) % np_
        for kz in range(2):
            wz = (fz if kz else 1 - fz) * wl
            if wz < 1e-6: continue
            A = MP[l0 + l, k0 + kz]
            for b in range(4): o[b] += wz * ((A[i, j, b] * (1 - y) + A[i, J, b] * y) * (1 - x) + (A[i + 1, j, b] * (1 - y) + A[i + 1, J, b] * y) * x)
    for b in range(3): o[b] /= math.sqrt(1 - 2 * fz * (1 - fz) * (1 - MK[8 + b]))      # a blend of two unlike heights has less contrast than either: give it back, or the disc loses light
    if F[22] > 0:                             # the fine octaves on top: calm and torn lanes come from the stored large ones
        a0, a1, a2, a3 = o[0], o[1], o[2], o[3]; SW.fields(lr, phi, zr, t, F, foot, W, o); g = math.exp(F[15] * a2 - F[15] * F[15]); o[0] = a0 + g * o[0]; o[1] = a1 + g * o[1]; o[2] = a2; o[3] = max(a3 - o[3], 0.0)


@njit(**FM)
def density(lr, phi, z, t, R, lr0, dlr, F, foot, W, o, E, PT, MP, MK):
    """(ln(kappa rho) per r_g, z/H). o: 0-2 the turbulence, 3 optical depth above here, 4 change of ln T, 5 T^4 added where a stream lands,
    6, 7 share and temperature of stream gas, 8 share of wind (gas that only scatters), 9 share of the fine structure too small to see."""
    H = math.exp(row(R, lr, lr0, dlr, 1)); q = z / H; o[0] = o[1] = o[2] = o[3] = o[4] = o[5] = o[6] = o[8] = o[9] = 0.0; mul = 1.0; rho = 0.0; dd = 0.0; above = 0.0
    if E[0] > 0:
        mul, sh, dd = FD.shape(lr, phi, t, E); o[4] = math.log(1 + .2 * sh); H *= mul
        hs = math.exp(-(dd / .30)**2 * (6. if dd < 0 else .5) - ((math.exp(lr) / E[15] - E[8]) / .10)**2); o[5] = E[9]**4 * hs * hs
    a = abs(z) / H
    if a <= LID:
        top = row(R, lr, lr0, dlr, 3); sk = row(R, lr, lr0, dlr, 5); base = row(R, lr, lr0, dlr, 2) - math.log(H * column(0.0, sk)); h = 1.0; e = 0.0; k = 1.0; w = 1.0; x = 9.0; p = 99.0
        if top > 0:
            if MP.shape[0] > 1: stored(MP, MK, lr, phi, z / H, z * math.exp(-lr), t, F, foot, W, o)
            else: SW.fields(lr, phi, z * math.exp(-lr), t, F, foot, W, o)
            x = (F[18] - lr) / F[19] + F[20] * (o[2] + .6 * o[0]) - .25 * max(a - .8, 0.0)      # the rim is torn, not cut: gas thins, sinks and ends in lumps
        o[9] = o[3]
        end = 1 - math.sqrt(21.9 / F[25])                        # where e^-22 is left
        if x > end:
            if x < 1: k = math.exp(-F[25] * (1 - x)**2)
            if top > 0:
                h = math.exp(F[16] * (1.8 - .8 * k) * o[2] + .07 * o[0]) * (.55 + .45 * k)
                if MP.shape[0] > 1 and MK[11] > 0: w = max(o[1], 1e-6); o[1] = -math.log(w) / 1.5      # back to a field for heat()
                else: w = amount(o, a, k, h, top, F)
            p = a / h
        if x > end and p < 5:                                                 # by here the profile has fallen by e^-15: no edge to see
            body = math.exp(lnprof(p, sk)) * w / h; above = body * h * column(p, sk) / math.exp(lnprof(p, sk))
            if F[17] > 0 and p > .8:                                           # over it a thin magnetised gas, hung in folded sheets
                m = 1.0
                if top > 0: w2 = F[13] * F[13]; m = (1 - F[12]) + F[12] * math.exp(-o[0] * o[0] / w2) * math.sqrt(1 + 2 / w2)
                e = F[17] * math.exp(-3.0 * (p - 1) - (1.5 * (p - 2)**2 if p > 2 else 0.0)) * m * min((p - .8) * 5, 1.0) * max(1 - (p / 4)**2, 0.0)**2; above += e / 3.0
            base = math.exp(base) * k; above *= base * H; rho = base * (body + e)       # above: depth of gas over this place, from the density met here
    if E[0] > 0:
        r = math.exp(lr); u = o[0]; v = o[1]; FD.stream(r, phi, z, t, dd, E, PT, o); d2 = o[0]; o[7] = o[1]; o[0] = u; o[1] = v; o[6] = d2 / (rho + d2 + 1e-30); rho += d2
    if E[21] > 0: d2 = FD.wind(lr, phi, z, t, a, E); o[8] = d2 / (rho + d2 + 1e-30); rho += d2
    o[3] = above; return math.log(rho + 1e-30), q


# ---- light grid. Axes: ln r (nr), azimuth (np), q = z/H from -Q to Q (nq) ---------------------------------------------------
@njit(parallel=True, cache=True)
def bake(R, lr0, dlr, F, t, r0, r1, nr, npn, nq, Q, E, PT, MP, MK):
    """ln(kappa rho), ln(vertical optical depth to the nearer face), and the pattern of heat."""
    A = np.empty((nr, npn, nq), np.float32); N = np.empty((nr, npn, nq), np.float32); foot = 2 * math.pi / npn * 0.6
    for i in prange(nr):
        W = np.empty((4, 4)); o = np.empty(10); lr = r0 + (r1 - r0) * (i + .5) / nr; H = math.exp(row(R, lr, lr0, dlr, 1))
        for j in range(npn):
            for k in range(nq):
                A[i, j, k] = density(lr, (j + .5) * 2 * math.pi / npn, H * Q * (2 * (k + .5) / nq - 1), t, R, lr0, dlr, F, foot, W, o, E, PT, MP, MK)[0]; A[i, j, k] = max(A[i, j, k], -13.0)
                N[i, j, k] = SW.heat(o)
    U = np.empty_like(A)
    for i in prange(nr):
        lr = r0 + (r1 - r0) * (i + .5) / nr; dz = math.exp(row(R, lr, lr0, dlr, 1)) * 2 * Q / nq
        for j in range(npn):
            s = 1e-6; lt = row(R, lr, lr0, dlr, 0); sT = row(R, lr, lr0, dlr, 4); lt -= row(R, lr, lr0, dlr, 6)
            for k in range(nq - 1, nq // 2 - 1, -1): A[i, j, k] = max(A[i, j, k] + kap(lt + sT * N[i, j, k], s, F[24]), -13.0); d = math.exp(A[i, j, k]) * dz; U[i, j, k] = math.log(s + .5 * d); s += d
            s = 1e-6
            for k in range(nq // 2): A[i, j, k] = max(A[i, j, k] + kap(lt + sT * N[i, j, k], s, F[24]), -13.0); d = math.exp(A[i, j, k]) * dz; U[i, j, k] = math.log(s + .5 * d); s += d
    return A, U, N


@njit(**FM)
def tri(A, x, y, z):
    """Trilinear read, cell centres at .5; x and z clamped, y wraps."""
    nx, ny, nz = A.shape; x = min(max(x - .5, 0.0), nx - 1.001); z = min(max(z - .5, 0.0), nz - 1.001); y -= .5; y -= math.floor(y / ny) * ny
    i, j, k = int(x), int(y), int(z); x -= i; y -= j; z -= k; j = j % ny; J = (j + 1) % ny
    a = (A[i, j, k] * (1 - z) + A[i, j, k + 1] * z) * (1 - y) + (A[i, J, k] * (1 - z) + A[i, J, k + 1] * z) * y
    i += 1; b = (A[i, j, k] * (1 - z) + A[i, j, k + 1] * z) * (1 - y) + (A[i, J, k] * (1 - z) + A[i, J, k + 1] * z) * y
    return a * (1 - x) + b * x


@njit(parallel=True, cache=True)
def shadow(A, R, lr0, dlr, r0, r1, Q, zs, rs, half=1):
    """Share of the bright centre seen from each cell, kept as 1/(1 + optical depth) so that reading between cells stays smooth. The centre is a
    source of real size, not a point: four places on it are tried (two sides, two heights), so shadows have the soft edge they should.
    half=2 finds it for every second azimuth and height only (the blur put on it afterwards is wider than that); see widen()."""
    nr, npn, nq = A.shape; O = np.zeros((nr, npn // half, nq // half), np.float32)
    for i in prange(nr):
        lr = r0 + (r1 - r0) * (i + .5) / nr; r = math.exp(lr); H = math.exp(row(R, lr, lr0, dlr, 1))
        for j_ in range(npn // half):
            for k_ in range(nq // half):
                j = (j_ + .5) * half - .5; k = (k_ + .5) * half - .5
                z = H * Q * (2 * (k + .5) / nq - 1); up = 1.0 if z >= 0 else -1.0; see = 0.0
                for v in range(4):
                    b = rs * (.8 if v & 1 else -.8) * (1.0 if v < 2 else .45); zt = up * zs * (.6 if v < 2 else 1.7); b = 0.0 if r < 2.5 * rs else b; s = 0.0; L = math.sqrt(r * r + (z - zt)**2); q = r
                    while q > rs and s < 12:
                        h = 0.06 * H if q > r - .8 * H else 0.035 * q
                        q2 = q - 0.5 * h; w = q2 / r; side = b * (1 - w); R2 = math.sqrt(q2 * q2 + side * side); l2 = math.log(max(R2, 1e-3)); u = (zt + (z - zt) * w) / math.exp(row(R, l2, lr0, dlr, 1))
                        if abs(u) < Q and l2 > r0: s += math.exp(tri(A, (l2 - r0) / (r1 - r0) * nr, j + .5 + math.atan2(side, q2) * npn / (2 * math.pi), (u / Q + 1) * .5 * nq)) * h * L / r
                        q -= h
                    see += .25 * math.exp(-min(s, 12.0))
                O[i, j_, k_] = 1 / (1 - math.log(see))
    return O


def widen(O, half):
    """Back to the full grid, straight lines between cell centres; azimuth wraps."""
    if half == 1: return O
    n = O.shape[1]; x = (np.arange(n * half) + .5) / half - .5; i = np.floor(x).astype(int); f = (x - i)[None, :, None]; O = O[:, i % n] * (1 - f) + O[:, (i + 1) % n] * f
    n = O.shape[2]; x = np.clip((np.arange(n * half) + .5) / half - .5, 0, n - 1.001); i = x.astype(int); f = x - i; return (O[..., i] * (1 - f) + O[..., i + 1] * f).astype(np.float32)


@njit(**FM)
def lut(C, lt, o):
    x = (lt - LT0) / (LT1 - LT0) * (C.shape[0] - 1); x = 0.0 if x < 0 else min(x, C.shape[0] - 1.001); i = int(x); x -= i
    for b in range(3): o[b] = math.exp(C[i, b] * (1 - x) + C[i + 1, b] * x)


@njit(**FM)
def slope(C, lt):
    """d ln(brightness)/d ln T in the middle channel: how much brighter unresolved hot spots make the mean."""
    dx = (LT1 - LT0) / (C.shape[0] - 1); i = int(min(max((lt - LT0) / dx, 4.0), C.shape[0] - 6.0)); return (C[i + 4, 1] - C[i - 4, 1]) / (8 * dx)


@njit(**FM)
def herm(k0, k1, h, x, s):
    """Cubic through two knots: s = u, n0, n1, n2, psi, u', n2'."""
    m = 1 - x; a = (1 + 2 * x) * m * m; b = x * m * m * h; c = x * x * (3 - 2 * x); d = -x * x * m * h
    s[0] = max(a * k0[1] + b * k0[2] + c * k1[1] + d * k1[2], 1e-9)
    for j in range(3): s[1 + j] = a * k0[3 + j] + b * k0[6 + j] + c * k1[3 + j] + d * k1[6 + j]
    s[4] = a * k0[9] + b * k0[10] + c * k1[9] + d * k1[10]
    e = -6 * x * m / h; f = m * (1 - 3 * x); g = x * (3 * x - 2)
    s[5] = e * (k0[1] - k1[1]) + f * k0[2] + g * k1[2]; s[6] = e * (k0[5] - k1[5]) + f * k0[8] + g * k1[8]


@njit(**FM)
def chord(k, r, n0, n1, n2):
    q = 1 / max(k[1], 1e-9); return math.sqrt(max((r - q)**2 + r * q * ((n0 - k[3])**2 + (n1 - k[4])**2 + (n2 - k[5])**2), 0.0))


# K row: 0 lr0, 1 dlr, 2 lr1, 3 innermost radius, 4 outermost, 5 spin, 6 last stable orbit, 7 Q, 8 r0 grid, 9 r1 grid, 10 step (of H),
#        11 optical-depth step, 12 shift mode, 13 time, 14 light delay on, 15, 26 a ray ends when what is left through the gas, times the brightest light that can lie behind (26, see `brightest`), is less than this share (15) of the light it has, 16, 17 radii of the self-light table, 18 highest |cos theta| with gas, 19 read the baked grid instead of the noise, 20 step in the skin before the ray is absorbed (of K10 H), 21 leap on, 22 largest optical-depth step on first touching gas, 23 pixel size without lensing (as on the GPU), 24 light this far along the ray and nearer is left out (to see what stands in front), 25 opacity of this band in rows 10 and 11 of R (model.py, opacity), 26 least share of a step where thin gas might speckle (1: never shorten)
@njit(**FM)
def disc_march(KN, i0, i1, FP, K, R, C, F, A, N, U, O, O2, JT, Efac, pix, jit, I, Tr, W, o, cnt, dbg, E, PT, ST, far, MP, MK, TOP):
    """One curved or straight piece of the ray. ST: path length, light delay and optical depth so far, azimuth of the frame; kept from piece to piece."""
    a = K[5]; lr0, dlr, lr1 = K[0], K[1], K[2]; c = np.empty(3); c2 = np.empty(3); s = np.empty(7); q3 = np.empty(3); tdel = ST[1]; Q = K[7]; nr, npn, nq = A.shape; ts_ = ST[2]; first = ts_ == 0; run = ST[0]; windy = E[21] > 0; seed_ = int(jit * 1e9); u_ = .5
    for i in range(i0, i1 - 1):
        k0, k1 = KN[i], KN[i + 1]; h = k1[0] - k0[0]; run0 = run; seg = chord(k0, 1 / max(k1[1], 1e-9), k1[3], k1[4], k1[5]); run += seg   # flat path length so far
        if h <= 0: continue
        if run0 > far: break
        ub = max(k0[1], k1[1]); ua = max(min(k0[1], k1[1]), 1e-9); f0 = G.dt_dtau(1 / k0[1], k0[5], k0[11], a) * k0[1]**2; f1 = G.dt_dtau(1 / max(k1[1], 1e-9), k1[5], k1[11], a) * k1[1]**2; f1 = min(f1, 50.); dtm = seg * .5 * (f0 + f1)      # clock rate against flat length: smooth, so pieces may be long
        if 1 / ub > K[4]: tdel += dtm; continue
        hm = K[18]                                             # highest |cos theta| that holds gas anywhere
        if (k0[5] > hm and k1[5] > hm) or (k0[5] < -hm and k1[5] < -hm): tdel += dtm; continue
        x = 0.0
        for guard in range(6000):
            if x >= 1 - 1e-9: break
            herm(k0, k1, h, x, s); r = 1 / s[0]; H = math.exp(row(R, math.log(r), lr0, dlr, 1)); q = abs(r * s[3]) / H; per = 1 / (r * r * h)     # x per r_g of path
            st = K[10] * H * (.25 if q < 1.2 or q > 4.5 or ts_ > 1 else K[20]) * per; lim = max(0.06 * r * per, 1e-3)
            if q > Q: st = min(max((q - Q) * H * .7, .1 * H), .07 * r if windy and r < E[23] * 1.2 else 1e30) * per
            if K[21] > 0 and q > 1:                                     # above the top of the gas here: leap most of the way down to it
                R2 = r * math.sqrt(max(1 - s[3] * s[3], 1e-9)); lt_ = (math.log(R2) - K[8]) / (K[9] - K[8]) * nr
                if 0 <= lt_ < nr:
                    pt = (math.atan2(s[2], s[1]) + s[4] + ST[3]) / (2 * math.pi); pt -= math.floor(pt); tp_ = TOP[0 if s[3] > 0 else 1, int(lt_), min(int(pt * npn), npn - 1)]
                    if q > tp_: st = max(st, min((q - tp_) * H * .8, .06 * r) * per); cnt[2] += 1
            st = min(st, lim, 1 - x)
            if first: st *= jit; first = False
            if r > K[4]: x += min(max(r - K[4], .2 * H) * per, lim, 1 - x); continue     # no farther than the rim: a blind step into it left saw teeth where the knots change
            if r < K[3]: x += min(lim, 1 - x); continue
            d = 0.0; seed_ = (seed_ * 1664525 + 1013904223) & 0xffffffff; u_ = ((seed_ >> 8) & 0xffff) / 65536.0
            pl = ty = 0.0
            for tries in range(9):
                y = x + st * (.1 + .8 * u_); herm(k0, k1, h, y, s); r = 1 / s[0]; nz = s[3]; pl = chord(k0, r, s[1], s[2], nz); ty = tdel + pl * (f0 + .5 * (f1 - f0) * pl / max(seg, 1e-12))
                if r < K[3]: d = 0.0; break
                R2 = r * math.sqrt(max(1 - nz * nz, 1e-9)); lR = math.log(max(R2, K[3])); phi = math.atan2(s[2], s[1]) + s[4] + ST[3]
                if K[19] > 0:                                             # everything read from the baked grid: what a cheap version would do
                    q = r * nz / math.exp(row(R, lR, lr0, dlr, 1)); lk = -50.0; o[:] = 0.0
                    if abs(q) < Q: gx, gy, gz = (lR - K[8]) / (K[9] - K[8]) * nr, phi / (2 * math.pi) * npn, (q / Q + 1) * .5 * nq; lk = tri(A, gx, gy, gz); o[3] = math.exp(tri(U, gx, gy, gz)); o[2] = tri(N, gx, gy, gz) / .55
                    cnt[0] += 1
                else: lk, q = density(lR, phi, r * nz, K[13] - ty * K[14], R, lr0, dlr, F, max(min(K[27] * (FP[i] + (FP[i + 1] - FP[i]) * y if FP[i0] >= 0 and K[23] == 0 else pix * (run0 + pl)), r * max(.5 * F[31], .0025)), .28 * st / per) / r, W, o, E, PT, MP, MK); cnt[0] += 1
                if lk < -25 or run0 + pl > far or run0 + pl < K[24]: d = 0.0; break
                kr, kh = G.photon(s[0], s[5], nz, s[6], a); V = G.velocity(r, nz, a, K[6], 0.0, 0.0, 0.0); nu = max(G.rate(V, k0[11], kr, kh), 1e-3)
                if F[24] > 0:                                             # cool gas is clear, dust is dark
                    sT = row(R, lR, lr0, dlr, 4); kp = kap(row(R, lR, lr0, dlr, 0) + sT * SW.heat(o) - row(R, lR, lr0, dlr, 6) + o[4], o[3], F[24]); lk += kp * (1 - o[6]) * (1 - o[8]); o[3] *= math.exp(kp)
                if K[25] > 0: lk += math.log(row(R, lR, lr0, dlr, 10) + row(R, lR, lr0, dlr, 11) * math.exp(lk - row(R, lR, lr0, dlr, 2) + row(R, lR, lr0, dlr, 1)) * column(0.0, row(R, lR, lr0, dlr, 5)) + 1e-12)      # this band's own opacity
                d = math.exp(lk) * nu * (r * r + a * a * nz * nz) * h * st
                cap = min(K[11], K[22] + .4 * ts_)                               # tread lightly on first touching the gas: edges are where noise shows
                if d <= cap: break
                st *= max(.7 * cap / d, .3)
            x += st
            if d <= 1e-7: continue
            gx, gy, gz = (lR - K[8]) / (K[9] - K[8]) * nr, phi / (2 * math.pi) * npn, (q / Q + 1) * .5 * nq
            tmid = math.exp(row(R, lR, lr0, dlr, 2)); tu = min(o[3], tmid)
            sT = row(R, lR, lr0, dlr, 4); n = SW.heat(o); hn = row(R, lR, lr0, dlr, 6)      # hn: see swirl.heat_norm
            lT = row(R, lR, lr0, dlr, 0) + sT * n - hn + o[4]; lT += .25 * min(slope(C, lT + math.log(Efac / nu)), 6.0) * hn * o[9]                       # mean of T^4 kept
            wi = 0.0; tc = 0.0; lT0 = lT
            if F[11] > 0 and lR > K[16]:                                              # light of the centre: F[11] of it scattered, the rest absorbed and given out again as heat
                lj = min((lR - K[16]) / (K[17] - K[16]) * (JT.shape[0] - 1), JT.shape[0] - 1.001); ij = int(lj); lj -= ij; an = min(abs(nz) / .8 * (JT.shape[1] - 1), JT.shape[1] - 1.001); ia = int(an); an -= ia
                for b in range(3): q3[b] = (JT[ij, ia, b] * (1 - lj) + JT[ij + 1, ia, b] * lj) * (1 - an) + (JT[ij, ia + 1, b] * (1 - lj) + JT[ij + 1, ia + 1, b] * lj) * an
                sh = 1 / tri(O, gx, gy, gz) - 1; s2 = 1 / tri(O2, gx, gy, gz) - 1; m0 = min(max(tu / max(sh, 1e-4), .02), 1.0); ex = math.exp(-sh); wi = math.exp(q3[0]); tc = q3[1]
                al = F[11] / (1 + math.exp(8 * (8.85 - lT)))       # free electrons scatter; below about 7000 K hydrogen takes them back and the gas only absorbs
                lT = .25 * math.log(math.exp(4 * lT) + (1 - al) * 4 * m0 * math.exp(q3[2]) * (.5 * ex + .5 * math.exp(-s2) + .5 * m0))     # half the warming comes at second hand, from lit gas about one height away
                wi *= (1 - o[8]) * al * (ex + 2 * m0 + 3 * m0 * m0 * (1 - ex)) + o[8] * ex
            lT += (.35 * sT * n - .1225 * hn) * min(max((lT - lT0) * 4, 0.0), 1.0)      # warmed gas keeps some of the pattern: thin columns let more out
            if o[5] > 1: lT = .25 * math.log(math.exp(4 * lT) + o[5])
            ul = F[33]; ext = row(R, lR, lr0, dlr, 7); Q0 = row(R, lR, lr0, dlr, 8); Tg = lT + .25 * math.log((grey(min(tu, tmid, 6.0), tmid, ul) + ext * (1 - ul / 3) / (1 - .5 * ul)) / (((1 - ul) * Q0 + ul * row(R, lR, lr0, dlr, 9)) / (1 - ul / 3) + ext * Q0))      # the gas's own temperature: warmer with depth, and hotter where thin, so that the light leaving a flat layer is the heat made in it
            if K[12] == 0: gg = Efac
            elif K[12] == 1: gg = Efac * V[0] / nu
            elif K[12] == 2: gg = Efac / V[0]
            else: gg = Efac / nu
            lut(C, Tg + math.log(gg), c)
            for b in range(3): c[b] *= 1 - o[6] - o[8]
            if o[6] > 1e-4:
                lut(C, math.log(o[7] * gg), c2)
                for b in range(3): c[b] += o[6] * c2[b]
            if wi > 0:
                lut(C, tc + math.log(gg), c2)
                for b in range(3): c[b] += wi * c2[b]
            ex = math.exp(-d)
            lw = Tr[1] * (1 - ex) * (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]); dbg[4] += lw; dbg[5] += lw * math.exp(Tg); dbg[6] += lw * gg
            for b in range(3): I[b] += Tr[b] * (1 - ex) * c[b]; Tr[b] *= ex
            if ts_ <= 1 < ts_ + d: dbg[0] = r; dbg[1] = gg; dbg[2] = q; dbg[3] = ty
            ts_ += d
            if Tr[0] * K[26] < K[15] * (I[0] + I[1] + I[2]) or ts_ > 60: ST[2] = 1e9; return
        tdel += dtm
    ST[0] = run; ST[1] = tdel; ST[2] = ts_


@njit(**FM)
def place(k):
    q = 1 / max(k[1], 1e-9); c, s = math.cos(k[9]), math.sin(k[9]); return q * (k[3] * c - k[4] * s), q * (k[3] * s + k[4] * c), q * k[5]


@njit(**FM)
def apart(KN, a0, a1, K2, b0, b1, FP):
    """Distance from each knot to the line of a neighbouring ray; FP keeps the root of the sum of squares of the two neighbours."""
    j = b0
    for i in range(a0, a1):
        x, y, z = place(KN[i]); best = 1e30; jj = j
        while jj < b1 - 1:
            u0, u1, u2 = place(K2[jj]); w0, w1, w2 = place(K2[jj + 1]); e0, e1, e2 = w0 - u0, w1 - u1, w2 - u2; t = ((x - u0) * e0 + (y - u1) * e1 + (z - u2) * e2) / max(e0 * e0 + e1 * e1 + e2 * e2, 1e-30); t = min(max(t, 0.0), 1.0)
            m = (x - u0 - t * e0)**2 + (y - u1 - t * e1)**2 + (z - u2 - t * e2)**2
            if m < best: best = m; j = jj
            elif jj > j + 3: break
            jj += 1
        FP[i] = math.sqrt(FP[i]**2 + best)


@njit(**FM)
def leg(x, d, L, rmax, a, KN):
    """A straight piece of the path as knots of the same kind as the curved ones, only inside rmax. Far from the hole space is flat enough; clocks and
    shifts still use the full metric. Returns (knots, length before the first one). Backward ray: lam = +(x x d)_z."""
    S = -(x[0] * d[0] + x[1] * d[1] + x[2] * d[2]); r2 = x[0]**2 + x[1]**2 + x[2]**2; b2 = max(r2 - S * S, 1e-6 * r2); b = math.sqrt(b2)
    if b >= rmax: return 0, 0.0
    c = math.sqrt(rmax * rmax - b2); s0 = max(-S, -c); s1 = min(L - S, c)
    if s1 <= s0: return 0, 0.0
    f0, f1 = math.atan(s0 / b), math.atan(s1 / b); n = int((f1 - f0) / .12) + 2; lam = x[0] * d[1] - x[1] * d[0]
    for i in range(n):
        f = f0 + (f1 - f0) * i / (n - 1); s = b * math.tan(f); r = math.sqrt(b2 + s * s); KN[i, 0] = f / b; KN[i, 1] = 1 / r; KN[i, 2] = -s / r
        for k in range(3): p = (x[k] + d[k] * (s + S)) / r; KN[i, 3 + k] = p; KN[i, 6 + k] = r * d[k] - p * s
        KN[i, 9] = KN[i, 10] = 0.0; KN[i, 11] = lam; KN[i, 12] = 0.0
    return n, s0 + S


@njit(parallel=True, cache=True)
def render(eye, B, p, w, h, y0, y1, ss, L, T, opt, K, R, C, F, A, N, U, O, O2, JT, beta, E_, PT, MP, MK, TOP, todo):
    """todo: [row, column] pixels to do; the rest stay empty. Linear three-channel image, share of sky seen, final direction (for the sky), and per pixel (r, g, z/H, delay) where tau = 1 on the middle ray, then the light met, light x gas temperature, light x g over all rays."""
    H = y1 - y0; img = np.zeros((H, w, 3), np.float32); tr = np.zeros((H, w), np.float32); D = np.zeros((H, w, 3)); rec = np.zeros((H, w, 7), np.float32); cn = np.zeros((H, 3)); n2 = ss * ss; order = np.argsort((np.arange(H) % 29) * H + np.arange(H))
    b2 = beta[0]**2 + beta[1]**2 + beta[2]**2; gb = 1 / math.sqrt(1 - b2)
    for jj in prange(H):
        j = order[jj]                            # rows dealt out like cards: the disc fills only the middle ones
        V = np.empty((4 * L.shape[0] + 8, 10)); KN = np.empty((6000, 13)); I = np.empty(3); Tr = np.empty(3); W = np.empty((4, 4)); o = np.empty(10); cnt = np.zeros(3); dbg = np.zeros(7); LK = np.empty((64, 13)); K2 = np.empty((6000, 13)); V2 = V.copy(); FP = np.empty(6000); NO = -np.ones(64); ST = np.empty(4); Mz = P.rot_to(np.array([0., 0., K[5]]))[0]; az = math.atan2(Mz[1, 0], Mz[0, 0]); nn = np.empty(4); c3 = np.empty(3)
        for i in range(w):
            if not todo[j, i]: continue
            dbg[:] = 0
            for k in range(n2):
                fx = (k % ss + ((k // ss) + .5) / ss) / ss; fy = (k // ss + ((k % ss) + .5) / ss) / ss        # rotated grid
                d = P.nrm(B[2] + B[0] * ((i + fx - .5 * w) * p) - B[1] * ((j + y0 + fy - .5 * h) * p)); dop = 1.0
                if b2 > 0:                            # moving camera: aberration, and its own shift
                    c = beta[0] * d[0] + beta[1] * d[1] + beta[2] * d[2]; dop = gb * (1 - c); d = P.nrm(d + beta * ((gb - 1) * c / b2 - gb))
                n, st, ns, E, nk = P.trace(eye, d, L, T, V, KN, opt); cnt[1] += nk
                for b in range(3): I[b] = 0.0; Tr[b] = 1.0
                for b in range(4): dbg[b] = 0
                jt = (SW._hash(i * ss + k % ss, (j + y0) * ss + k // ss, 1, 9) & 0xffff) / 65536.0
                for v in range(n):                                       # how far apart neighbouring rays are at each knot: lensing squeezes and stretches this
                    if V[v, 6] != 1: continue
                    a0, a1 = int(V[v, 7]), int(V[v, 8]); FP[a0:a1] = 0.0
                    for q in range(2):
                        e = P.nrm(d + B[q] * (4 * p / ss)); nb, st2, ns2, E2, nk2 = P.trace(eye, e, L, T, V2, K2, opt)
                        for w2 in range(nb):
                            if V2[w2, 6] == 1: apart(KN, a0, a1, K2, int(V2[w2, 7]), int(V2[w2, 8]), FP)
                    for w2 in range(a0, a1): FP[w2] *= .14
                far = FD.donor_hit(eye, d, K[13] - np.sqrt(eye[0]**2 + eye[1]**2 + eye[2]**2), E_, nn) if E_[0] == 1 else 1e30; ST[:] = 0.0
                for v in range(n):
                    if ST[2] > 1e8: break
                    ST[3] = -az if V[v, 6] == 1 else 0.0
                    if V[v, 6] == 1: disc_march(KN, int(V[v, 7]), int(V[v, 8]), FP, K, R, C, F, A, N, U, O, O2, JT, 1 / E / dop, p / ss, .2 + .8 * jt, I, Tr, W, o, cnt, dbg, E_, PT, ST, far, MP, MK, TOP)
                    elif V[v, 6] == 0:
                        ln = 1e30 if v == n - 1 else math.sqrt((V[v + 1, 0] - V[v, 0])**2 + (V[v + 1, 1] - V[v, 1])**2 + (V[v + 1, 2] - V[v, 2])**2)
                        if K[4] > 600: m, s0 = leg(V[v, :3], V[v, 3:6], ln, K[4], K[5], LK)
                        else: m = 0; s0 = 0.0
                        a0, a1 = ST[0], ST[1]
                        if m > 0: ST[0] += s0; ST[1] += s0; disc_march(LK, 0, m, NO, K, R, C, F, A, N, U, O, O2, JT, 1 / dop, p / ss, .2 + .8 * jt, I, Tr, W, o, cnt, dbg, E_, PT, ST, far, MP, MK, TOP)
                        ST[0] = a0 + ln; ST[1] = a1 + ln
                if far < 1e29 and ST[2] < 1e8:                       # the companion star: heated face, dark poles of low gravity, granules and spots
                    lut(C, .25 * math.log((E_[17] * (nn[1] / E_[24])**.08)**4 + E_[19] * nn[2]) + math.log(1 + nn[3]), c3); w1 = (1 - .62 * (1 - nn[0])) / .7933
                    for b in range(3): I[b] += Tr[b] * c3[b] * w1; Tr[b] = 0.0
                for b in range(3): img[j, i, b] += I[b] / n2
                if st == 0: tr[j, i] += Tr[0] / n2
                if k == n2 // 2:
                    rec[j, i, :4] = dbg[:4]
                    if st == 0: D[j, i] = V[n - 1, 3:6]
            rec[j, i, 4:] = dbg[4:]
        cn[j] = cnt
    return img, tr, D, rec, cn


KEPT = {}                                     # light of the centre does not change with time: once a disc
OPT = P.DENSE.copy(); OPT[6] = .01


class Scene:
    """Disc + hole + baked light, ready to photograph."""
    def __init__(s, d, t=1e5, band='eye', nr=224, npn=640, nq=56, Q=None, light=True, feed=None, rin=None, half=2):
        from model import channel, self_light
        E, s.PT = feed if feed else (np.zeros(FD.NE), np.zeros((1, 6))); s.E = E.copy(); Q = Q or 7.; s.d, s.t, s.Q = d, t, Q
        if d.wind: s.E[21:24] = d.wind, 2 * d.ri, 1.5 * d.rout
        s.C = channel(band); s.dlr = d.lr[1] - d.lr[0]; s.r0, s.r1 = math.log(rin or max(d.rh * 1.05, d.ri * .6, 2e-3 * d.rout)), math.log(d.rout * 1.5)
        F = d.F.copy(); s.F = F
        s.A, s.U, s.N = bake(d.R, d.lr0, s.dlr, F, t, s.r0, s.r1, nr, npn, nq, Q, s.E, s.PT, *NOMAP); s.map = NOMAP; s.TOP = tops(s.U, Q, (s.r1 - s.r0) / nr); s.JT = np.full((2, 2, 3), -60.); s.O = np.zeros_like(s.A[:2]); s.j = (99., 100.)
        if F[11] > 0 and light:
            half = half if npn % half == 0 and nq % half == 0 else 1; s.O = widen(shadow(s.A, d.R, d.lr0, s.dlr, s.r0, s.r1, Q, 4., 5., half), half); s.O = gaussian_filter1d(gaussian_filter1d(s.O, npn / 230, 1, mode='wrap'), nr / 130, 0).astype(np.float32)      # the pattern crosses the cells at a slant: without this the shadow edge shows as beads
            w = float(np.median(d.H / np.exp(d.lr))); s.O2 = gaussian_filter1d(gaussian_filter1d(gaussian_filter1d(s.O, 1.2 * w * npn / 6.283, 1, mode='wrap'), 1.2 * w * nr / (s.r1 - s.r0), 0), .7 * nq / (2 * Q), 2).astype(np.float32)
            key = hash((band, d.a, d.rout, d.T.tobytes()))
            if key not in KEPT: KEPT[key] = self_light(d, s.C)
            s.JT, a, b = KEPT[key]; s.j = (a, b)
        else: F[11] = 0; s.O = s.O2 = s.A
        from model import opacity
        a, b = opacity(d, band); s.op = np.stack([a, b], 1); most = float((a + 20 * b).max())
        if most > 1: s.TOP = tops(s.U + math.log(most), Q, (s.r1 - s.r0) / nr)

    def store(s, nz=4, nr=1024, npn=1024, reach=2.5, shear=5., delay=0., turn=1., fine=5, reads=99, gas=False):
        """Store the pattern as it is `delay` after the scene's time; the march then reads it instead of the noise."""
        MK = np.array([s.r0, s.r1, s.t + delay, shear, reach, 0., turn, 0., 0., 0., 0., 1. if gas else 0.]); F = s.F.copy(); F[23] = fine; s.map = levels(lay(s.d.R, s.d.lr0, s.dlr, F, MK, nz, nr, npn)), MK; m = s.map[0][0]; MK[8:11] = [np.mean(m[1:, :, :, b] * m[:-1, :, :, b]) / np.mean(m[..., b]**2) if nz > 1 and not gas else 1. for b in range(3)]; s.F2 = s.F.copy(); s.F2[22] = 0 if fine > s.F[3] - 1 else fine; return s

    def brightest(s, eye, beta=(0, 0, 0)):
        """The most light any place in the scene can send to this camera, all channels together: hottest gas, strongest shift towards us. No sum of layers can
        be brighter than the brightest of them. Other lights behind the gas (jet, stars) are given to shoot as `behind`."""
        d, F, E, C = s.d, s.F, s.E, s.C; b = float(np.linalg.norm(beta)); lift = .5 * math.log(1 - 2 / max(float(np.linalg.norm(eye)), 2.1)) + .5 * math.log((1 + b) / (1 - b)); c = np.empty(3); most = 0.0
        for i in range(0, len(d.lr), 4):
            lr = float(d.lr[i]); r = math.exp(lr)
            if r < d.rh * 1.02 or r > d.rout * 1.5: continue
            tt, tp, pp, _, _, D = G.metric(r, 0.0, d.a); w = (-tp + math.sqrt(max(tp * tp - tt * pp, 0.0))) / pp; far = (tp + pp * w) / max(-(tt + tp * w), 1e-9); u = G.velocity(r, 0.0, d.a, d.ri, 0.0, 0.0, 0.0); g = lift - math.log(max(u[0] - far * u[3], .05))      # light sent straight ahead of the gas
            lT = d.R[i, 0] + 3.2 * d.R[i, 4] + .5 * d.R[i, 6] + .25 * math.log(1 + 2 * d.R[i, 7]); X = 0.0
            if F[11] > 0 and lr > s.j[0]: k = min(int((lr - s.j[0]) / (s.j[1] - s.j[0]) * (len(s.JT) - 1)), len(s.JT) - 1); j = s.JT[k:k + 2].max((0, 1)); lT = .25 * math.log(math.exp(4 * lT) + 6 * math.exp(j[2])); lut(C, float(j[1]) + g, c); X = 4 * math.exp(j[0]) * c.sum()
            lut(C, lT + .1 + g, c); most = max(most, 1.5 * c.sum() + X)
        if E[0] > 0:
            for T in (E[9], E[13], E[14], ((1.3 * E[17])**4 + E[19])**.25 * 1.2):
                if T > 0: lut(C, math.log(T) + lift + .2, c); most = max(most, 1.5 * float(c.sum()))
        return most

    # plain_foot: size of a pixel as if light went straight. foot: number that size is multiplied by. Strands fade in small pixels only down to half the smallest lump that lasts (F[31], .005 r): fading more
    # makes the gas even, and even gas shines up to 17% more than torn gas of the same mass, so the disc would brighten with distance. What is smaller is left to the average over rays
    def shoot(s, eye, look=None, fov=50., w=480, h=270, ss=1, step=.24, dtau=.3, mode=3, delay=True, err=.005, behind=0., beta=(0, 0, 0), up=(0, 0, 1), rows=None, baked=False, skin=.12, leap=False, touch=.05, todo=None, plain_foot=False, past=0., foot=1.):
        import scene as SC
        d = s.d; eye = np.asarray(eye, float); look = -eye if look is None else np.asarray(look, float); cam = SC.camera(eye, look, up, fov, w, h); L, T = P.Lenses().add(P.hole((0, 0, 0), 1., (0, 0, d.a))).arrays()
        K = np.array([d.lr0, s.dlr, d.lr1, d.rh * 1.02, max(d.rout * 1.5, 1.02 * s.E[1] * s.E[16]), d.a, d.ri, s.Q, s.r0, s.r1, step, dtau, mode, s.t + np.linalg.norm(eye), 1. if delay else 0., err, *s.j, 2. if s.E[21] > 0 else min(LID * float((d.H / np.exp(d.lr)).max()), 2.), 1. if baked else 0., skin, 1. if leap else 0., touch, 1. if plain_foot else 0., past, 0. if (s.op == [1, 0]).all() else 1., s.brightest(eye, beta) + behind, foot], float)
        y0, y1 = rows or (0, h)
        return cam, render(cam[0], cam[1], cam[2], w, h, y0, y1, ss, L, T, OPT, K, np.column_stack([d.R, s.op]), s.C, s.F if s.map is NOMAP else s.F2, s.A, s.N, s.U, s.O, s.O2, s.JT, np.asarray(beta, float), s.E, s.PT, *s.map, s.TOP, np.ones((y1 - y0, w), bool) if todo is None else todo[y0:y1])


def edges(im, e, ratio=6., most=.08, D=None):
    """Pixels that need more rays: where light within 3x3 differs by more than `ratio` and the brighter one is well exposed (e: exposure). A bright edge
    against black, or the photon ring, shows stairs with four rays. The strongest `most` of the frame at the utmost.
    D (from `shoot`): also all pixels within two of the line where rays start to fall into the hole. The photon ring lies there, thinner than a pixel, and where
    all four rays miss it no brightness tells: it stood as white teeth against the black."""
    from scipy.ndimage import maximum_filter, minimum_filter
    l = np.minimum((im @ np.array([.2126, .7152, .0722])) * e, 40.) + .02; a, b = maximum_filter(l, 3), minimum_filter(l, 3); r = np.where(a > .6, a / b, 0); n = int(most * r.size); k = max(ratio, np.partition(r.ravel(), -n)[-n]); need = (r > k) | maximum_filter(r > 25, 3)      # the thinnest ring is hit by few of the first rays: take its neighbours too
    if D is None: return need
    lost = (np.abs(D).sum(-1) == 0).astype(np.uint8); return need | maximum_filter(maximum_filter(lost, 3) != minimum_filter(lost, 3), 5)


def orbit_eye(dist, inc, az=0.):
    """inc in degrees from the spin axis."""
    i, z = math.radians(inc), math.radians(az); return dist * np.array([math.sin(i) * math.cos(z), math.sin(i) * math.sin(z), math.cos(i)])
