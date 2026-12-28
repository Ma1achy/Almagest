"""What is lensed: volumes (galaxies, clouds), hard spheres, an orbiting disc of gas round a hole, and
a far sky. One marcher runs along the path from path.py; it never knows whether the path was bent.

Colour is three narrow bands (630, 532, 465 nm). Emitters are sums of blackbodies plus one line
colour, so a frequency ratio g is exact for them: B(T) seen shifted by g is B(gT). Dust is not
re-evaluated at the shifted wavelength (approximate for g far from 1). Brightness is relative.
"""
import math
import numpy as np
from numba import njit, prange
import metrics as K
import path as P

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})
LAM = np.array([0.630, 0.532, 0.465])
KD = np.array([0.82, 1.03, 1.24])                  # dust extinction relative to V
TREF = 5800.0


@njit(**FM)
def planck(T, b):
    """Band radiance relative to a 5800 K body in the same band."""
    x = 14387.77 / LAM[b]
    if T < 300: return 0.0
    return (math.exp(x / TREF) - 1) / (math.exp(min(x / T, 600.0)) - 1)


# ---- noise ---------------------------------------------------------------------------------------
@njit(**FM)
def _h(i, j, k, s):
    n = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (s * 2654435761)
    n &= 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 0x45d9f3b) & 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 0x45d9f3b) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 16777216.0


@njit(**FM)
def noise(x, y, z, s):
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    a, b, c = x - i, y - j, z - k
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c)
    i, j, k = int(i), int(j), int(k)
    v = 0.0
    for p in range(2):
        for q in range(2):
            w = (a if p else 1 - a) * (b if q else 1 - b)
            v += w * ((1 - c) * _h(i + p, j + q, k, s) + c * _h(i + p, j + q, k + 1, s))
    return v


@njit(**FM)
def fbm(x, y, z, f, fp, s, octaves=5):
    """Zero-mean sum of octaves; each fades to its mean as the ray's footprint fp covers a cell."""
    v = 0.0; a = 0.5
    for o in range(octaves):
        w = fp * f
        if w > 1: break
        v += a * (1 - w) * (noise(x * f, y * f, z * f, s + o) - 0.5) * 2
        f *= 2.03; a *= 0.55
    return v


# ---- volumes -------------------------------------------------------------------------------------
# row: 0 kind (1 spiral, 2 cloud, 3 elliptical), 1-3 centre, 4-12 rotation rows (world -> body), 13 length of one
#      body unit in scene units, 14 brightness, 15 dust, 16 bound radius (body), 17 seed, 18 arm pitch
def volume(kind, centre, normal=(0, 0, 1), unit=1.0, bright=1.0, dust=1.0, bound=16.0, seed=1, pitch=16.0, spin=0.0):
    z = np.asarray(normal, float); z = z / np.linalg.norm(z)
    t = np.array([1.0, 0, 0]) if abs(z[0]) < 0.9 else np.array([0, 1.0, 0])
    x = np.cross(t, z); x /= np.linalg.norm(x); y = np.cross(z, x)
    c, s = math.cos(spin), math.sin(spin)
    r = np.zeros(20); r[0] = kind; r[1:4] = centre
    r[4:7] = c * x + s * y; r[7:10] = -s * x + c * y; r[10:13] = z
    r[13] = unit; r[14] = bright; r[15] = dust; r[16] = bound; r[17] = seed; r[18] = math.tan(math.radians(pitch))
    return r


