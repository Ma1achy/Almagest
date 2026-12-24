"""Turbulence carried by an orbiting, shearing disc, at any time t, with no history.

Why it neither winds up nor pulses: gas is described by patches with a finite life. A patch is born as
isotropic noise in (ln r, azimuth, height), is then carried by the real orbital rate Omega(r), so it
shears into a trailing spiral, and is replaced by the next. Two generations overlap with weights
sin(pi x), cos(pi x): squares add to one, so the mean and the variance of the (independent) sum never
change. Life is a fixed number of LOCAL orbits: ln r is cut into overlapping bands, again joined by
weights whose squares add to one, each with its own clock offset. The pitch angle is a result:
    tan(pitch) = 1/(q * 2 pi * age in orbits),   q = -dlnOmega/dlnr = 1.5 (Kepler).
"""
import math
import numpy as np
from numba import njit

FM = dict(cache=True, fastmath={'contract', 'arcp', 'nsz', 'reassoc'})
BAND = 0.75                                   # width of one band in ln r


@njit(**FM)
def _hash(i, j, k, s):
    h = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 15)) * 2246822519) & 0xffffffff
    h = ((h ^ (h >> 13)) * 3266489917) & 0xffffffff
    return h ^ (h >> 16)


SCALE = 3.72


@njit(**FM)
def _corner(h, x, y, z):
    """Hash of one cell corner (the end of _hash), then its gradient, towards one of 12 cube edges (Perlin 2002 choice), times the offset."""
    h = np.uint32(h); h = np.uint32((h ^ (h >> np.uint32(15))) * np.uint32(2246822519)); h = np.uint32((h ^ (h >> np.uint32(13))) * np.uint32(3266489917)); h = np.uint32(h ^ (h >> np.uint32(16)))
    q = h & np.uint32(15); u = x if q < 8 else y; v = y if q < 4 else (x if q == 12 or q == 14 else z)
    return (-u if q & np.uint32(1) else u) + (-v if q & np.uint32(2) else v)


@njit(**FM)
def noise(x, y, z, ny, s):
    """Gradient noise with period ny (whole cells) in y, scaled to variance 1. Mean 0. 32-bit whole numbers only, as WGSL has."""
    fx, fy, fz = math.floor(x), math.floor(y), math.floor(z)
    i, j, k = int(fx), int(fy), int(fz); x -= fx; y -= fy; z -= fz
    a = x * x * x * (x * (x * 6 - 15) + 10); b = y * y * y * (y * (y * 6 - 15) + 10); c = z * z * z * (z * (z * 6 - 15) + 10)
    if j < 0 or j >= ny: j = j % ny
    J = 0 if j + 1 == ny else j + 1; m = 0xffffffff
    i0 = (i * 374761393 + s * 1274126177) & m; i1 = (i0 + 374761393) & m; j0 = (j * 668265263) & m; j1 = (J * 668265263) & m; k0 = (k * 1440662683) & m; k1 = (k0 + 1440662683) & m; X = x - 1; Y = y - 1; Z = z - 1
    p = _corner(i0 + j0 + k0, x, y, z) * (1 - b) + _corner(i0 + j1 + k0, x, Y, z) * b; q = _corner(i0 + j0 + k1, x, y, Z) * (1 - b) + _corner(i0 + j1 + k1, x, Y, Z) * b
    r = _corner(i1 + j0 + k0, X, y, z) * (1 - b) + _corner(i1 + j1 + k0, X, Y, z) * b; t = _corner(i1 + j0 + k1, X, y, Z) * (1 - b) + _corner(i1 + j1 + k1, X, Y, Z) * b
    return ((p * (1 - c) + q * c) * (1 - a) + (r * (1 - c) + t * c) * a) * SCALE


