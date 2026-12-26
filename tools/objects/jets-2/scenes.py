"""Set-ups for the flow solver: what goes in, what it runs into. Each scene is built from a seed alone."""
import numpy as np
from flow import *


def noise3(shape, seed, slope=-11 / 3, kmin=1.5, box=None):
    """Gaussian field, unit variance, power law spectrum; kmin in waves across the shortest side."""
    g = np.random.default_rng(seed); s = np.array(shape); m = s.min(); k = [np.fft.fftfreq(n) * m for n in s[:2]] + [np.fft.rfftfreq(s[2]) * m]; r = np.sqrt(k[0][:, None, None]**2 + k[1][None, :, None]**2 + k[2][None, None, :]**2).astype(np.float32)
    f = np.fft.rfftn(g.standard_normal(shape, dtype=np.float32)); f *= np.where(r >= kmin, np.maximum(r, kmin)**(slope / 2), 0); a = np.fft.irfftn(f, shape).astype(np.float32); return a / a.std()


def wander(g, n, tau, dt):
    """Smooth random walk that forgets over tau: unit variance, sampled every dt."""
    k = np.fft.rfftfreq(n, dt); f = np.fft.rfft(g.standard_normal(n)) / (1 + (k * tau * 2 * np.pi)**2); a = np.fft.irfft(f, n); return a / a.std()


def envelope(shape, dx, seed, amb, clump, cav, pad=0):
    """Gas round a young star: thins outward, uneven, with a bowl cleared by an older, slower wind. pad: extra cells at the four sides (the unevenness repeats there)."""
    nz, ny, nx = shape; W3 = ((pad, pad), (pad, pad), (0, 0)); N = lambda *a, **k: np.pad(noise3(shape, *a, **k), W3, 'wrap') if pad else noise3(shape, *a, **k); ny, nz = ny + 2 * pad, nz + 2 * pad
    z, y, x = np.meshgrid(*[((np.arange(m) + .5 - o) * dx).astype(np.float32) for m, o in ((nz, nz / 2), (ny, ny / 2), (nx, 0))], indexing='ij', sparse=True); r = np.sqrt(y * y + z * z); R = np.sqrt(r * r + x * x) + 1.
    env = (R / 20)**-1.5 + .35; bowl = r - cav * (2.2 * np.sqrt(x + 1.5)); wall = 1 / (1 + np.exp(-(bowl + .7 * N(seed + 11, kmin=2.5)) / .8)); fade = 1 / (1 + (R / 75)**4); wall = 1 - (1 - wall) * fade
    return np.minimum(amb * env * np.exp(clump * N(seed + 5, slope=-3.2, kmin=2.) - clump**2 / 2) * (.12 + .88 * wall), 6.).astype(np.float32)