@njit(**FM)
def sample(v, x, y, z, fp, o):
    """o = emission of (4300 K, 12000 K, H II light) and dust opacity in V, all per body unit."""
    k = int(v[0]); s = int(v[17])
    o[0] = o[1] = o[2] = o[3] = 0.0
    if k == 1:
        R2 = x * x + y * y; R = math.sqrt(R2) + 1e-6
        az = abs(z)
        r2 = R2 + 1.7 * z * z
        bul = 0.9 * math.exp(-math.sqrt(r2) / 1.3) / (r2 + 0.09)
        o[0] = bul + 0.42 * math.exp(-R / 3.0 - az / 0.35)
        if az < 1.6:
            ph = 2 * (math.atan2(y, x) - math.log(R / 3 + 0.12) / v[18])
            wob = 1.1 * fbm(x, y, z, 0.33, fp, s + 31, 3)
            arm = math.exp(2.6 * (math.cos(ph + wob) - 1))
            lane = math.exp(3.2 * (math.cos(ph + wob + 0.75) - 1))
            inner = 1 / (1 + math.exp(-(R - 1.9) * 3.0))
            n = fbm(x, y, z * 2.0, 0.9, fp, s, 5)
            yz = math.exp(-0.5 * (z / 0.13) ** 2)
            o[1] = 0.62 * math.exp(-R / 3.9) * inner * yz * (0.10 + 1.5 * arm) * math.exp(2.6 * n)
            nn = fbm(x, y, z, 1.7, fp, s + 77, 4)
            o[2] = 0.95 * math.exp(-R / 4.2) * inner * yz * arm * max(nn - 0.16, 0.0) ** 1.5 * 9
            n2 = fbm(x, y, z * 2.2, 1.15, fp, s + 13, 5)
            o[3] = 3.4 * math.exp(-R / 4.6) * inner * math.exp(-0.5 * (z / 0.12) ** 2) * (0.16 + 1.5 * lane) * math.exp(3.0 * n2 - 0.55)
    elif k == 3:
        r = math.sqrt(x * x + y * y + 1.9 * z * z)
        o[0] = 1.1 * math.exp(-r / 6.0) / (r * r + 0.25)
    else:
        r2 = x * x + y * y + z * z
        if r2 < 1:
            r = math.sqrt(r2)
            wx = 0.35 * fbm(x, y, z, 1.7, fp, s + 40, 2); wy = 0.35 * fbm(x, y, z, 1.7, fp, s + 50, 2)
            n = fbm(x + wx, y + wy, z, 2.3, fp, s, 6)
            e = fbm(x + wy, y - wx, z + wx, 4.1, fp, s + 9, 6)
            edge = min((1 - r) * 3, 1.0)
            fil = math.exp(-(e / 0.05) ** 2)            # thin sheets where the noise passes zero
            d = max(0.75 - r + 1.3 * n, 0.0)
            o[2] = edge * d * (0.25 + 2.6 * fil)
            o[1] = edge * 0.35 * d * d * max(0.3 - n, 0.0) * 3
            o[3] = edge * 9.0 * max(n - 0.10, 0.0) * (0.4 + 1.5 * max(0.5 + e, 0.0))


@njit(**FM)
def weights(g):
    W = np.empty((3, 3))
    for b in range(3):
        W[0, b] = planck(4300 * g, b); W[1, b] = planck(12000 * g, b) * 0.12
    W[2, 0] = 1.0 * g ** 3; W[2, 1] = 0.22 * g ** 3; W[2, 2] = 0.42 * g ** 3
    return W


