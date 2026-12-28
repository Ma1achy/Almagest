"""Cooling gas behind a steady shock, one gram of it followed in time: ions lag behind the falling temperature.

Pressure stays even; the gas cools by the usual curve (gas.hpp); O, N and S are ionised by electron collisions (Voronov's fits)
and recombine, all typed from memory [PRIOR]. [O III] and friends come from PyNeb. H-beta is NOT computed here: it is mostly
made further back, by the shock's own ultraviolet light, so it is taken from Dopita & Sutherland 1996's fit, as remnant.ts does.
Good for: where [O III] switches on with speed, and its strength over H-beta within about a factor 1.5; how long and thick the
zone is. Not good for [S II], [N II], [O I], which need the light-heated zone."""
import numpy as np, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from photo1d import look, table
KB = 1.380649e-16
# threshold eV, P, A cm3/s, X, K
CI = {'O': [(13.6, 0, .359e-7, .073, .34), (35.1, 1, .139e-7, .212, .22), (54.9, 1, .931e-8, .270, .27), (77.4, 0, .102e-7, .614, .27), (113.9, 1, .219e-7, .630, .17), (138.1, 0, .195e-7, .360, .54)]}
REC = {'O': [3.3e-13, 2.0e-12, 5.4e-12, 9.7e-12, 1.6e-11, 2.4e-11]}     # radiative at 1e4 K, T^-0.7; high-temperature dielectronic part below
DR = {'O': [(1.1e-3, 1.7e5), (5.1e-3, 1.7e5), (1.5e-2, 2.1e5), (1.3e-2, 2.0e5), (1.1e-2, 1.4e5), (0, 1e5)]}   # A T^-1.5 exp(-T0 / T)
LT = [4.0, 4.2, 4.5, 5.0, 5.4, 5.8, 6.2, 6.6, 7.0, 7.4, 8.5]; LL = [-24.0, -22.0, -21.75, -21.15, -21.05, -21.55, -22.0, -22.25, -22.6, -22.6, -22.05]
def cooling(T): return 10 ** np.interp(np.log10(T), LT, LL)
def ion(E, P, A, X, K, T): U = E * 1.602e-12 / (KB * T); return A * (1 + P * np.sqrt(U)) / (X + U) * U ** K * np.exp(-U) if U < 200 else 0.
def hbeta_per_atom(v):       # erg per hydrogen atom entering, v km/s
    x = v / 100; return (7.44e-6 * x ** 2.41 + (9.86e-6 * x ** 2.28 if v > 150 else 0)) / (v * 1e5)
def run(v, n0=1., start=None, B=0., tmin=1.05e4, O=4.9e-4):
    """v km/s, density ahead n0, start: ion shares of oxygen ahead (default: once ionised, twice above ~120 km/s), B: field ahead in uG across the flow."""
    X = np.zeros(7); 
    if start is not None: X[:len(start)] = start
    else: f = np.clip((v - 100) / 40, 0, 1); X[1] = 1 - .8 * f; X[2] = .8 * f
    P = 1.4 * 1.673e-24 * n0 * (v * 1e5) ** 2; T = 1.38e5 * (v / 100) ** 2; t = 0; out = []; pb0 = (B * 1e-6) ** 2 / (8 * np.pi); tot = 0; cum = 0
    while T > tmin and len(out) < 200000:
        lo, hi = n0, 1e7 * n0
        for _ in range(50):
            n = np.sqrt(lo * hi); lo, hi = (n, hi) if 2.3 * n * KB * T + pb0 * (n / n0) ** 2 + 1.4 * 1.673e-24 * n0 ** 2 * (v * 1e5) ** 2 / n < P + pb0 else (lo, n)
        ne = 1.2 * n; ci = np.array([ion(*c, T) for c in CI['O']]); rr = np.array([a * (T / 1e4) ** -.7 + A * T ** -1.5 * np.exp(-T0 / T) + 0 for a, (A, T0) in zip(REC['O'], DR['O'])]); rr[1] += 1.7e-12 * (T / 1e4) ** -1 * np.exp(-3e3 / T) * (T < 6e4); rr[2] += 1.0e-11 * (T / 1e4) ** -1 * np.exp(-3e3 / T) * (T < 6e4)
        cool = ne * n * cooling(T); u = 2.5 * 2.3 * n * KB * T; dt = min(.01 * u / cool, .1 / max((ne * (ci + rr)).max(), 1e-99) * 5)
        # implicit step of the chain
        M = np.zeros((7, 7)); 
        for i in range(6): M[i, i] -= ne * ci[i]; M[i + 1, i] += ne * ci[i]; M[i + 1, i + 1] -= ne * rr[i]; M[i, i + 1] += ne * rr[i]
        X = np.linalg.solve(np.eye(7) - dt * M, X); X = np.maximum(X, 0); X /= X.sum(); e = look(table('O', 3, '5007'), min(T, 29900), ne) * (np.sqrt(29900 / T) * np.exp(-28840 / T + 28840 / 29900) if T > 29900 else 1)
        cum += e * ne * O * X[2] * dt; x = v * 1e5 * n0 / n * dt; tot += x; out.append((t, T, n, X[2], cum, tot)); T *= np.exp(-cool * dt / u); t += dt
    a = np.array(out); return dict(o3=cum / hbeta_per_atom(v), column=n0 * v * 1e5 * a[-1, 0], time=a[-1, 0] / 3.156e10, thick=a[-1, 5] / 3.0857e18, track=a)
def ts(v): x = np.clip((v - 80) / 40, 0, 1); return 5 * x * x * (3 - 2 * x)
if __name__ == '__main__':
    print('speed | [O III]5007/Hb here, gas ahead O+ | O++ | default | remnant.ts shockO3 | cooling column 1e17, n0 t kyr, n0 thick pc')
    for v in (60, 70, 80, 90, 100, 110, 120, 140, 160, 200, 250): r = run(v); print(v, '%.2f %.2f %.2f | %.2f | %.2f %.2f %.4f' % (run(v, start=[0, 1])['o3'], run(v, start=[0, 0, 1])['o3'], r['o3'], ts(v), r['column'] / 1e17, r['time'], r['thick']), flush=True)