class YoungStar:
    """Jet of a young star into its envelope. Units: 100 au, 100 km/s (time 4.74 yr), density 1 = n0 H per cm3."""
    Tu = 7.9e5
    def __init__(s, n=320, seed=1, length=192., n0=1000., v=3., amp=.19, period=9., fast=2.2, turn=.045, wide=.3, rj=1.05, amb=.06, clump=.75, contrast=1.5, bj=0., cav=1., side=0, tmax=0., labels=0, knots=.9, loose=0.):
        g = np.random.default_rng(seed); s.g = g; seed0, seed = seed, seed + 1000 * side; s.tmax = tmax; nx = n;  # both sides share the launch history, not the gas they meet
        ny = nz = int(round(n * wide / 16)) * 16; dx = length / nx; s.v, s.amp, s.turn, s.seed, s.rj = v, amp, turn, seed, max(rj, 1.9 * dx); s.labels = labels; s.knots = knots; s.env = dict(seed=seed, amb=amb, clump=clump, cav=cav); f = s.f = Flow((nz, ny, nx), ns=5 if labels else 2, dx=dx, bc=(1, 0, 0, 0, 0, 0), vmax=2.2 * v, rhomin=1e-4, pmin=2 / s.Tu); q = f.q
        z, y, x = np.meshgrid(*[(np.arange(m) + .5 - o) * dx for m, o in ((nz, nz / 2), (ny, ny / 2), (nx, 0))], indexing='ij', sparse=True); r = np.sqrt(y * y + z * z)
        if labels: q[L0], q[L1], q[L2] = x, y, z  # each bit of gas remembers where it began, so that fine detail can be hung on it later
        q[RHO] = envelope((nz, ny, nx), dx, seed, amb, clump, cav); p0 = amb * 1500 / s.Tu; q[P] = p0; f.quiet = p0; f.eps = 3e-2
        s.bj = bj  # no field here: the look of these flows comes from cooling, and a weak field in cold gas costs accuracy (see the document)
        f.src = Src(Tu=s.Tu, kc=n0 * 6.4e-5, Tfl=7000., tmin=.6 * dx / .15, loss0=0, reacc=0); f.local = True; f.light = np.zeros((3, nz, ny, nx), np.float32)
        # history of the source: a slow beat, a quick one and a random part, for speed; the axis wanders
        s.dt = .1; N = 4096; t = np.arange(N) * s.dt; a = wander(g, N, period * .35, s.dt) * .8; saw = lambda P, ph: 1 - 2 * ((t / P + ph + .22 * np.sin(2 * np.pi * t / P / 3.7 + ph * 9)) % 1)
        h = np.random.default_rng(seed + 77); phase, beat = t / fast, 1.  # loose > 0: the time between outbursts and their strength vary, so knots are not evenly spaced
        if loose: phase = np.cumsum(np.exp(loose * wander(h, N, fast * 1.5, s.dt))) * s.dt / fast; beat = np.exp(loose * wander(h, N, fast * 2., s.dt) - loose**2 / 2)
        s.vt = v * np.clip(1 + amp * (.55 * saw(period * g.uniform(.8, 1.25), g.random()) + .5 * a + contrast * .32 * beat * np.sin(2 * np.pi * phase + 3 * wander(g, N, fast, s.dt))), .45, 1.6); s.rt = np.exp(.45 * wander(g, N, fast * .5, s.dt)); s.ay = turn * wander(g, N, period * 1.6, s.dt); s.az = turn * wander(g, N, period * 1.6, s.dt); s.ay, s.az = [a * (-1 if side else 1) for a in (s.ay, s.az)]
        if side: h = np.random.default_rng(seed); s.vt *= 1 + .03 * wander(h, N, fast, s.dt); s.rt *= np.exp(.3 * wander(h, N, fast * .5, s.dt))
        k = 64; s.nz = noise3((k * 4, k, k), seed + 3, slope=-3., kmin=2.); s.y, s.z = [np.broadcast_to(a, (nz, ny)) for a in (y[0, :, 0][None, :], z[:, 0, 0][:, None])]; s.tile = k
        f.plane[0] = np.ascontiguousarray(q[:, :, :, 0].copy()); s.amb = f.plane[0].copy(); f.keep = np.zeros_like(f.act); f.keep[(np.sqrt(z * z + y * y)[::16, ::16, 0] < s.rj * 4 + 16 * dx), 0] = 1; s.inlet()

    def inlet(s):
        f = s.f; i = min(int(f.t / s.dt), len(s.vt) - 1); v, d, ay, az = s.vt[i], s.rt[i], s.ay[i], s.az[i]; pl = f.plane[0]; pl[:] = s.amb; Y, Z = s.y, s.z; r = np.sqrt(Y * Y + Z * Z) / s.rj; w = 1 / (1 + np.exp((r - 1) * 5 * max(1, s.rj / f.dx / 3))); k = s.tile
        sl = s.nz[int(f.t * s.v / s.rj * 10) % (4 * k)]; n = sl[((Z / s.rj * 14).astype(int)) % k, ((Y / s.rj * 14).astype(int)) % k]  # uneven across its width: clumps smaller than the jet
        pl[RHO] = pl[RHO] * (1 - w) + w * d * np.exp(s.knots * n - s.knots**2 / 2); pl[U] = v * w * (1 + .09 * s.knots * n); pl[V] = v * (ay + .02 * Y / s.rj) * w; pl[W] = v * (az + .02 * Z / s.rj) * w; pl[P] = np.maximum(pl[P], d * 8000 / s.Tu * w); b = s.bj * v * w * np.minimum(r, 1) * np.exp(-np.maximum(r - .6, 0)**2 * 6); R = np.maximum(r, 1e-3) * s.rj; pl[BY] = pl[BY] * (1 - w) - b * Z / R; pl[BZ] = b * Y / R; pl[TR] = w
        if s.labels: pl[L0] = -s.v * f.t

    def step(s): s.inlet(); return s.f.step()

    def done(s, stop=None): return s.f.t > s.tmax if s.tmax else s.f.n % 20 == 0 and s.head() > (stop or .93)
    def refine(s):
        f = s.f; f.refine(); up = lambda a: np.repeat(np.repeat(a, 2, -2), 2, -1); s.amb = up(s.amb); f.plane[0] = s.amb.copy(); y, z = [(np.arange(m) + .5 - m / 2) * f.dx for m in (f.ny, f.nz)]; s.y, s.z = [np.broadcast_to(a, (f.nz, f.ny)) for a in (y[None, :], z[:, None])]; f.keep = np.zeros_like(f.act); f.keep[((s.y**2 + s.z**2)[::16, ::16] < (4 * s.rj + 16 * f.dx)**2), 0] = 1; f.src.tmin /= 2
    def keep(s): f = s.f; m = f.light.max(); return dict(light=(f.light / m * 3e4).astype(np.float32), scale=m / 3e4, rho=f.q[RHO], tr=f.q[TR], u=f.q[U], T4=f.q[P] / f.q[RHO] * s.Tu / 1e4, **{'env_' + k: v for k, v in s.env.items()}, **({k: f.q[v] for k, v in (('l0', L0), ('l1', L1), ('l2', L2))} if getattr(s, 'labels', 0) else {}))

    def head(s): m = np.nonzero(np.abs(s.f.q[U]).max((0, 1)) > .1)[0]; return m.max() / s.f.nx if len(m) else 0.