@njit(**FM)
def march(xa, d, len_, vols, W, dist, pix, I, Tr, cnt, q):
    """Straight piece from xa, length len_ (scene units). dist = path length already travelled."""
    nv = vols.shape[0]
    if nv == 0: return
    ta = np.empty(nv); tb = np.empty(nv)
    lo = 1e300; hi = -1e300
    for i in range(nv):
        v = vols[i]
        R = v[16] * v[13]
        c0, c1, c2 = v[1] - xa[0], v[2] - xa[1], v[3] - xa[2]
        S = c0 * d[0] + c1 * d[1] + c2 * d[2]
        p0, p1, p2 = c0 - S * d[0], c1 - S * d[1], c2 - S * d[2]
        h2 = R * R - (p0 * p0 + p1 * p1 + p2 * p2)
        ta[i] = 1e300; tb[i] = -1e300
        if h2 > 0:
            h = math.sqrt(h2)
            a, b = max(S - h, 0.0), min(S + h, len_)
            if b > a: ta[i] = a; tb[i] = b; lo = min(lo, a); hi = max(hi, b)
    if hi <= lo: return
    t = lo
    o = np.empty(4)
    for it in range(4000):
        if t >= hi: break
        # step: the finest wanted by a volume here, and the next entry
        h = hi - t; any_ = False
        for i in range(nv):
            if ta[i] > t: h = min(h, max(ta[i] - t, 1e-12 * hi)) if ta[i] < 1e299 else h; continue
            if tb[i] <= t: continue
            any_ = True
            v = vols[i]; un = v[13]
            if v[0] == 2:
                s = 0.022 * un
            else:
                z = ((xa[0] + d[0] * t - v[1]) * v[10] + (xa[1] + d[1] * t - v[2]) * v[11] + (xa[2] + d[2] * t - v[3]) * v[12]) / un
                dz = abs(d[0] * v[10] + d[1] * v[11] + d[2] * v[12])
                s = un * min(0.055 + 0.30 * abs(z), 0.9) if v[0] == 1 else 0.35 * un
                if v[0] == 1 and abs(z) < 0.4: s = un * min(0.05 / max(dz, 0.25), 0.16)
            h = min(h, s * q, max(tb[i] - t, 1e-12 * hi))
        if any_:
            tm = t + 0.5 * h
            j = np.zeros(3); kap = 0.0
            for i in range(nv):
                if ta[i] <= tm and tb[i] >= tm:
                    v = vols[i]; un = v[13]
                    c0, c1, c2 = xa[0] + d[0] * tm - v[1], xa[1] + d[1] * tm - v[2], xa[2] + d[2] * tm - v[3]
                    sample(v, (c0 * v[4] + c1 * v[5] + c2 * v[6]) / un, (c0 * v[7] + c1 * v[8] + c2 * v[9]) / un,
                           (c0 * v[10] + c1 * v[11] + c2 * v[12]) / un, (dist + tm) * pix / un, o)
                    cnt[0] += 1
                    e = v[14] / un
                    j[0] += e * o[0]; j[1] += e * o[1]; j[2] += e * o[2]
                    kap += v[15] * o[3] / un
            for b in range(3):
                x = kap * KD[b] * h
                f = (1 - math.exp(-x)) / x if x > 1e-6 else 1 - 0.5 * x
                I[b] += Tr[b] * f * h * (j[0] * W[0, b] + j[1] * W[1, b] + j[2] * W[2, b])
                Tr[b] *= math.exp(-x)
            if Tr[0] < 1e-3: return
        t += h


# ---- the gas disc --------------------------------------------------------------------------------
def page_thorne(a, rmax=60.0, n=400):
    """Flux of a thin disc (Page & Thorne 1974) by quadrature: columns r, T/Tmax. Returns also r_isco."""
    z1 = 1 + (1 - a * a) ** (1 / 3) * ((1 + a) ** (1 / 3) + (1 - a) ** (1 / 3))
    z2 = math.sqrt(3 * a * a + z1 * z1)
    ri = 3 + z2 - math.copysign(math.sqrt((3 - z1) * (3 + z1 + 2 * z2)), a if a else 1)
    r = ri + (rmax - ri) * np.linspace(0, 1, 6000) ** 2
    Om = 1 / (r ** 1.5 + a)
    den = np.sqrt(1 - 3 / r + 2 * a / r ** 1.5)
    E = (1 - 2 / r + a / r ** 1.5) / den
    Lz = np.sqrt(r) * (1 - 2 * a / r ** 1.5 + a * a / r ** 2) / den
    dL = np.gradient(Lz, r); dO = np.gradient(Om, r)
    f = (E - Om * Lz) * dL
    J = np.concatenate([[0], np.cumsum(0.5 * (f[1:] + f[:-1]) * np.diff(r))])
    F = -dO / (E - Om * Lz) ** 2 * J / r
    T = np.maximum(F, 0) ** 0.25
    rr = np.linspace(ri, rmax, n)
    return np.stack([rr, np.interp(rr, r, T / T.max())], 1), ri, E[0]