@njit(**FM)
def patches(lr, a, t, life, W, seed=0):
    """The up to four (band, generation) patches at ln r. W rows: weight, time since birth, seed, age in local orbits."""
    b = lr / BAND; j = math.floor(b); f = b - j; f = f * f * (3 - 2 * f); n = 0
    Om = 1 / (math.exp(1.5 * lr) + a)
    for q in range(2):
        jj = int(j) + q; wb = math.sin(0.5 * math.pi * f) if q else math.cos(0.5 * math.pi * f)
        if wb < 1e-3: continue
        P = life * 2 * math.pi * (math.exp(1.5 * jj * BAND) + a)
        ph = t / P + (_hash(jj, 7, 3, 11) & 0xffff) / 65536.0
        for l in range(2):
            p = ph + 0.5 * l; k = math.floor(p); x = p - k; w = wb * math.sin(math.pi * x)
            if w < 1e-3: continue
            W[n, 0] = w; W[n, 1] = x * P; W[n, 2] = _hash(jj, int(k), l, 5 + seed) & 0xfffff; W[n, 3] = x * P * Om / (2 * math.pi); n += 1
    return n


@njit(**FM)
def tame(v):
    """Leaves ordinary values alone and holds the rare 5 and 6 sigma ones near 3: through the exponential they made lone slabs high above the disc."""
    x = v / 3.2; x *= x; return v / (1 + x * x * x)**(1 / 6)


@njit(**FM)
def heat(o):
    """Heat is let go in thin current sheets, and light leaks out where the column is thin."""
    return .55 * o[2] - .45 * o[0] + .70 * o[1]


# f row: 0 spin, 1 life (orbits), 2 cells round the disc in the first octave, 3 octaves, 4 amplitude ~ 2^(-slope*octave),
#        5 warp, 6 rise (height/r per orbit), 7 height of a strand over its width across the orbit (measured: 0.5 to 2.6, Beckwith et al. 2011), 14 mean shear a patch is born with (an eddy is never seen round); it differs from patch to patch by 30%. 3 with a life of 0.35 orbit keeps 95% of the pattern 9 to 17 degrees off the orbit, as simulations have it,
#        22, 23 first octave and the one after the last (to store the coarse ones and add the fine ones later),
#        29 lean of the sheets: shift in radius over height, 30 how much shorter in radius than round the disc a cell is before shearing (fewer cells and more of this: wider strands of the same length).
#        31 smallest size of a cell that lasts, over r (model.py `ease`): narrower ones fade out, and are not counted as detail too small to see.
#        Each patch has its own cell count, 0.8 to 1.6 of F[2] (fewer and the few large lumps make the whole disc flicker by 9% instead of 5%), so that strands differ in width and spacing
#        32 strength of the first octave against the slope's law: under 1, a few lumps of twice the main size among the rest (model.py `large`)
#        21 slope of the ridge field, 15 how much calm and torn lanes differ
@njit(**FM)
def fields(lr, phi, zr, t, F, foot, W, o):
    """o[0] rounded field, o[1] filament (ridge) field, o[2] largest two octaves of o[0]; each mean 0, variance 1.
    foot = pixel size / r: cells too small to see fade; o[3] = share of the variance of o[0] lost that way, not what F[31] takes away."""
    a = F[0]; m = patches(lr, a, t, F[1], W, int(F[9])); Om = 1 / (math.exp(1.5 * lr) + a); n0 = int(F[2]); noct = int(F[3]); slope = F[4]; TP = 2 * math.pi
    e0, e1 = int(F[22]), min(int(F[23]), noct); s0 = s1 = s2 = 0.0; tot = 0.0; kept = 0.0; tof = 0.0; full = 0.0; ft = math.sqrt(foot * foot + F[31] * F[31])
    b0 = F[32]; both = b0 * b0 + 2.0 ** (-2 * slope)
    for e in range(noct): am = b0 if e == 0 else 1.0; tot += am * am * 2.0 ** (-2 * slope * e); tof += am * am * 2.0 ** (-2 * F[21] * e)
    for p in range(m):
        w, age, sd = W[p, 0], W[p, 1], int(W[p, 2]); born = F[14] * (0.7 + 0.6 * ((sd * 7919 & 1023) / 1023.0)); y0 = (phi - Om * age + born * lr) / TP; y0 -= math.floor(y0)
        sh = born + TP * 1.5 * W[p, 3]; st = math.sqrt(F[30] * F[30] + sh * sh); x0 = lr / TP * F[30]; ny = max(int(n0 * (.8 + .8 * ((sd * 6271 & 1023) / 1023.0)) + .5), 3); z0 = (zr - F[6] * W[p, 3]) * st / (TP * F[7])      # height follows the width left after shearing: with full height, fine strands were curtains 20 times taller than wide, and stood as rungs when seen end on
        if F[29] > 0: x0 += F[29] * zr / TP * F[30] * (.6 + .5 * noise(x0 * ny * 1.7 + 41.3, y0 * ny, 7.7, ny, sd + 55)) * (1.0 if sd & 1 else -1.0)     # sheets lean, some in, some out: upright ones show as teeth from the side
        dx = dy = 0.0; c = f = big = 0.0; rough = 1.0
        for e in range(noct): fd = min(max(1.5 - 2.2 * F[31] * (ny << e) * st / TP, 0.0), 1.0); full += (w * fd * (b0 if e == 0 else 1.0))**2 * 2.0 ** (-2 * slope * e)
        for e in range(e0, e1):
            N = ny << e; am = 2.0 ** (-slope * e) * (b0 if e == 0 else 1.0); fd = 1.0
            if ft > 0:
                fd = 1.5 - 2.2 * ft * N * st / TP; fd = 0.0 if fd < 0 else (1.0 if fd > 1 else fd)
                if fd <= 0: break
            v = noise(x0 * N + dx * N + 17.3 * e, y0 * N + dy * N, z0 * N + 5.1 * e, N, sd + 131 * e)
            if e == 2: rough = math.exp(F[15] * big / math.sqrt(both) - F[15] * F[15])   # calm lanes beside torn ones; mean square 1
            g = rough * (0.815 - abs(v)) * 1.725
            if e >= 2: v *= rough
            c += am * v * fd; f += 2.0 ** (-F[21] * e) * fd * g * (b0 if e == 0 else 1.0); kept += w * w * am * am * fd * fd
            if e < 2: big += am * v * fd
            if e < 3:                              # the coarser flow bends the finer cells
                dx += F[5] * v / N / st; dy += F[5] * noise(x0 * N + 91.7, y0 * N, z0 * N + 3.3, N, sd + 977 + e) / N
        s0 += w * c; s1 += w * f; s2 += w * big
    k = 1 / math.sqrt(tot); full = max(full, 1e-12)
    if e0 > 2: o[0] = s0 * k; o[1] = s1 / math.sqrt(tof); o[2] = 0.0; o[3] = kept / full; return
    o[0] = tame(s0 * k); o[1] = tame(s1 / math.sqrt(tof)); o[2] = tame(s2 / math.sqrt(both)); o[3] = max(1 - kept / full, 0.0)