def lines(light, rho=None):
    """Energy radiated in three temperature bands -> strengths of H-alpha, [S II] with [O I], [O III]. Shares are rounded from planar shock models (PRIOR, +-50%)."""
    a, b, c = light; return np.stack([.05 * a + .22 * b + .10 * c, .01 * a + .06 * b + .30 * c, .09 * a + .01 * b])


class RadioJets:
    """Light jets into hot gas. Units: jet radius-like length 1 = `kpc` kpc, density 1 = gas at the galaxy's core, sound speed of that gas = 1.
    kind 'double': fast, light, straight; 'plume': slow, wide shear layer, growing bends; 'tail': two jets bent by a wind; 'kpc': a jet inside its galaxy.
    Newtonian flow; the beam's speed stands for its momentum, and beaming is applied afterwards."""
    tmax = 0.; dim = .06  # electrons shining in a beam no shock has touched (PRIOR)
    PRE = dict(double=dict(shape=(.5, .5), length=36., v=24., rho=.009, rj=.75, core=14., beta=.5, wob=.13, bj=.3),
               plume=dict(shape=(.5, .5), length=60., v=5.5, rho=.055, rj=1.1, core=6., beta=.5, wob=.12, bj=.3, uneven=.18, dim=.5),
               kpc=dict(shape=(.16, .16), length=80., v=20., rho=.12, rj=.95, core=24., beta=.4, wob=.022, bj=.6, thin=.15, uneven=.16, dim=.2, tmax=9.))  # runs inside the hot hollow its own lobes left
    def __init__(s, n=256, seed=1, kind='double', loss0=.0014, over=1.4, **kw):
        p = dict(s.PRE[kind]); p.update(kw); g = s.g = np.random.default_rng(seed + 100); s.p, s.kind = p, kind; nx = n; ny, nz = [int(round(n * a / 16)) * 16 for a in p['shape']]; dx = p['length'] / nx
        f = s.f = Flow((nz, ny, nx), ns=3, dx=dx, bc=(1, 0, 0, 0, 0, 0), vmax=3. * p['v'], rhomin=1e-5, pmin=1e-4, cfl=.36); q = f.q; s.rj = max(p['rj'], 2.4 * dx); s.v = p['v']
        z, y, x = np.meshgrid(*[(np.arange(m) + .5 - o) * dx for m, o in ((nz, nz / 2), (ny, ny / 2), (nx, 0))], indexing='ij', sparse=True); R2 = x * x + y * y + z * z; c = p['core']; b = p['beta']; rho = (1 + R2 / c**2)**(-1.5 * b); th = p.get('thin', 1.); s.dim = p.get('dim', s.dim); s.tmax = p.get('tmax', 0.)
        q[P] = .6 * rho; q[RHO] = th * rho * np.exp(.12 * noise3((nz, ny, nx), seed + 9, kmin=2.)); f.src = Src(Tu=1, Tfl=1, kc=0, gc=.6 * 3 * b / th, grc=c, cx=0, cy=ny * dx / 2, cz=nz * dx / 2, loss0=loss0, reacc=.35); f.local = True
        A = [noise3((nz, ny, nx), seed + 20 + i, kmin=3.) for i in range(3)]; d = lambda a, ax: np.gradient(a, dx, axis=ax); B = [d(A[2], 1) - d(A[1], 0), d(A[0], 0) - d(A[2], 2), d(A[1], 2) - d(A[0], 1)]; rm = np.sqrt(sum((a * a).mean() for a in B)); 
        for i in range(3): q[BX + i] = B[i] / rm * np.sqrt(2 * .02 * .6) * np.sqrt(rho)
        f.quiet = 0.; f.eps = .04; s.dt = .02; N = 1 << 15; tc = s.rj * 2; s.ay, s.az = [p['wob'] * (.7 * wander(g, N, tc * 2., s.dt) + .5 * wander(g, N, tc * .5, s.dt)) for _ in (0, 1)]; s.vt = np.exp(p.get('uneven', .10) * wander(g, N, tc * .35, s.dt)); s.over = over; s.n3 = noise3((256, 64, 64), seed + 3, slope=-3., kmin=2.); s.face(); s.inlet()

    def face(s):
        f = s.f; s.amb = np.ascontiguousarray(f.q[..., 0].copy()) if f.n == 0 else np.repeat(np.repeat(s.amb, 2, 1), 2, 2); f.plane[0] = s.amb.copy(); y, z = [(np.arange(m) + .5 - m / 2) * f.dx for m in (f.ny, f.nz)]; s.y, s.z = [np.broadcast_to(a, (f.nz, f.ny)) for a in (y[None, :], z[:, None])]
        f.keep = np.zeros_like(f.act); f.keep[((s.y**2 + s.z**2)[::16, ::16] < (3 * s.rj + 16 * f.dx)**2), 0] = 1

    def refine(s): s.f.refine(); s.face()

    def inlet(s):
        f = s.f; i = min(int(f.t / s.dt), len(s.ay) - 1); pl = f.plane[0]; pl[:] = f.q[..., 0]; pl[U] *= -1; pl[BX] *= -1; r = np.sqrt(s.y**2 + s.z**2); u = r / s.rj;  # behind the inlet lies the other lobe, so the plane is a mirror
        w = 1 / (1 + np.exp(np.clip((u - 1) * 2.5 * s.rj / f.dx, -50, 50))); v = s.v * s.vt[i]; p = s.p
        n = s.n3[int(f.t * s.v / s.rj * 6) % 256][(s.z / s.rj * 10).astype(int) % 64, (s.y / s.rj * 10).astype(int) % 64]
        pl[RHO] = pl[RHO] * (1 - w) + w * p['rho']; sh = 1 - .35 * np.minimum(u, 1)**2; pl[U] = pl[U] * (1 - w) + v * w * sh; pl[V] = v * w * (s.ay[i] + .03 * n + .05 * s.y / s.rj); pl[W] = v * w * (s.az[i] + .05 * s.z / s.rj); pj = s.over * s.amb[P]; pl[P] = pl[P] * (1 - w) + w * pj; b = p['bj'] * np.sqrt(2 * .6 * s.over) * w; k = np.minimum(u, 1) / np.maximum(r, 1e-6); pl[BY] = -b * s.z * k; pl[BZ] = b * s.y * k; pl[BX] = .7 * b; pl[TR] = w; pl[LOSS] = 0; pl[YLD] = s.dim * w

    def step(s): s.inlet(); return s.f.step()
    def head(s): m = np.nonzero((s.f.q[TR] > .02).any((0, 1)))[0]; return m.max() / s.f.nx if len(m) else 0.
    def done(s, stop=None): return s.f.t > s.tmax if s.tmax else s.f.n % 20 == 0 and s.head() > (stop or .92)
    def keep(s): q = s.f.q; return dict(rho=q[RHO], p=q[P], tr=q[TR], loss=q[LOSS], bx=q[BX], by=q[BY], bz=q[BZ], u=q[U], v=q[V], w=q[W], yld=q[YLD], vref=s.v)


