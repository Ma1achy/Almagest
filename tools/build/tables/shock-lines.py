"""Optical line spectrum of a steady cooling shock, complete or cut short by its age (docs/objects/variety-2.md section 2).

    python3 tools/build/tables/shock-lines.py            # checks, table, writes src/makers/cosmos/galaxy/physics/data/gas/shock-lines.json

Two zones. Hot zone: gas behind the jump cools at even pressure from T_s = 1.38e5 K (v/100)^2 while its ions, H He C N O Ne S,
lag behind (implicit steps of collisional ionisation and recombination). Lines from PyNeb's atomic data. Tail: gas near
9000 K kept ionised by the hot zone's own ultraviolet light; its H-beta is what the total of Dopita & Sutherland (1996)
leaves after the hot zone. A young shock has not got as far as its tail: `done` is the swept column over the hot zone's.
Approximate: a fixed cooling curve, an even tail, no transfer. Meant to be right within a factor 1.5-2, as shock codes differ.
Rates: ionisation Voronov (1997), recombination Shull & van Steenberg (1982), both typed from memory [P] and checked
through the temperatures at which each ion peaks.
"""
import json, os, warnings
import numpy as np
warnings.filterwarnings('ignore')
import pyneb as pn
pn.log_.level = 0
KB, EV, MH = 1.380649e-16, 1.602e-12, 1.6726e-24
# Number per H: Asplund et al. 2009.
SOLAR = dict(He=.0851, C=2.69e-4, N=6.76e-5, O=4.90e-4, Ne=8.51e-5, S=1.32e-5)
# threshold eV, P, A cm3/s, X, K
ION = dict(
    H=[(13.6, 0, .291e-7, .232, .39)],
    He=[(24.6, 0, .175e-7, .180, .35), (54.4, 1, .205e-8, .265, .25)],
    C=[(11.3, 0, .685e-7, .193, .25), (24.4, 1, .186e-7, .286, .24), (47.9, 1, .635e-8, .427, .21), (64.5, 1, .150e-8, .416, .13)],
    N=[(14.5, 0, .482e-7, .0652, .42), (29.6, 0, .298e-7, .310, .30), (47.5, 1, .810e-8, .350, .24), (77.5, 1, .371e-8, .549, .18), (97.9, 0, .151e-8, .0167, .74)],
    O=[(13.6, 0, .359e-7, .073, .34), (35.1, 1, .139e-7, .212, .22), (54.9, 1, .931e-8, .270, .27), (77.4, 0, .102e-7, .614, .27), (113.9, 1, .219e-8, .630, .17), (138.1, 0, .195e-8, .360, .54)],
    Ne=[(21.6, 1, .150e-7, .0329, .43), (41., 0, .198e-7, .295, .20), (63.5, 1, .703e-8, .0677, .39), (97.1, 1, .424e-8, .0482, .58), (126.2, 1, .279e-8, .305, .25)],
    S=[(10.4, 1, .549e-7, .100, .25), (23.3, 1, .681e-7, .693, .21), (34.8, 1, .214e-7, .353, .24), (47.3, 1, .166e-7, 1.03, .14), (72.6, 1, .612e-8, .580, .19), (88.1, 1, .133e-8, .0688, .35)])