# disc row: 0 on, 1 spin a, 2 r_in, 3 r_out, 4 T peak (K), 5 H/r, 6 vertical optical depth at 10,
#           7 brightness, 8 scattering share (1 - photon destruction), 9 turbulence, 10 rotation phase
def disc_row(a, rin, rout=30.0, Tmax=9000.0, h=0.04, tau=6.0, bright=1.0, scat=0.0, turb=0.8, phase=0.0):
    return np.array([1.0, a, rin, rout, Tmax, h, tau, bright, scat, turb, phase])


NODISC = np.zeros(11)


@njit(**FM)
def disc_local(D, TT, r, nz, ph, lam, Ecam):
    """(opacity per length in the gas frame, source per band x3, photon frequency in the gas frame)."""
    if r < D[2] or r > D[3]: return 0.0, 0.0, 0.0, 0.0, 1.0
    z = r * nz; H = D[5] * r
    q = z / H
    if q * q > 25: return 0.0, 0.0, 0.0, 0.0, 1.0
    a = D[1]
    sr = r * math.sqrt(r)
    ut = (1 + a / sr) / math.sqrt(max(1 - 3 / r + 2 * a / sr, 1e-9))
    Om = 1 / (sr + a)
    nu = ut * (1 + Om * lam) * Ecam                # backward ray: lam has the opposite sign
    fade = min((r - D[2]) / 0.4, 1.0) * min((D[3] - r) / (0.25 * D[3]), 1.0)
    tau0 = D[6] * (r / 10) ** -0.5 * fade
    if D[9] > 0:
        # turbulence sheared by the orbit: keyed to the gas's own azimuth
        p2 = ph - Om * D[10]
        n = fbm(math.log(r) * 14, 3.6 * math.cos(p2), 3.6 * math.sin(p2) + 4 * q * D[5], 1.7, 0.0, 5, 5) + 0.35 * math.sin(p2 * 2 + 5 * math.log(r))
        tau0 *= math.exp(D[9] * 2.0 * n)
    al = tau0 / (2.5066 * H) * math.exp(-0.5 * q * q)
    x = (r - TT[0, 0]) / (TT[1, 0] - TT[0, 0]); i = min(max(int(x), 0), TT.shape[0] - 2)
    T = D[4] * (TT[i, 1] + (x - i) * (TT[i + 1, 1] - TT[i, 1])) if x < TT.shape[0] - 1 else D[4] * TT[-1, 1]
    if x < 0: T = 0.0
    # source function with scattering: Eddington two-stream slab with photon destruction eps
    fac = 1.0
    if D[8] > 0:
        eps = 1 - D[8]; ka = math.sqrt(3 * eps)
        up = 0.5 * math.erfc(abs(q) / 1.41421356)     # optical depth share above this height
        th = 0.5 * tau0; t = abs(th - tau0 * up)
        den = math.cosh(min(ka * th, 300.0)) + 2 * ka / 3 * math.sinh(min(ka * th, 300.0))
        fac = 1 - (1 - eps) * math.cosh(min(ka * t, 300.0)) / den
    Tg = T / nu
    return al, fac * D[7] * planck(Tg, 0), fac * D[7] * planck(Tg, 1), fac * D[7] * planck(Tg, 2), nu


@njit(**FM)
def interp_knot(A, B, t, o):
    """Cubic Hermite in Mino time for u, n and psi."""
    h = B[0] - A[0]; s = t
    h00 = (1 + 2 * s) * (1 - s) ** 2; h10 = s * (1 - s) ** 2 * h
    h01 = s * s * (3 - 2 * s); h11 = s * s * (s - 1) * h
    o[0] = h00 * A[1] + h10 * A[2] + h01 * B[1] + h11 * B[2]
    for j in range(3):
        o[1 + j] = h00 * A[3 + j] + h10 * A[6 + j] + h01 * B[3 + j] + h11 * B[6 + j]
    o[4] = h00 * A[9] + h10 * A[10] + h01 * B[9] + h11 * B[10]


