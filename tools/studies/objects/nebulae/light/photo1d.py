"""One direction of a nebula lit by a hot star: which ions live where, how warm, which lines shine.

Steady balance of ionisation and heat, marched outward from the star with the light dimmed on the way. H, He, C, N, O, Ne, S.
Light made by recombination to the ground is taken as used on the spot. Line strengths come from PyNeb (levels and collision
data by the authors it lists). Cross sections, recombination and charge-exchange rates are typed from memory of the standard
tables (Osterbrock & Ferland; Verner) [PRIOR]: good to some 20-40 %, so line ratios are good to a factor of about 1.5."""
import numpy as np, warnings, functools
warnings.filterwarnings('ignore')
KB, EV, LSUN, PC = 1.380649e-16, 1.602177e-12, 3.828e33, 3.0857e18
E = np.geomspace(13.6, 200, 160); dE = np.gradient(E)          # eV
def power(E0, a, b, s): x = np.maximum(E / E0, 1); return np.where(E >= E0, a * 1e-18 * (b * x ** -s + (1 - b) * x ** (-s - 1)), 0).clip(0)
def verner(E0, s0, ya, P, yw, y0, y1, thr): x = E / E0 - y0; y = np.sqrt(x * x + y1 * y1); return np.where(E >= thr, s0 * 1e-18 * ((x - 1) ** 2 + yw ** 2) * y ** (.5 * P - 5.5) * (1 + np.sqrt(y / ya)) ** -P, 0)
# element: list of (threshold eV, cross section, recombination of the next ion to this one at 1e4 K (cm3/s, radiative + dielectronic), charge exchange of the next ion with H0)
IONS = {
 'H': [(13.6, verner(.4298, 5.475e4, 32.88, 2.963, 0, 0, 0, 13.6), 2.59e-13, 0)],
 'He': [(24.6, verner(13.61, 949.2, 1.469, 3.188, 2.039, .4434, 2.136, 24.6), 2.73e-13, 0), (54.4, verner(1.720, 1.369e4, 32.88, 2.963, 0, 0, 0, 54.4), 1.55e-12, 0)],
 'C': [(24.4, power(24.4, 4.6, 1.95, 3), 8.4e-12, 1e-12), (47.9, power(47.9, 1.6, 2.6, 3), 2.0e-11, 3e-9), (64.5, power(64.5, .68, 1, 2), 1.3e-11, 2e-9)],
 'N': [(14.5, power(14.5, 11.4, 4.287, 2), 5.0e-13, 1e-12), (29.6, power(29.6, 6.65, 2.86, 3), 4.5e-12, 8e-10), (47.5, power(47.5, 2.06, 1.626, 3), 1.6e-11, 2.9e-9)],
 'O': [(13.6, power(13.6, 2.94, 2.66, 1), 3.3e-13, 1e-9), (35.1, power(35.1, 7.32, 3.837, 2.5), 3.66e-12, 8e-10), (54.9, power(54.9, 3.65, 2.014, 3), 1.55e-11, 5e-9)],
 'Ne': [(21.6, power(21.6, 5.35, 3.769, 1), 2.5e-13, 0), (41.0, power(41., 4.16, 2.717, 1.5), 1.9e-12, 1e-14), (63.5, power(63.5, 1.8, 2.148, 2), 5e-12, 3e-9)],
 'S': [(23.3, power(23.3, 8.2, 1.695, 1.5), 5e-12, 1e-14), (34.8, power(34.8, .38, 5., 2), 1.5e-11, 2.5e-9), (47.3, power(47.3, .29, 6.837, 2), 2e-11, 2e-9)]}