# radiative a, eta; dielectronic A, B, T0, T1
REC = dict(
    H=[(4.18e-13, .75, 0, 0, 1, 1)],
    He=[(4.3e-13, .672, 1.9e-3, .3, 4.7e5, 9.4e4), (2.2e-12, .72, 0, 0, 1, 1)],
    C=[(4.7e-13, .624, 2.54e-3, .0442, 1.57e5, 3.74e5), (2.3e-12, .645, 6.15e-3, .0588, 1.41e5, 1.41e5), (3.2e-12, .770, 1.62e-3, .343, 8.19e4, 1.59e5), (7.5e-12, .817, 4.78e-2, .362, 3.44e6, 5.87e5)],
    N=[(4.1e-13, .608, 2.98e-3, 0, 2.2e5, 1e5), (2.2e-12, .639, 7.41e-3, .0764, 2.01e5, 7.37e4), (5.0e-12, .676, 1.13e-2, .164, 1.72e5, 2.25e5), (6.5e-12, .743, 2.62e-3, .243, 1.02e5, 1.25e5), (1.5e-11, .850, 7.5e-2, .35, 4.75e6, 8.35e5)],
    O=[(3.1e-13, .678, 1.11e-3, .0925, 1.75e5, 1.45e5), (2.0e-12, .646, 5.07e-3, .181, 1.98e5, 3.35e5), (5.1e-12, .660, 1.48e-2, .305, 2.41e5, 2.83e5), (9.6e-12, .670, 1.84e-2, .100, 2.12e5, 2.83e5), (1.2e-11, .779, 4.13e-3, .162, 1.25e5, 2.27e5), (2.3e-11, .802, 1.06e-1, .34, 6.25e6, 1.12e6)],
    Ne=[(2.2e-13, .759, 9.77e-4, .073, 3.11e5, 2.06e5), (1.5e-12, .693, 2.65e-3, .242, 2.84e5, 3.07e5), (4.4e-12, .675, 3.69e-3, 1.01, 2.24e5, 2.94e5), (9.1e-12, .668, 1.12e-2, .391, 2.70e5, 5.50e5), (1.5e-11, .684, 2.44e-2, 2.52, 3.09e5, 9.91e5)],
    S=[(4.1e-13, .630, 1.62e-3, 0, 1.25e5, 1e5), (1.8e-12, .686, 1.09e-2, .012, 1.92e5, 1.8e5), (2.7e-12, .745, 3.35e-2, .0659, 1.89e5, 1.59e5), (5.7e-12, .755, 3.14e-2, .0689, 1.68e5, 8.04e4), (1.2e-11, .701, 1.27e-2, .187, 1.38e5, 1.71e5), (1.7e-11, .849, 1.47e-2, .129, 1.80e6, 1.75e6)])
def ionise(el, T):
    o = []
    for E, P, A, X, K in ION[el]:
        U = E * EV / (KB * T); o.append(A * (1 + P * U ** .5) * U ** K * np.exp(-U) / (X + U))
    return np.array(o)
def recombine(el, T):
    return np.array([a * (T / 1e4) ** -e + A * T ** -1.5 * np.exp(-T0 / T) * (1 + B * np.exp(-T1 / T)) for a, e, A, B, T0, T1 in REC[el]])
def balance(el, T):
    r = np.concatenate([[1], np.cumprod(ionise(el, T) / recombine(el, T))]); return r / r.sum()
def advance(x, el, T, ndt):
    """One implicit step of the ions of an element; ndt: electron density x time."""
    i, r = ionise(el, T) * ndt, recombine(el, T) * ndt; n = len(x); M = np.eye(n)
    for k in range(n - 1): M[k, k] += i[k]; M[k + 1, k] -= i[k]; M[k + 1, k + 1] += r[k]; M[k, k + 1] -= r[k]
    return np.linalg.solve(M, x)
# log10 of the cooling per n_e n_H of solar gas, from 10^4 K [P: Sutherland & Dopita 1993, not in equilibrium]
LT = [4.0, 4.1, 4.2, 4.3, 4.5, 4.7, 5.0, 5.2, 5.4, 5.6, 5.8, 6.0, 6.3, 6.6, 7.0]
LL = [-23.7, -22.9, -22.3, -22.0, -21.75, -21.4, -21.1, -21.05, -21.1, -21.4, -21.7, -21.85, -22.1, -22.4, -22.6]
cool = lambda T: 10 ** np.interp(np.log10(T), LT, LL)

ATOM = {k: pn.Atom(*k) for k in [('O', 1), ('O', 2), ('O', 3), ('N', 2), ('S', 2), ('S', 3), ('Ne', 3)]}
LINES = {'OI6300': ('O', 1, [6300, 6364]), 'OII3727': ('O', 2, [3726, 3729]), 'OIII5007': ('O', 3, [5007]), 'NII6584': ('N', 2, [6584]),
         'SII6725': ('S', 2, [6716, 6731]), 'NeIII3869': ('Ne', 3, [3869])}