@njit(cache=True)
def _heats(F, a, n, what=0):
    """The heat pattern (what = 1: the density pattern) at n places and moments spread over the disc."""
    v = np.empty(n); W = np.empty((4, 4)); o = np.empty(10); np.random.seed(5)
    for i in range(n): fields(1.1 + 3 * np.random.random(), 6.283185 * np.random.random(), .3 * np.random.random() - .15, 1e6 * np.random.random(), F, 0., W, o); v[i] = heat(o) if what == 0 else o[0] * math.sqrt(1 - F[8]) - o[1] * math.sqrt(F[8])
    return v


def heat_norm(F, s, n=150000, _kept={}):
    """ln(mean of exp(4 s n))/4 for each spread s of ln T: what to take off so that the pattern moves heat about and makes none. Measured, because the
    fields that n is made of are alike: its variance is about 0.4 to 0.5, not 1, and taking 2 s^2 off left only a fifth of the light at s = 0.62."""
    k = F.tobytes()
    if k not in _kept: _kept[k] = _heats(F, F[0], n)
    v = _kept[k]; g = np.linspace(0, max(np.max(s), 1e-3), 24); return np.interp(s, g, [math.log(np.mean(np.exp(4 * x * v))) / 4 for x in g])


def mass_norm(F, n=150000, _kept={}):
    """b, c in ln(mean of exp(s v)) = b s^2 + c s^3 for the density pattern v and s up to 2: what to take off so that lumps move gas about and make none.
    The two fields in v are not independent, so b is not 1/2: taking s^2/2 off lost half the gas."""
    k = F.tobytes()
    if k not in _kept: v = _heats(F, F[0], n, 1); s = np.linspace(.1, 2, 20); y = [math.log(np.mean(np.exp(x * v))) for x in s]; _kept[k] = np.linalg.lstsq(np.stack([s**2, s**3], 1), y, rcond=None)[0]
    return _kept[k]