# The lowest stage listed for C and S is the once-ionised one: light softer than 13.6 eV has already taken the first electron.
SOLAR = dict(He=.10, C=2.7e-4, N=6.8e-5, O=4.9e-4, Ne=8.5e-5, S=1.3e-5)
ORION = dict(He=.095, C=2.5e-4, N=6.0e-5, O=4.5e-4, Ne=9e-5, S=1.4e-5)
PN = dict(He=.115, C=4.5e-4, N=1.6e-4, O=4.4e-4, Ne=1.1e-4, S=1.0e-5)            # mean of Milky Way planetary nebulae
PN_TYPE1 = dict(He=.14, C=3e-4, N=5e-4, O=4.2e-4, Ne=1.1e-4, S=1.0e-5)
LINES = {'O': (0, {1: ['6300'], 2: ['3727'], 3: ['5007', '4363', '52-88um']}), 'N': (0, {2: ['6584', '5755'], 3: ['57um']}), 'S': (1, {2: ['6716', '6731'], 3: ['9532']}), 'Ne': (0, {3: ['3869']})}
TG, NG = np.geomspace(3000, 30000, 28), np.geomspace(1, 1e6, 13)
@functools.lru_cache(None)
def pyneb(): import pyneb as pn; pn.log_.level = 0; return pn
@functools.lru_cache(None)
def table(el, st, what):
    """Emissivity per ion and electron on the (T, n) grid; what: 'cool' (every line of the model atom) or wavelengths joined by +."""
    a = pyneb().Atom(el, st); out = np.zeros((len(TG), len(NG)))
    if what == 'cool':
        for i in range(2, a.NLevels + 1):
            for j in range(1, i):
                try: v = np.nan_to_num(np.asarray(a.getEmissivity(TG, NG, lev_i=i, lev_j=j)))
                except Exception: continue
                if v.shape == out.shape: out += v
    else:
        for w in what.split('+'): out += np.asarray(a.getEmissivity(TG, NG, wave=float(w)))
    return np.log(np.maximum(out, 1e-60))
def look(tab, T, n):
    x = np.clip(np.log(T / TG[0]) / np.log(TG[1] / TG[0]), 0, len(TG) - 1.001); y = np.clip(np.log(n / NG[0]) / np.log(NG[1] / NG[0]), 0, len(NG) - 1.001); i, j = int(x), int(y); u, v = x - i, y - j
    return np.exp((1 - u) * (1 - v) * tab[i, j] + u * (1 - v) * tab[i + 1, j] + (1 - u) * v * tab[i, j + 1] + u * v * tab[i + 1, j + 1])
COOL = [('O', 1), ('O', 2), ('O', 3), ('N', 2), ('N', 3), ('S', 2), ('S', 3), ('S', 4), ('Ne', 2), ('Ne', 3), ('C', 2), ('C', 3), ('C', 4), ('O', 4), ('Ne', 4), ('N', 4)]
WANT = {'O3_5007': ('O', 3, '5007'), 'O3_4363': ('O', 3, '4363'), 'O2_3727': ('O', 2, '3726+3729'), 'O1_6300': ('O', 1, '6300'), 'N2_6584': ('N', 2, '6584'), 'S2_6716': ('S', 2, '6716'), 'S2_6731': ('S', 2, '6731'), 'S3_9532': ('S', 3, '9531'), 'Ne3_3869': ('Ne', 3, '3869')}
FIRST = {'H': 0, 'He': 0, 'C': 1, 'N': 0, 'O': 0, 'Ne': 0, 'S': 1}
def hbeta(T): return 1.24e-25 * (T / 1e4) ** -.87
def he2_4686(T): return 1.55e-24 * (T / 1e4) ** -1.05
def star(T, cutHe=1.0):
    """Photons per eV, scaled to one ionising photon a second; cutHe: what a massive star's own atmosphere lets out beyond 54.4 eV."""
    s = E ** 2 / np.expm1(np.minimum(E * EV / (KB * T), 600)) * np.where(E > 54.4, cutHe, 1); return s / (s * dE).sum()
def balance(J, n, T, ab, xe, h0, he=0.):
    """Ion shares by element for photon flux J (1/cm2/s/eV). he: ionisations of hydrogen per H atom and second by helium's recombination light."""
    X = {}
    for el, st in IONS.items():
        a = [1.]; ne = xe * n
        for (thr, sig, rec, cx) in st:
            G = (J * sig * dE).sum(); R = rec * (T / 1e4) ** -.75 * ne + cx * h0 * n
            if el == 'O' and thr < 14: G += 1e-9 * 8 / 9 * np.exp(-227 / T) * (1 - h0) * n
            if el == 'H': G += he / max(h0, 1e-6) + ne * 5.8e-9 * np.sqrt(T / 1e4) * np.exp(-157800 / T)
            a.append(a[-1] * G / max(R, 1e-60))
        a = np.array(a); X[el] = a / a.sum()
    return X
