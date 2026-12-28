"""The exact side: ion balance, heat balance, level populations. Plain loops, compiled by numba when it is installed.

EXACT for its data: steady-state levels (5x5, rotor), two- and three-level closed forms, photon-counting ion chains.
APPROXIMATE: on-the-spot diffuse field, one-parameter family of hardened spectra, escape probability instead of transfer
(checked against an exact slab in slab.py), constant collision strengths.
"""
import numpy as np
import matter as m
try: from numba import njit, prange
except ImportError:
    prange = range
    def njit(*a, **k): return a[0] if a and callable(a[0]) else (lambda f: f)

# ------------------------------------------------------------ closed forms
def two_level(n, ncr, x, r): 
    """Upper share of all atoms: weight ratio times Boltzmann factor x, n/ncr collisions out, r absorptions per emission."""
    c = n / ncr; up = c * x + r; return up / (up + 1 + c + 0 * r)
def three_level(g, x1, x2, C10, C20, C21, A10, A20, A21):
    """Shares of levels 1 and 2 (exact). C are downward collision rates (1/s), x = gu/gl exp(-E/kT) from level 0."""
    C01, C02, C12 = C10 * x1, C20 * x2, C21 * x2 / x1
    R10, R20, R21 = A10 + C10, A20 + C20, A21 + C21
    # n1 (R10 + C12) = n0 C01 + n2 R21 ; n2 (R20 + R21) = n0 C02 + n1 C12
    d = (R10 + C12) * (R20 + R21) - R21 * C12
    a, b = (C01 * (R20 + R21) + R21 * C02) / d, (C02 * (R10 + C12) + C12 * C01) / d
    return a / (1 + a + b), b / (1 + a + b)

@njit(cache=True)
def gauss(M, b, n):
    for i in range(n):
        p = i
        for r in range(i + 1, n):
            if abs(M[r, i]) > abs(M[p, i]): p = r
        if p != i:
            for c in range(n): M[i, c], M[p, c] = M[p, c], M[i, c]
            b[i], b[p] = b[p], b[i]
        for r in range(i + 1, n):
            f = M[r, i] / M[i, i]
            if f != 0:
                for c in range(i, n): M[r, c] -= f * M[i, c]
                b[r] -= f * b[i]
    for i in range(n - 1, -1, -1):
        s = b[i]
        for c in range(i + 1, n): s -= M[i, c] * b[c]
        b[i] = s / M[i, i]

# ------------------------------------------------------------ packed atomic data
FI = list(m.FIVE); NF = len(FI)
F_E = np.array([m.FIVE[k][0] for k in FI], float); F_G = np.array([m.FIVE[k][1] for k in FI], float)
F_T = np.zeros((NF, 10, 4)); F_N = np.array([len(m.FIVE[k][2]) for k in FI])
for i, k in enumerate(FI):
    for q, t in enumerate(m.FIVE[k][2]): F_T[i, q] = t
F_ION = np.array([m.POS[k] for k in FI])
W_ION = np.array([m.POS[k] for k in m.TWO for _ in m.TWO[k]]); W_D = np.array([r for k in m.TWO for r in m.TWO[k]], float)
NI = len(m.IONS); NE = len(m.EL)
START = np.array([m.POS[e, 0] for e in m.EL]); NST = np.array([len(m.IP[e]) for e in m.EL])
REC = np.zeros((NI, 2)); CX = np.zeros(NI)
for (e, j), v in m.REC.items(): REC[m.POS[e, j]] = v
for (e, j), v in m.CX.items(): CX[m.POS[e, j]] = v
IPV = np.array([m.IP[e][j] if j < len(m.IP[e]) else 1e9 for e, j in m.IONS])
CHG = np.array([j for _, j in m.IONS], float); ELI = np.array([m.EL.index(e) for e, _ in m.IONS])
# Lines in order: five-level, two-level, H case B, helium.
LINES = []
for k in FI:
    for u, l, a, o in m.FIVE[k][2]:
        LINES.append((k[0], k[1], 1e4 / (m.FIVE[k][0][u] - m.FIVE[k][0][l]) if a > 0 else 0.))
KEEP = np.array([um > 0 and um < 400 for _, _, um in LINES])
LINES = [x for x, q in zip(LINES, KEEP) if q]
LINES += [(k[0], k[1], r[0]) for k in m.TWO for r in m.TWO[k]]
NCOLL = len(LINES)
LINES += [("H", 1, um) for _, um, _ in m.CB_LINES] + [(e, j, um) for e, j, um, _, _ in m.RECL]
UM = np.array([x[2] for x in LINES]); LEL = np.array([m.EL.index(x[0]) for x in LINES])
CB = np.array([t for _, _, t in m.CB_LINES]); HE = np.array([(j, c, p) for _, j, _, c, p in m.RECL], float)
IHB = [k for k, _, _ in m.CB_LINES].index("Hb")
NL = len(LINES)