class BentTail(RadioJets):
    """Two opposite jets from a galaxy that moves through hot gas: in its own frame a wind blows along +x. Source at (cx, middle)."""
    def __init__(s, n=256, seed=1, wind=1.4, v=22., rho=.04, rj=.55, length=60., wide=(.5, .5), cx=5., loss0=.0014, over=1.3, wob=.12, bj=.35, tilt=.25, gust=.45):
        g = s.g = np.random.default_rng(seed + 100); nx = n; ny, nz = [int(round(n * a / 16)) * 16 for a in wide]; dx = length / nx; f = s.f = Flow((nz, ny, nx), ns=3, dx=dx, bc=(1, 0, 0, 0, 0, 0), vmax=3 * v, rhomin=1e-5, pmin=1e-4, cfl=.36); q = f.q; s.p = dict(rho=rho, bj=bj); s.v, s.rj, s.over, s.wind, s.cx, s.tilt = v, rj, over, wind, cx, tilt
        a = [noise3((nz, ny, nx), seed + 30 + i, kmin=1.6, slope=-4.2) for i in range(3)]; q[RHO] = np.exp(.15 * noise3((nz, ny, nx), seed + 9, kmin=2.)); q[P] = .6; q[U] = wind + .5 * gust * a[0]; q[V] = gust * a[1]; q[W] = gust * a[2]; B = [np.gradient(a[2], axis=1) - np.gradient(a[1], axis=0), np.gradient(a[0], axis=0) - np.gradient(a[2], axis=2), np.gradient(a[1], axis=2) - np.gradient(a[0], axis=1)]; rm = np.sqrt(sum((b * b).mean() for b in B))
        for i in range(3): q[BX + i] = B[i] / rm * np.sqrt(2 * .02 * .6)
        f.src = Src(Tu=1, Tfl=1, kc=0, gc=0, grc=1, loss0=loss0, reacc=.35); f.local = True; s.dt = .02; N = 1 << 15; s.ay, s.az = [wob * wander(g, N, 1.5, s.dt) for _ in (0, 1)]; s.vt = np.exp(.10 * wander(g, N, .4, s.dt)); s.far = q[:, :, :, :64 if n >= 64 else n].copy(); s.turb = q[:, :, :, ::1].mean(-1); s.face()

    def face(s):
        f = s.f; f.plane[0] = np.ascontiguousarray(f.q[..., 0].copy()) if f.n == 0 else np.repeat(np.repeat(s.pl0, 2, 1), 2, 2); s.pl0 = f.plane[0].copy(); m = max(3., s.rj / f.dx * 1.6); lx = int(np.ceil(m)) + 2; ix, iy, iz = int(s.cx / f.dx), f.ny // 2, f.nz // 2; s.win = (slice(iz - lx, iz + lx), slice(iy - lx, iy + lx), slice(ix - lx, ix + lx)); z, y, x = np.meshgrid(*[(np.arange(-lx, lx) + .5) * f.dx for _ in range(3)], indexing='ij'); d = np.array([np.sin(s.tilt) * .6, np.cos(s.tilt), np.sin(s.tilt)]); d /= np.linalg.norm(d); h = x * d[0] + y * d[1] + z * d[2]; px, py, pz = x - h * d[0], y - h * d[1], z - h * d[2]; r = np.sqrt(px**2 + py**2 + pz**2); rj = max(s.rj, 1.9 * f.dx)
        s.n = (d, h, r, px, py, pz, (r < rj * 1.05) & (np.abs(h) < rj * 1.5), rj)

    def refine(s): s.f.refine(); s.face()

    def step(s):
        f = s.f; i = min(int(f.t / s.dt), len(s.ay) - 1); d, h, r, px, py, pz, m, rj = s.n; q = f.q[(slice(None),) + s.win]; sg = np.where(h > 0, 1., -1.); v = s.v * s.vt[i] * np.where(h > 0, 1., s.vt[(i + 999) % len(s.vt)]) * (1 - .3 * (r / rj)**2) * np.clip(np.abs(h) / (.4 * rj), 0, 1); w = s.ay[i], s.az[i]; b = s.p['bj'] * np.sqrt(2 * .6 * s.over) * np.minimum(r / rj, 1) / np.maximum(r, 1e-6)
        S = {RHO: s.p['rho'], P: .6 * s.over, U: v * (sg * d[0] + w[0] * .5), V: v * sg * d[1], W: v * (sg * d[2] + w[1]), BX: b * (d[1] * pz - d[2] * py), BY: b * (d[2] * px - d[0] * pz), BZ: b * (d[0] * py - d[1] * px), PSI: 0., TR: 1., LOSS: 0., YLD: s.dim}
        for k, a in S.items(): q[k][m] = np.broadcast_to(a, m.shape)[m]
        return f.step(cmin=s.v * 1.3)


