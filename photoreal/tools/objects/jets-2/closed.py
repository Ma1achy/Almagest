"""Way (c): a young star's jet from closed forms only, for comparison with the solved flow. No history: any time can be asked for.
Pulses leave the star at known times and speeds; those that would have met are merged with their momentum kept (exact for free flight); each front is a
bundle of small bow shocks, r ~ s^0.45 behind its tip, with a thin hydrogen skin and a wider sulphur layer inside. The bundle and the layers are recipes."""
import numpy as np
from scenes import noise3, wander


def pulses(t, seed, v=3., amp=.19, every=2.2, n=80, slow=.12):
    """Fronts at time t: (place, speed, mass, age), after merging. Exact for lumps in free flight that stick together."""
    g = np.random.default_rng(seed); t0 = np.cumsum(every * g.uniform(.5, 1.5, n)) + 0; vv = v * (1 + amp * g.standard_normal(n)); m = g.lognormal(0, .6, n); ev = [[a, b, c, a] for a, b, c in zip(t0, vv, m) if a < t]; ev = [[(0., a), b, c, a] for a, b, c, _ in ev]; ev.sort(key=lambda e: e[3])
    lst = [dict(x0=0., t0=e[3], v=e[1], m=e[2], b=e[3]) for e in ev]
    while True:
        best = None
        for i in range(len(lst) - 1):
            a, b = lst[i], lst[i + 1]  # b left later, so it is behind
            if b['v'] > a['v']:
                tc = (a['x0'] - b['x0'] - a['v'] * a['t0'] + b['v'] * b['t0']) / (b['v'] - a['v'])
                if tc < t and tc >= max(a['t0'], b['t0']) and (best is None or tc < best[0]): best = (tc, i)
        if best is None: break
        tc, i = best; a, b = lst[i], lst[i + 1]; x = a['x0'] + a['v'] * (tc - a['t0']); M = a['m'] + b['m']; lst[i:i + 2] = [dict(x0=x, t0=tc, v=(a['m'] * a['v'] + b['m'] * b['v']) / M, m=M, b=a['b'], hit=tc)]
    return [(p['x0'] + p['v'] * (t - p['t0']), p['v'], p['m'], t - p.get('hit', p['t0'])) for p in lst]


def light(shape, dx, t, seed=1, rj=1.05, parts=7, turn=.045, **kw):
    """Three lines on a grid, from closed forms."""
    nz, ny, nx = shape; g = np.random.default_rng(seed + 9); x, y, z = [(np.arange(m) + .5 - o) * dx for m, o in ((nx, 0), (ny, ny / 2), (nz, nz / 2))]; o = np.zeros((3,) + shape, np.float32); n1 = noise3(shape, seed + 2, slope=-3., kmin=4.); N = 2048; ay, az = turn * wander(g, N, 8., .1), turn * wander(g, N, 8., .1)
    for X, v, m, age in pulses(t, seed, **kw):
        k = min(int(X / v * 10), N - 1); S = .62 * rj * (m * (1 + X / 14))**.5; pw = m * np.exp(-age / 14) / (1 + X / 90)
        for j in range(parts):
            q = g.random()**1.5; s0 = S * (.25 + .9 * (1 - q)); X0 = X - S * g.exponential(.9) * (j > 0); cy, cz = ay[k] * X + S * .55 * g.standard_normal() * (j > 0), az[k] * X + S * .55 * g.standard_normal() * (j > 0); L = 22 * s0; i0, i1 = np.clip([int((X0 - L) / dx), int((X0 + 2 * dx) / dx) + 1], 0, nx); w = 1.4 * s0 * 22**.45 + 1; b = [np.clip([int((c - w) / dx + h / 2), int((c + w) / dx + h / 2) + 1], 0, h) for c, h in ((cy, ny), (cz, nz))]
            if i1 <= i0 or b[0][1] <= b[0][0] or b[1][1] <= b[1][0]: continue
            sl = (slice(*b[1]), slice(*b[0]), slice(i0, i1)); r = np.sqrt((y[sl[1]] - cy)[None, :, None]**2 + (z[sl[0]] - cz)[:, None, None]**2); s = np.maximum(X0 - x[sl[2]], 0)[None, None, :]; R = 1.25 * s0 * (s / s0)**.45; W = .45 * dx + .05 * s0 + .06 * s; d = r - R; f = np.exp(.8 * n1[sl]) / (1 + s / s0)**2.4 * (x[sl[2]] < X0 + .5 * dx) * pw * q
            o[0][sl] += (np.exp(-(d / W)**2) * f).astype(np.float32); o[1][sl] += (.7 * np.where(d < 0, np.exp(d / (3 * W)), np.exp(-(d / W)**2)) * f * (1 - np.exp(-s / s0))).astype(np.float32); o[2][sl] += (.5 * np.exp(-(d / W)**2) * f * np.exp(-s / (.5 * s0)) * (v > 2.6)).astype(np.float32)
    return o