@njit(cache=True)
def five(i, T, ne, pop, M):
    for a in range(5):
        for b in range(5): M[a, b] = 0.
    s = 8.629e-6 / np.sqrt(T) * ne
    for q in range(F_N[i]):
        u, l, A, o = int(F_T[i, q, 0]), int(F_T[i, q, 1]), F_T[i, q, 2], F_T[i, q, 3]
        dn = A + s * o / F_G[i, u]; up = s * o / F_G[i, l] * np.exp(-1.438777 * (F_E[i, u] - F_E[i, l]) / T)
        M[l, u] += dn; M[u, u] -= dn; M[u, l] += up; M[l, l] -= up
    for b in range(5): M[0, b] = 1.
    pop[0] = 1.
    for b in range(1, 5): pop[b] = 0.
    gauss(M, pop, 5)

@njit(cache=True)
def coll_lines(T, ne, out, pop, M, x, need_all):
    """erg/s per ion in each collisional line (before KEEP), for ions with a share x > 1e-7 or all."""
    k = 0
    for i in range(NF):
        if need_all or x[F_ION[i]] > 1e-7:
            five(i, T, ne, pop, M)
            for q in range(F_N[i]):
                u, l = int(F_T[i, q, 0]), int(F_T[i, q, 1])
                out[k + q] = pop[u] * F_T[i, q, 2] * 1.98645e-16 * (F_E[i, u] - F_E[i, l])
        else:
            for q in range(F_N[i]): out[k + q] = 0.
        k += F_N[i]
    s = 8.629e-6 / np.sqrt(T) * ne
    for q in range(W_D.shape[0]):
        um, gl, gu, A, o = W_D[q]
        q21 = s * o / gu; q12 = s * o / gl * np.exp(-14387.77 / (um * T))
        out[k + q] = q12 / (q12 + q21 + A) * A * 1.98645e-12 / um
    return k + W_D.shape[0]

@njit(cache=True)
def balance(phi, n, gam, heat, ab, x, wrk, lo=300., hi=6e4):
    """T, n_e and ion shares of gas of hydrogen density n in an ionising flux phi (1/cm2/s) with rates per unit flux."""
    lines, pop, M = wrk[0], wrk[1], wrk[2:7, :5]
    ab_ion = ab
    ne = n * 1.1; T = 8000.; a, b = np.log(lo), np.log(hi); fa, fb = 1., -1.; side = 0; t = np.log(T)
    for it in range(40):
        T = np.exp(t); t4 = T / 1e4
        for sub in range(12):
            old = ne; nh0 = x[0] * n; s = 0.
            for e in range(NE):
                i0 = START[e]; big = 1.; tot = 1.; x[i0] = 1.
                for j in range(NST[e]):
                    up = phi * gam[i0 + j] + 1e-30
                    dn = ne * REC[i0 + j, 0] * t4 ** REC[i0 + j, 1] + nh0 * CX[i0 + j]
                    if e == 0: up += ne * 5.85e-11 * np.sqrt(T) * np.exp(-157809. / T) + 1e-16
                    if e == 4 and j == 0: up += x[1] * n * 9.1e-10 * np.exp(-227. / T)
                    x[i0 + j + 1] = x[i0 + j] * up / dn; tot += x[i0 + j + 1]
                for j in range(NST[e] + 1):
                    x[i0 + j] /= tot; s += x[i0 + j] * CHG[i0 + j] * ab[e]
            ne = max(np.sqrt(old * s * n) if sub < 8 else s * n, 1e-5 * n)
            if abs(ne / old - 1) < 1e-5: break
        G = 0.; z2 = 0.
        for i in range(NI): G += phi * x[i] * ab[ELI[i]] * heat[i]; z2 += x[i] * ab[ELI[i]] * CHG[i] ** 2
        nl = coll_lines(T, ne, lines, pop, M, x, False); cool = 0.; k = 0
        for i in range(NF):
            c = 0.
            for q in range(F_N[i]): c += lines[k + q]
            k += F_N[i]; cool += c * x[F_ION[i]] * ab[ELI[F_ION[i]]]
        for q in range(W_D.shape[0]): cool += lines[k + q] * x[W_ION[q]] * ab[ELI[W_ION[q]]]
        cool += ne * (1.42e-27 * 1.2 * np.sqrt(T) * z2 + .7 * 1.380649e-16 * T * 2.6e-13 * t4 ** -.8 * x[1] * (1 + .1))
        cool += ne * x[0] * 7.5e-19 * np.exp(-118348. / T) / (1 + np.sqrt(T / 1e5))        # Lyman alpha (Cen 1992)
        f = np.log((G + 3e-27 / 1.) / max(cool, 1e-60))
        if abs(f) < 1e-5 or b - a < 1e-6: break
        if f > 0: a, fa = t, f; fb = fb * .5 if side == 1 else fb; side = 1
        else: b, fb = t, f; fa = fa * .5 if side == -1 else fa; side = -1
        t = (a * fb - b * fa) / (fb - fa) if it > 1 else .5 * (a + b)
        if not (a < t < b): t = .5 * (a + b)
    return T, ne