HB, HE2 = pn.RecAtom('H', 1), pn.RecAtom('He', 2)
EK = {k: 1.4388e8 / v[2][0] for k, v in LINES.items()}
GRID = np.arange(3.7, 6.6, .02)
def _collision(name, ne):
    """erg cm3/s per electron and ion; past PyNeb's tables at even collision strength."""
    el, i, waves = LINES[name]; T = 10 ** GRID; t = np.minimum(T, 2.2e4)
    e = sum(ATOM[el, i].getEmissivity(t, np.full(len(t), ne), wave=w, product=False) for w in waves)
    return np.where(T <= t, e, e * (T / t) ** -.5 * np.exp(-EK[name] * (1 / T - 1 / t)))
_seen = {}
def emissivity(name, T, ne):
    """From tables at whole steps of density, a third of a decade apart."""
    k = (name, round(3 * np.log10(max(ne, 1))))
    if k not in _seen: _seen[k] = _collision(name, 10 ** (k[1] / 3))
    return np.interp(np.log10(T), GRID, _seen[k])
hbeta = lambda T: 1.235e-25 * (min(T, 3e4) / 1e4) ** -.87 * max(1, T / 3e4) ** -1.1
# Case B 4686 at 10^4 K 1.5e-24 and its fall with temperature (Storey & Hummer 1995 [P])
he4686 = lambda T: 1.52e-24 * (T / 1e4) ** -1.0

def pressed(P, T, n0, B, xe):
    """Density of gas at T under pressure P with a field frozen in: B^2 grows as density squared."""
    b = (B * 1e-6 / n0) ** 2 / (8 * np.pi); a = KB * T * (1.1 + xe)
    return (-a + np.sqrt(a * a + 4 * b * P)) / (2 * b)
TAIL_T, TAIL_X = 8500., .72       # the tail's temperature and its light-weighted ionised share, from 1 at its start to 0 [A]
def shock(v, n0=1., B=3., Z=SOLAR, done=(np.inf,), T_end=1.1e4):
    """Lines over the whole shock's H-beta, for each age; done: column swept over the hot zone's own."""
    P = 1.4 * MH * n0 * (v * 1e5) ** 2 * .93; Ts = 1.38e5 * (v / 100) ** 2
    # Ahead: lit by the shock's own light, H and He ionised above some 110 km/s.
    pre = np.clip((v - 60) / 50, .15, 1)
    x = {e: np.zeros(len(ION[e]) + 1) for e in ION}
    for e in x: x[e][1] = pre if e in ('H', 'He', 'N', 'O') else 1; x[e][0] = 1 - x[e][1]
    T, dl, keys = Ts, .01, [*LINES, 'HeII4686', 'Hb', 'HaCol']; col, sums = [0.], [np.zeros(len(keys))]; dN = n0 * v * 1e5
    while T > T_end:
        xe = x['H'][1] + SOLAR['He'] * (x['He'][1] + 2 * x['He'][2]); n = pressed(P, T, n0, B, xe); ne = n * max(xe, 1e-3)
        dt = 2.5 * (1.1 + xe) * KB * T * dl / (ne * cool(T))
        for e in x: x[e] = advance(x[e], e, T, ne * dt)
        w = ne * dt * dN                        # integral of n_e n_ion dx = flux of ions x n_e dt
        add = [w * Z[e] * x[e][i - 1] * emissivity(k, T, ne) for k, (e, i, _) in LINES.items()]
        # Neutral hydrogen lit by collisions (1-3 of Osterbrock [P])
        add += [w * Z['He'] * x['He'][2] * he4686(T), w * x['H'][1] * hbeta(T), w * x['H'][0] * 3.0e-12 * 1.1e-8 * min(1, 1.4e5 / T) ** .5 * np.exp(-1.403e5 / T)]
        col.append(col[-1] + dN * dt); sums.append(sums[-1] + np.array(add)); T *= np.exp(-dl)
    col, sums = np.array(col), np.array(sums); total = 7.44e-6 * (v / 100) ** 2.41 * n0; hot = min(sums[-1, -2], .9 * total)
    nt = pressed(P, TAIL_T, n0, B, .6); hb = hbeta(TAIL_T)
    share = {'OI6300': (1 - TAIL_X) / TAIL_X, 'OII3727': .92, 'NII6584': .95, 'SII6725': .85 / TAIL_X}; out = []
    for d in done:
        o = {k: float(np.interp(min(d, 1) * col[-1], col, sums[:, i])) for i, k in enumerate(keys)}
        # The tail fills as its gas recombines: one e-fold per n0 v / (alpha n_e) of column past the hot zone.
        tail = (total - hot) * (1 - np.exp(-max(d - 1, 0) * col[-1] * 2.9e-13 * nt * TAIL_X / dN))
        for k, y in share.items(): o[k] += tail / hb * Z[LINES[k][0]] * y * emissivity(k, TAIL_T, nt * TAIL_X)
        o['Ha'] = 2.9 * (o['Hb'] + tail) + min(o.pop('HaCol'), .5 * total); o['Hb'] += tail
        out.append({k: float(y / total) for k, y in o.items()})
    return dict(lines=out, total=total, column=float(col[-1]), hot=hot / total)