class Front:
    """One front of a young star's jet, followed at its own speed: the jet comes in at the left, the outer gas at the right. Units as YoungStar."""
    Tu = YoungStar.Tu
    def __init__(s, n=256, seed=1, length=30., n0=400., vj=3., vf=2.1, rj=1.3, amb=.22, wide=.75, clump=.9, amp=.30, labels=1):
        g = np.random.default_rng(seed + 50); nx = n; ny = nz = int(round(n * wide / 16)) * 16; dx = length / nx; f = s.f = Flow((nz, ny, nx), ns=5 if labels else 2, dx=dx, bc=(1, 1, 0, 0, 0, 0), vmax=8., rhomin=1e-4, pmin=2 / s.Tu); s.labels = labels; s.vj, s.vf, s.rj, s.amb = vj, vf, rj, amb
        s.nl = 4; s.nn = np.exp(clump * noise3((nz, ny, nx * 2), seed + 5, slope=-3.1, kmin=3.) - clump**2 / 2); q = f.q; s.p0 = amb * 1500 / s.Tu; q[RHO] = amb * s.nn[..., :nx]; q[P] = s.p0; q[U] = -vf; f.src = Src(Tu=s.Tu, kc=n0 * 6.4e-5, Tfl=7000., tmin=.6 * dx / .15); f.local = True; f.light = np.zeros((3, nz, ny, nx), np.float32); f.pmin = 2 / s.Tu
        if labels: q[L0], q[L1], q[L2] = np.broadcast_arrays(*[((np.arange(m) + .5 - o) * dx).reshape(h) for m, o, h in ((nx, 0, (1, 1, -1)), (ny, ny / 2, (1, -1, 1)), (nz, nz / 2, (-1, 1, 1)))])
        s.y, s.z = np.meshgrid((np.arange(ny) + .5 - ny / 2) * dx, (np.arange(nz) + .5 - nz / 2) * dx); s.jn = noise3((256, 96, 96), seed + 3, slope=-3., kmin=2.); s.dt = .05; N = 4096; s.ay, s.az = [.05 * wander(g, N, 2.5, s.dt) for _ in (0, 1)]; s.vt = np.clip(1 + amp * wander(g, N, 1.1, s.dt), .55, 1.6); s.rt = np.exp(.8 * wander(g, N, .8, s.dt)); s.inlet()

    def inlet(s):
        f = s.f; i = min(int(f.t / s.dt), 4095); Y, Z = s.y, s.z; r = np.hypot(Y, Z) / s.rj; w = 1 / (1 + np.exp(np.clip((r - 1) * 8, -50, 50))); a = np.ascontiguousarray(f.q[..., 0].copy()); a[U] = np.minimum(a[U], 0); n = s.jn[int(f.t * s.vj / s.rj * 12) % 256][(Z / s.rj * 16).astype(int) % 96, (Y / s.rj * 16).astype(int) % 96]; v = s.vj * s.vt[i]
        a[RHO] = a[RHO] * (1 - w) + w * s.rt[i] * np.exp(.9 * n - .4); a[U] = a[U] * (1 - w) + w * (v * (1 + .06 * n) - s.vf); a[V] = w * v * s.ay[i]; a[W] = w * v * s.az[i]; a[P] = a[P] * (1 - w) + w * s.rt[i] * 8000 / s.Tu; a[TR] = w; a[LOSS] = 0
        if s.labels: a[L0] = a[L0] * (1 - w) - w * s.vj * f.t; a[L1] = a[L1] * (1 - w) + w * Y; a[L2] = a[L2] * (1 - w) + w * Z
        f.plane[0] = a
        x = (f.nx + s.vf * f.t / f.dx) % (2 * f.nx); k = int(x); c = x - k; b = np.zeros_like(a); b[RHO] = s.amb * (s.nn[..., k] * (1 - c) + s.nn[..., (k + 1) % (2 * f.nx)] * c); b[U] = -s.vf; b[P] = s.p0; f.plane[1] = b
        if s.labels: b[L0] = f.nx * f.dx + s.vf * f.t; b[L1] = Y; b[L2] = Z

    def refine(s): f = s.f; f.refine(); s.nn = np.repeat(np.repeat(np.repeat(s.nn, 2, 0), 2, 1), 2, 2); s.y, s.z = np.meshgrid((np.arange(f.ny) + .5 - f.ny / 2) * f.dx, (np.arange(f.nz) + .5 - f.nz / 2) * f.dx); f.src.tmin /= 2

    def step(s): s.inlet(); return s.f.step()
    def head(s): return s.f.t / 40.
    def done(s, stop=None): return s.head() > (stop or 1.)
    env = {}
    keep = YoungStar.keep