@njit(cache=True)
def caseb(k, T, ne):
    y = min(max(np.log10(T), CB_T[0]), CB_T[-1]); w = min(max(np.log10(ne), CB_N[0]), CB_N[-1]); i = 0; j = 0
    while i < len(CB_T) - 2 and CB_T[i + 1] < y: i += 1
    while j < len(CB_N) - 2 and CB_N[j + 1] < w: j += 1
    f = (y - CB_T[i]) / (CB_T[i + 1] - CB_T[i]); g = (w - CB_N[j]) / (CB_N[j + 1] - CB_N[j]); t = CB[k]
    return 10 ** ((1 - f) * ((1 - g) * t[i, j] + g * t[i, j + 1]) + f * ((1 - g) * t[i + 1, j] + g * t[i + 1, j + 1]))
CB_T, CB_N = m.CB_T, m.CB_N

@njit(cache=True)
def emit(T, ne, n, x, ab, wrk, out, per_atom=False):
    """erg/cm3/s in every line; with per_atom, per atom of the line's element instead of times its abundance."""
    lines, pop, M = wrk[0], wrk[1], wrk[2:7, :5]; coll_lines(T, ne, lines, pop, M, x, False); k = 0; z = 0
    for i in range(NF):
        for q in range(F_N[i]):
            if KEEP[k]: out[z] = lines[k] * x[F_ION[i]] * n * (1. if per_atom else ab[ELI[F_ION[i]]]); z += 1
            k += 1
    for q in range(W_D.shape[0]): out[z] = lines[k + q] * x[W_ION[q]] * n * (1. if per_atom else ab[ELI[W_ION[q]]]); z += 1
    for q in range(CB.shape[0]): out[z] = caseb(q, T, ne) * ne * n * x[1]; z += 1
    hb = caseb(IHB, T, ne) * ne * n
    for q in range(HE.shape[0]): out[z] = hb * HE[q, 1] * (T / 1e4) ** HE[q, 2] * x[1 + int(HE[q, 0]) + 1] * (1. if per_atom else ab[1]); z += 1

@njit(cache=True, parallel=True)
def nebula(phi, n, tau_i, GAM, HEAT, ab, nl, per_atom=False):
    """Many cells: line powers [cell, line] (erg/cm3/s), T, ne, shares. tau_i is a fractional row of GAM and HEAT."""
    N = len(phi); L = np.zeros((N, nl)); T = np.zeros(N); E = np.zeros(N); X = np.zeros((N, NI))
    for c in prange(N):
        wrk = np.zeros((7, 160)); i = min(int(tau_i[c]), GAM.shape[0] - 2); f = tau_i[c] - i
        x = X[c]; x[0] = .01; x[1] = .99
        gam = (1 - f) * GAM[i] + f * GAM[i + 1]; heat = (1 - f) * HEAT[i] + f * HEAT[i + 1]; a = ab if ab.ndim == 1 else ab[c]
        T[c], E[c] = balance(phi[c], n[c], gam, heat, a, x, wrk); emit(T[c], E[c], n[c], x, a, wrk, L[c], per_atom)
    return L, T, E, X

def spectrum_rates(kind, value, taus):
    """Photoionisation and heating rates per ionising photon after hardening by hydrogen depth tau (at 13.6 eV) with a tenth
    of neutral helium in the way. kind 'star' (T_eff) or 'power' (index of f_nu). Also the share of photons left at each tau."""
    E = np.geomspace(5.5, 400., 1500)
    ph = E ** 2 / np.expm1(np.minimum(E * m.EV / m.K / value, 600)) if kind == "star" else E ** (value - 1)
    on = E >= 13.598; ph = ph / np.trapezoid(ph * on, E)
    sH, sHe, sHe2 = (m.cross_section(k, E) for k in (("H", 0), ("He", 0), ("He", 1)))
    S = np.array([m.cross_section(k, E) if j < len(m.IP[k[0]]) else 0 * E for k, j in zip(m.IONS, CHG.astype(int))])
    G, Q, left = [], [], []
    for t in taus:
        p = ph * np.exp(-t * (sH + .1 * sHe + .03 * sHe2) / 6.3e-18); q = np.trapezoid(p * on, E); left.append(q); p = p / q
        p = np.where(on, p, 0.) + np.where(on, 0., p) * np.minimum(q, 1)
        G.append(np.trapezoid(S * p, E)); Q.append(np.trapezoid(S * p * np.maximum(E - IPV[:, None], 0), E) * m.EV)
    return np.array(G), np.array(Q), np.array(left)