@njit(**FM)
def disc_march(KN, i0, i1, D, TT, a, Ecam, I, Tr, cnt, ns):
    """Samples only where the disc is: knot intervals that touch |z| < 5H, about ns samples through
    each crossing, spaced by height, radius and optical depth."""
    o = np.empty(5)
    lim = 5 * D[5]
    for i in range(i0, i1 - 1):
        A, B = KN[i], KN[i + 1]
        za, zb = A[5], B[5]
        if (za > lim and zb > lim) or (za < -lim and zb < -lim): continue
        if max(A[1], B[1]) < 1 / D[3] and min(A[1], B[1]) < 0.5 / D[3]: continue
        # steps even in z/H, halved where one step would hide more than `tmax` optical depth
        dz = abs(zb - za) / D[5]
        lr = abs(math.log(max(B[1], 1e-4) / max(A[1], 1e-4)))   # and never far in radius (grazing views)
        n = int(min(max(math.ceil(dz * ns / 10), math.ceil(lr * ns / 2), 1), 64))
        tmax = 6.0 / ns
        H = B[0] - A[0]; t = 0.0; dt = 1.0 / n; back = 0
        while t < 1 - 1e-9:
            st = min(dt, 1 - t)
            interp_knot(A, B, t + 0.5 * st, o)
            r = 1 / max(o[0], 1e-9)
            nn = math.sqrt(o[1] ** 2 + o[2] ** 2 + o[3] ** 2)
            ph = math.atan2(o[2], o[1]) + o[4]
            al, s0, s1, s2, nu = disc_local(D, TT, r, o[3] / nn, ph, A[11], Ecam)
            cnt[1] += 1
            S = r * r + a * a * o[3] ** 2
            x = al * nu / Ecam * S * H * st        # opacity x length in the gas frame
            if x > tmax and st > 1.0 / (n * 256) and back < 8:
                dt = st * max(min(0.7 * tmax / x, 0.5), 0.1); back += 1; continue
            back = 0
            t += st
            dt = 1.0 / n if x <= 0 else min(st * min(0.7 * tmax / x, 2.0), 1.0 / n)
            if al <= 0: continue
            e = math.exp(-x)
            for b in range(3):
                I[b] += Tr[b] * (1 - e) * (s0 if b == 0 else (s1 if b == 1 else s2))
                Tr[b] *= e
            if Tr[0] < 1e-3: return


@njit(**FM)
def flat_knots(x, d, l, KN, nk, R):
    """The same record for a straight ray: the picture with bending switched off."""
    m = l[3]; M, a = P.rot_to(l[5:8])
    X = M @ ((x - l[:3]) / m); D = M @ d
    S = -(X[0] * D[0] + X[1] * D[1] + X[2] * D[2])
    p = X + S * D; b2 = p[0] ** 2 + p[1] ** 2 + p[2] ** 2
    R = min(R / m, 200.0)
    if b2 > R * R: return nk, False, 0.0
    lam = X[0] * D[1] - X[1] * D[0]
    b = math.sqrt(max(b2, 1e-6))
    t0 = math.atan(max(-math.sqrt(R * R - b2), -S) / b) if S > -R else 9.0
    t1 = math.atan(math.sqrt(R * R - b2) / b)
    if t0 >= t1: return nk, False, 0.0
    n = 80; hit = False
    for i in range(n + 1):
        th = t0 + (t1 - t0) * i / n
        s = b * math.tan(th); r = b / math.cos(th)
        k = KN[nk]
        k[0] = th / b                              # d(tau) = ds/r^2
        k[1] = 1 / r; k[2] = -math.sin(th) / 1.0
        for j in range(3):
            k[3 + j] = (p[j] + s * D[j]) / r
            k[6 + j] = (D[j] * r - (p[j] + s * D[j]) * s / r)
        k[9] = 0; k[10] = 0; k[11] = lam; k[12] = 0
        nk += 1
        if r < 1 + math.sqrt(1 - a * a) and not hit: hit = True; break
    return nk, hit, a