class LitGas:
    """Gas of a galaxy's inner kiloparsecs, stirred by rotation and pushed by a wide wind from the nucleus. Units: kpc, 100 km/s (9.8 Myr), density 1 = 1 H per cm3."""
    Tu = YoungStar.Tu
    def __init__(s, n=224, seed=1, length=8., vw=14., tilt=.6, open_=.75, n0=1., thick=.13, clump=1.8, vrot=2.1, labels=1):
        nx = ny = n; nz = int(round(n * .62 / 16)) * 16; dx = length / n; f = s.f = Flow((nz, ny, nx), ns=5 if labels else 2, dx=dx, bc=(0,) * 6, vmax=3 * vw, rhomin=1e-5, pmin=2 / s.Tu); q = f.q; z, y, x = np.meshgrid(*[(np.arange(m) + .5 - m / 2) * dx for m in (nz, ny, nx)], indexing='ij', sparse=True); r = np.sqrt(x * x + y * y); s.labels = labels; s.x, s.y, s.z = x, y, z
        if labels: q[L0], q[L1], q[L2] = x, y, z
        c = np.exp(clump * noise3((nz, ny, nx), seed + 5, slope=-2.8, kmin=11.) - clump**2 / 2); arm = np.exp(.9 * np.cos(2 * np.arctan2(y, x) - 5. * np.log(r + .25) + 1.3 * noise3((nz, ny, nx), seed + 6, kmin=2.))); h = thick * (1 + .35 * r); d = 6 * np.exp(-r / 2.2) * np.exp(-np.abs(z) / h) * c * arm / 1.3; q[RHO] = np.maximum(d, .004 * (1 + r * r + z * z)**-.75); vc = vrot * r / np.sqrt(r * r + .15); disc = d > .05; q[U] = np.where(disc, -vc * y / np.maximum(r, 1e-3), 0); q[V] = np.where(disc, vc * x / np.maximum(r, 1e-3), 0); q[P] = .004 * (1 + r * r + z * z)**-.75 * 5e6 / s.Tu
        t = tilt; s.ax = np.array([np.sin(t), 0, np.cos(t)]); f.src = Src(Tu=s.Tu, kc=n0 * 132., Tfl=8000., tmin=.02); f.local = True; f.light = np.zeros((3, nz, ny, nx), np.float32); s.vrot, s.vw, s.open = vrot, vw, open_; R = np.sqrt(r * r + z * z) + 1e-6; mu = np.abs(x * s.ax[0] + z * s.ax[2]) / R; s.core = (R < 4.5 * dx); s.R = np.maximum(R, .5 * dx); s.wm = 1 / (1 + np.exp(-(mu - np.cos(open_)) / .06)); s.gx = -vrot**2 * x / (r * r + .15 + 2 * z * z); s.gy = -vrot**2 * y / (r * r + .15 + 2 * z * z)
    def step(s):
        f = s.f; q = f.q; dt = f.step(); q[U] += dt * s.gx; q[V] += dt * s.gy; m = s.core
        for k, a in ((U, s.x), (V, s.y), (W, s.z)): q[k][m] = np.broadcast_to(s.vw * a / s.R * s.wm, m.shape)[m]
        q[RHO][m] = .06; q[P][m] = 2e6 / s.Tu * .06; q[TR][m] = 1; return dt
    def head(s): return s.f.t / .45
    def done(s, stop=None): return s.head() > (stop or 1.)
    env = {}
    keep = YoungStar.keep