# ------------------------------------------------------------ rotors with escape probability
def _w3j0(a, b, c):
    """Square of the 3j symbol (a b c; 0 0 0)."""
    from math import factorial as F
    s = a + b + c
    if s % 2 or c < abs(a - b) or c > a + b: return 0.
    g = s // 2; return F(s - 2 * a) * F(s - 2 * b) * F(s - 2 * c) / F(s + 1) * (F(g) / (F(g - a) * F(g - b) * F(g - c))) ** 2
def rotor(name, nj=16):
    """Energies (K), frequencies (Hz), A (1/s) and a matrix of downward rates at 50 K (infinite-order-sudden rule)."""
    B, D, mu, k0 = m.ROTOR[name]; J = np.arange(nj); E = (B * 1e9 * J * (J + 1) - D * 1e6 * (J * (J + 1)) ** 2) * m.H / m.K
    nu = np.diff(E) * m.K / m.H; Ju = J[1:]; A = 64 * np.pi ** 4 * nu ** 3 * (mu * 1e-18) ** 2 / (3 * m.H * m.C ** 3) * Ju / (2 * Ju + 1)
    q = np.zeros((nj, nj))
    for u in range(nj):
        for l in range(u): q[u, l] = (2 * l + 1) * sum(_w3j0(u, l, L) * (2 * L + 1) * k0[L - 1] for L in range(1, 7))
    return E, nu, A, q

@njit(cache=True, parallel=True)
def rotor_lines(T, n, N, E, nu, A, q, Tbg=2.725):
    """Emergent erg/s per molecule in each line. n: H2 density; N: molecules per cm2 per (km/s) (large velocity gradient).
    Net of the background's own light. Returns [cell, line] and the optical depth of each line."""
    nj = len(E); out = np.zeros((len(T), nj - 1)); tau = np.zeros((len(T), nj - 1)); c3 = 2.99792458e10 ** 3
    for c in prange(len(T)):
        s = n[c] * (T[c] / 50.) ** .1; p = np.zeros(nj); M = np.zeros((nj, nj)); beta = np.ones(nj - 1)
        for J in range(nj): p[J] = (2 * J + 1) * np.exp(-E[J] / T[c])
        p /= p.sum()
        for it in range(200):
            M[:] = 0.
            for u in range(1, nj):
                for l in range(u):
                    dn = s * q[u, l]; up = dn * (2 * u + 1) / (2 * l + 1) * np.exp(-(E[u] - E[l]) / T[c])
                    if l == u - 1:
                        bg = 1 / (np.exp((E[u] - E[l]) / Tbg) - 1); dn += beta[l] * A[l] * (1 + bg); up += beta[l] * A[l] * bg * (2 * u + 1) / (2 * l + 1)
                    M[l, u] += dn; M[u, u] -= dn; M[u, l] += up; M[l, l] -= up
            M[0, :] = 1.; b = np.zeros(nj); b[0] = 1.; gauss(M, b, nj); err = 0.
            for J in range(nj): err = max(err, abs(b[J] - p[J])); p[J] = .5 * p[J] + .5 * max(b[J], 0.) if it > 3 else max(b[J], 0.)
            for l in range(nj - 1):
                g = (2 * l + 3) / (2 * l + 1); t = A[l] * c3 / (8 * np.pi * nu[l] ** 3) * N[c] / 1e5 * (p[l] * g - p[l + 1]); tau[c, l] = t
                t = max(t, -1.); beta[l] = (1 - np.exp(-t)) / t if abs(t) > 1e-4 else 1 - t / 2      # inverted lines: gain held at e
            if err < 1e-7: break
        for l in range(nj - 1):
            g = (2 * l + 3) / (2 * l + 1); bg = 1 / (np.exp((E[l + 1] - E[l]) / Tbg) - 1)
            out[c, l] = 6.62607e-27 * nu[l] * beta[l] * A[l] * (p[l + 1] * (1 + bg) - p[l] * g * bg)
    return out, tau