def losses(X, n, T, ab, xe):
    ne = xe * n; hp, h0 = X['H'][1], X['H'][0]
    L = 1.42e-27 * 1.3 * np.sqrt(T) * ne * n * (hp + ab['He'] * (X['He'][1] + 4 * X['He'][2])) + KB * T * .69 * ne * n * (2.59e-13 * hp + ab['He'] * (2.7e-13 * X['He'][1] + 1.55e-12 * X['He'][2])) * (T / 1e4) ** -.8
    L += 7.5e-19 * np.exp(-118348 / T) * ne * n * h0
    for el, s in COOL:
        k = s - 1 - FIRST[el]
        if 0 <= k < len(X[el]) and X[el][k] > 1e-5: L += look(table(el, s, 'cool'), T, ne) * ne * n * ab[el] * X[el][k]
    return L
def slab(logQ, Tstar, n, r0, ab=SOLAR, cutHe=1.0, dust=0., steps=400, rmax=None, density=None):
    """March from r0 (pc) through hydrogen density n (or density(r_pc)). Returns arrays per radius. dust: cross section per H at 13.6 eV, 1e-21 cm2."""
    S = star(Tstar, cutHe) * 10 ** logQ; r = r0 * PC; tau = np.zeros_like(E); rows = []; T = 1e4; X = None; Q0 = 10 ** logQ
    for it in range(4000):
        nn = density(r / PC) if density else n; J = S * np.exp(-tau) / (4 * np.pi * r * r)
        lo, hi = 3000., 30000.; xe, h0 = (1.1, 1e-3) if X is None else (xe, X['H'][0])
        for k in range(18):
            T = np.sqrt(lo * hi)
            for m in range(6):
                he = 0. if X is None else xe * nn * ab['He'] * (.96 * 2.7e-13 * X['He'][1] + 1.3 * 1.55e-12 * X['He'][2]) * (T / 1e4) ** -.75; X = balance(J, nn, T, ab, xe, h0, he); h0 = .5 * h0 + .5 * X['H'][0] if m < 5 else X['H'][0]; xe = max(1 - h0 + ab['He'] * (X['He'][1] + 2 * X['He'][2]), 3e-4)
            heat = nn * sum((ab.get(el, 1) if el != 'H' else 1) * X[el][i] * (J * sig * (E - thr) * dE).sum() * EV for el in ('H', 'He') for i, (thr, sig, _, _) in enumerate(IONS[el])) + nn * EV * xe * nn * ab['He'] * (6. * .96 * 2.7e-13 * X['He'][1] + 15 * 1.3 * 1.55e-12 * X['He'][2]) * (T / 1e4) ** -.75
            if heat > losses(X, nn, T, ab, xe): lo = T
            else: hi = T
        ne = xe * nn; em = {'Hb': hbeta(T) * ne * nn * X['H'][1], 'He2_4686': he2_4686(T) * ne * nn * ab['He'] * X['He'][2]}
        for k, (el, s, w) in WANT.items(): em[k] = look(table(el, s, w), T, ne) * ne * nn * ab[el] * X[el][s - 1 - FIRST[el]]
        kap = nn * (X['H'][0] * IONS['H'][0][1] + ab['He'] * (X['He'][0] * IONS['He'][0][1] + X['He'][1] * IONS['He'][1][1]) + dust * 1e-21 * np.ones_like(E))
        rows.append(dict(r=r / PC, T=T, ne=ne, n=nn, left=(J * dE).sum() * 4 * np.pi * r * r / Q0, xH=X['H'][1], He2=X['He'][2], He1=X['He'][1], O2=X['O'][1], O3=X['O'][2], O4=X['O'][3], N2=X['N'][1], S2=X['S'][0], U=(J * dE).sum() / (nn * 3e10), **em))
        weight = J * (E < 60); mean = (kap * weight * dE).sum() / max((weight * dE).sum(), 1e-99); dr = min(.15 / max(mean, 1e-99), .03 * r)
        if X['H'][1] < .5: dr = min(dr, .02 * r)
        rows[-1]['dr'] = dr; tau = tau + kap * dr; r += dr
        if X['H'][1] < .03 or (rmax and r / PC > rmax): break
    return {k: np.array([q[k] for q in rows]) for k in rows[0]}
def total(s, line): return (s[line] * s['r'] ** 2 * s['dr']).sum()
def ratios(s): b = total(s, 'Hb'); return {k: total(s, k) / b for k in ['He2_4686', *WANT]}