def vary(kind, seed):
    """What differs between two objects of one kind, drawn from the seed. Ranges are PRIOR, set to cover the observed spread."""
    g = np.random.default_rng(seed * 7919 + 13); L = lambda a, b: float(np.exp(g.uniform(np.log(a), np.log(b)))); Un = lambda a, b: float(g.uniform(a, b))
    if kind == 'YoungStar': return dict(v=Un(2.2, 4.), amp=L(.09, .32), period=L(4.5, 18.), fast=L(1.3, 3.6), turn=L(.012, .13), amb=L(.03, .22), clump=Un(.45, 1.15), contrast=Un(.4, 1.7), rj=L(.8, 1.7), cav=L(.5, 1.7))
    if kind == 'double': return dict(v=Un(18, 28), rho=L(.005, .03), wob=L(.03, .22), core=L(8, 30), beta=Un(.4, .7), rj=Un(.8, 1.3), bj=Un(.3, .8))
    if kind == 'plume': return dict(v=Un(4.4, 5.8), rho=L(.03, .06), wob=L(.07, .24), core=L(4, 9), beta=Un(.42, .6), rj=Un(1., 1.2), over=Un(1., 1.6))
    if kind == 'tail': return dict(wind=Un(.9, 2.6), tilt=Un(-.7, .7), gust=Un(.2, .8), v=Un(12, 20), rho=L(.012, .04), wob=L(.05, .2))
    return {}