SPEEDS, DONE = [60, 70, 80, 90, 100, 120, 150, 200, 300], [.5, .7, .85, 1, 1.4, 2.2, 4, 10]
def check():
    peaks = {k: float(GRID[np.argmax([balance(k[0], 10 ** t)[k[1]] for t in GRID])]) for k in [('O', 1), ('O', 2), ('O', 3), ('N', 1), ('S', 1), ('He', 1)]}
    print('log T where each ion peaks', peaks); assert abs(peaks['O', 2] - 4.95) < .1 and abs(peaks['O', 3] - 5.22) < .1
    s = shock(110, done=[.9, 10]); r = [{k: y / o['Hb'] for k, y in o.items()} for o in s['lines']]; print(r)
    assert 25 < r[0]['OIII5007'] < 80                          # unfinished shocks: above 40, even 100 (Hester 1994, LAMOST) [S]
    assert .55 < 1.34 * r[1]['NII6584'] / r[1]['Ha'] < 1.6 and .55 < r[1]['SII6725'] / r[1]['Ha'] < 1.65    # Cygnus Loop's ranges [S]
    assert 5 < r[1]['OII3727'] < 16 and .8 < r[1]['OIII5007'] < 4  # its whole spectrum: 10.4 and 2.98 with 4959 [S]
if __name__ == '__main__':
    check(); keys = ['Ha', 'Hb', 'OIII5007', 'OII3727', 'OI6300', 'NII6584', 'SII6725', 'NeIII3869', 'HeII4686']; table = {k: [] for k in keys}; hot = []
    for v in SPEEDS:
        s = shock(v, done=DONE); hot.append(round(np.log10(s['column']), 3))
        for k in keys: table[k].append([round(o[k], 4) for o in s['lines']])
        print(v, hot[-1], [(d, *[round(o[k], 2) for k in keys]) for d, o in zip(DONE, s['lines']) if d in (.85, 1, 2.2, 10)])
    here = os.path.dirname(os.path.abspath(__file__)); f = os.path.join(here, '../../../src/makers/cosmos/galaxy/physics/data/gas/shock-lines.json')
    json.dump(dict(provenance='tools/build/tables/shock-lines.py: own model, solar abundances, n0 = 1, B = 3 uG; atomic data through PyNeb 1.1. Lines over the H-beta of the complete shock (Dopita & Sutherland 1996).',
                   speedKms=SPEEDS, done=DONE, log10HotColumn=hot, lines=table), open(f, 'w'), separators=(',', ':'))