# ---- spheres (companion stars) and sky -------------------------------------------------------------
# row: 0-2 centre, 3 radius, 4 T, 5 brightness, 6 seed
@njit(**FM)
def sphere_hit(xa, xb, S):
    """Nearest hit along the chord: (t in 0..1 or 2, which)."""
    bt = 2.0; bi = -1
    e = xb - xa
    A = e[0] ** 2 + e[1] ** 2 + e[2] ** 2
    if A == 0: return bt, bi
    for i in range(S.shape[0]):
        o = xa - S[i, :3]
        B = o[0] * e[0] + o[1] * e[1] + o[2] * e[2]
        tc = -B / A
        p = o + e * tc
        h2 = S[i, 3] ** 2 - (p[0] ** 2 + p[1] ** 2 + p[2] ** 2)
        if h2 < 0: continue
        t = tc - math.sqrt(h2 / A)
        if 0 <= t <= 1 and t < bt: bt = t; bi = i
    return bt, bi


@njit(**FM)
def shade(S, hit, d, g, I, Tr):
    n = (hit - S[:3]) / S[3]
    mu = max(-(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]), 0.0)
    f = 1 - 0.62 * (1 - mu)
    if S[6] > 0:
        w = fbm(n[0] * 3, n[1] * 3, n[2] * 3, 3.0, 0.0, int(S[6]), 5)
        f *= 1 + 0.30 * w
    for b in range(3):
        I[b] += Tr[b] * f * S[5] * planck(S[4] * g, b); Tr[b] = 0.0


@njit(**FM)
def far_sky(d, level, seed, out):
    """Galaxies too far to have a parallax: small ellipses hashed on cube-face cells."""
    a0, a1, a2 = abs(d[0]), abs(d[1]), abs(d[2])
    if a0 >= a1 and a0 >= a2: f = 0 if d[0] > 0 else 1; u, v, w = d[1] / a0, d[2] / a0, a0
    elif a1 >= a2: f = 2 if d[1] > 0 else 3; u, v, w = d[0] / a1, d[2] / a1, a1
    else: f = 4 if d[2] > 0 else 5; u, v, w = d[0] / a2, d[1] / a2, a2
    out[0] = out[1] = out[2] = 0.0
    for lay in range(3):
        N = (18.0, 42.0, 95.0)[lay]
        x, y = u * N, v * N
        i, j = int(math.floor(x)), int(math.floor(y))
        for p in range(-1, 2):
            for q in range(-1, 2):
                a, b = i + p, j + q
                if _h(a, b, f, seed + 11 + lay) > 0.62: continue
                cx = a + _h(a, b, f, seed + 21 + lay); cy = b + _h(a, b, f, seed + 31 + lay)
                re = 0.045 + 0.13 * _h(a, b, f, seed + 41 + lay) ** 2.2
                th = 6.2832 * _h(a, b, f, seed + 51 + lay)
                ax = 0.28 + 0.7 * _h(a, b, f, seed + 61 + lay)
                T = 3400 + 7500 * _h(a, b, f, seed + 71 + lay) ** 2
                dx, dy = x - cx, y - cy
                c, s = math.cos(th), math.sin(th)
                r = math.sqrt((c * dx + s * dy) ** 2 + ((-s * dx + c * dy) / ax) ** 2) / re
                if r > 5.5: continue
                br = level * (0.25 + 1.4 * _h(a, b, f, seed + 81 + lay) ** 2) * math.exp(-1.68 * r) * (1 + 1.6 * math.exp(-6 * r))
                for k in range(3): out[k] += br * planck(T, k) * (1.0 if T < 6000 else 0.35)


# ---- the frame -------------------------------------------------------------------------------------
def camera(eye, look, up=(0, 0, 1), fov=60.0, w=1280, h=720):
    f = np.asarray(look, float); f = f / np.linalg.norm(f)
    r = np.cross(f, np.asarray(up, float)); r /= np.linalg.norm(r)
    u = np.cross(r, f)
    p = 2 * math.tan(math.radians(fov) / 2) / w
    return np.asarray(eye, float), np.stack([r, u, f]), p, w, h


@njit(**FM)
def pixel_dir(B, p, w, h, x, y):
    d = B[2] + B[0] * ((x - 0.5 * w) * p) - B[1] * ((y - 0.5 * h) * p)
    return d / math.sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2)


@njit(**FM)
def knot_world(KN, i, l):
    """World position of a knot of hole l."""
    m = l[3]; M, a = P.rot_to(l[5:8])
    r = 1 / max(KN[i, 1], 1e-9)
    c, s = math.cos(KN[i, 9]), math.sin(KN[i, 9])
    n = np.array([c * KN[i, 3] - s * KN[i, 4], s * KN[i, 3] + c * KN[i, 4], KN[i, 5]])
    n = n / math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
    return l[:3] + (M.T @ n) * (P.iso_from_bl(r, a) * m)


@njit(**FM)
def radiance(x, d, L, T, vols, sph, D, TT, Ecam, bend, opt, pix, level, seed, q, dns, I, Tr, cnt, V, KN):
    """One ray through everything. Ecam = photon energy at infinity over energy at the camera."""
    W = weights(1 / Ecam)
    for b in range(3): I[b] = 0.0; Tr[b] = 1.0
    dist = 0.0
    if bend:
        n, st, ns, E, nk = P.trace(x, d, L, T, V, KN, opt)
        cnt[2] += ns
    else:
        n = 1; st = 0; V[0, :3] = x; V[0, 3:6] = d; V[0, 6] = 0
        if D[0] > 0:
            n0, hit, a = flat_knots(x, d, L[0], KN, 0, 1e9)
            if n0 > 0: disc_march(KN, 0, n0, D, TT, a, Ecam, I, Tr, cnt, dns)
            if hit: return
        else:
            for i in range(L.shape[0]):
                if L[i, 8] == 0:                   # a black ball at the horizon, for the "off" picture
                    c = L[i, :3] - x; S = c[0] * d[0] + c[1] * d[1] + c[2] * d[2]
                    if S > 0 and c[0] ** 2 + c[1] ** 2 + c[2] ** 2 - S * S < (2 * L[i, 3]) ** 2: st = 1
    for i in range(n):
        a = V[i, :3].copy(); e = V[i, 3:6].copy()
        if V[i, 6] == 0:
            if i + 1 < n:
                c = V[i + 1, :3] - a; len_ = math.sqrt(c[0] ** 2 + c[1] ** 2 + c[2] ** 2)
            else:
                if st == 1 and bend: break
                len_ = 1e30
            stop = False
            if sph.shape[0]:
                t, j = sphere_hit(a, a + e * min(len_, 1e14), sph)
                if j >= 0: len_ = t * min(len_, 1e14); stop = True
            march(a, e, len_, vols, W, dist, pix, I, Tr, cnt, q)
            if stop: shade(sph[j], a + e * len_, e, 1 / Ecam, I, Tr); return
            dist += len_
        else:
            i0, i1 = int(V[i, 7]), int(V[i, 8])
            l = L[int(V[i, 9])]
            if V[i, 6] == 1 and D[0] > 0: disc_march(KN, i0, i1, D, TT, P.rot_to(l[5:8])[1], Ecam, I, Tr, cnt, dns)
            near = vols.shape[0] > 0 and vols[:, 13].min() < 1e5 * l[3]
            if near or sph.shape[0]:
                xa = a
                for k in range(i0 + 1, i1):
                    if V[i, 6] == 1: xb = knot_world(KN, k, l)
                    else: xb = KN[k, 1:4].copy()
                    c = xb - xa; ln = math.sqrt(c[0] ** 2 + c[1] ** 2 + c[2] ** 2)
                    if ln > 0:
                        t, j = sphere_hit(xa, xb, sph) if sph.shape[0] else (2.0, -1)
                        if near: march(xa, c / ln, ln * min(t, 1.0), vols, W, dist, pix, I, Tr, cnt, q)
                        if j >= 0: shade(sph[j], xa + c * t, c / ln, 1 / Ecam, I, Tr); return
                        dist += ln
                    xa = xb
        if Tr[0] < 1e-3: return
    if st == 1: return
    if level > 0:
        o = np.empty(3)
        far_sky(V[n - 1, 3:6] if bend else d, level, seed, o)
        for b in range(3): I[b] += Tr[b] * o[b]


@njit(parallel=True, cache=True)
def render(eye, B, p, w, h, ss, L, T, vols, sph, D, TT, Ecam, bend, opt, level, seed, q, dns):
    out = np.zeros((h, w, 3)); cnts = np.zeros((h, 3))
    for y in prange(h):
        V = np.empty((4 * L.shape[0] + 8, 10)); KN = np.empty((3000, 13))
        I = np.empty(3); Tr = np.empty(3); cnt = np.zeros(3)
        for x in range(w):
            for k in range(ss * ss):
                d = pixel_dir(B, p, w, h, x + (k % ss + 0.5) / ss, y + (k // ss + 0.5) / ss)
                radiance(eye, d, L, T, vols, sph, D, TT, Ecam, bend, opt, p / ss, level, seed, q, dns, I, Tr, cnt, V, KN)
                for b in range(3): out[y, x, b] += I[b] / (ss * ss)
        cnts[y] = cnt
    return out, cnts


@njit(parallel=True, cache=True)
def transmittance(eye, B, p, w, h, L, T, vols, opt, pts, q):
    """Dust along the bent path at given picture positions: point stars go through the same gas."""
    out = np.ones((pts.shape[0], 3)); W = weights(1.0)
    for i in prange(pts.shape[0]):
        V = np.empty((4 * L.shape[0] + 8, 10)); KN = np.empty((3000, 13)); I = np.zeros(3); Tr = np.ones(3); cnt = np.zeros(3)
        n, st, _, _, _ = P.trace(eye, pixel_dir(B, p, w, h, pts[i, 0], pts[i, 1]), L, T, V, KN, opt)
        dist = 0.0
        for k in range(n):
            if V[k, 6] != 0: continue
            a = V[k, :3].copy(); ln = 1e30
            if k + 1 < n: c = V[k + 1, :3] - a; ln = math.sqrt(c[0] ** 2 + c[1] ** 2 + c[2] ** 2)
            march(a, V[k, 3:6].copy(), ln, vols, W, dist, p, I, Tr, cnt, q); dist += ln
        out[i] = Tr
    return out


def cam_energy(eye, L):
    """Static camera: product of 1 + potentials of everything (holes exactly when alone)."""
    S = W = 0.0
    for l in L:
        r = np.linalg.norm(np.asarray(eye) - l[:3])
        if l[8] == 0: S += l[3] / (2 * r)
    return (1 - S) / (1 + S)


EMPTY = np.zeros((0, 20)); NOSPH = np.zeros((0, 7)); NOTT = np.zeros((2, 2)); NOTT[1, 0] = 1


def frame(cam, lenses, vols=None, sph=None, disc=None, TT=None, bend=True, opt=None, ss=2, level=0.0, seed=3, q=1.0,
          dns=24, Ecam=None):
    eye, B, p, w, h = cam
    L, T = lenses.arrays()
    v = EMPTY if vols is None or len(vols) == 0 else np.array(vols)
    s = NOSPH if sph is None else np.array(sph, float)
    D = NODISC if disc is None else disc
    TT = NOTT if TT is None else TT
    opt = P.DENSE if opt is None else opt
    E = cam_energy(eye, L) if Ecam is None else Ecam
    return render(eye, B, p, w, h, ss, L, T, v, s, D, TT, E, bend, opt, level, seed, q, dns)


def tone(img, exposure=1.0, sat=1.12):
    """Filmic curve on luminance with hue kept; display only."""
    x = np.maximum(img * exposure, 0)
    Y = x @ np.array([0.30, 0.55, 0.15])
    k = Y * (1 + Y / 16) / (1 + Y) / np.maximum(Y, 1e-9)
    z = x * k[..., None]
    m = (Y * k)[..., None]
    z = np.maximum(m + (z - m) * sat, 0)
    over = np.maximum(z.max(-1, keepdims=True) - 1, 0)
    z = np.minimum(z + over * 0.35, 1)
    return (255 * np.where(z < 0.0031308, 12.92 * z, 1.055 * np.maximum(z, 1e-9) ** (1 / 2.4) - 0.055) + 0.5).astype(np.uint8)
