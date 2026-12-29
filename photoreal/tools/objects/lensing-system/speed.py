"""Where rays can be made cheaper without losing accuracy. Numbers go to results/speed.json.
Parts: integ (steps, work and error of two integrators, 64 and 32 bit), share (rays traced on a
coarse grid with a checked error), table (non-spinning hole: one small table a frame), disc (samples
through the disc against error), rings (how much of the picture is in higher images)."""
import json, math, os, sys
import numpy as np
import metrics as K, path as P, scene as S


def save(name, r):
    os.makedirs('results', exist_ok=True)
    json.dump(r, open('results/%s.json' % name, 'w'), indent=1); print(name, json.dumps(r))


# ---- vector versions, any precision -------------------------------------------------------------
def start(X, Dv, a, dt):
    y, l, e = [], [], []
    for x, d in zip(X, Dv):
        s = K.kerr_start(x, d, a); y.append(s[0]); l.append(s[1]); e.append(s[2])
    return np.array(y).astype(dt), np.array(l).astype(dt), np.array(e).astype(dt)


def rate(u, a, lam): return a * u * (2 - a * lam * u) / (1 - 2 * u + a * a * u * u)


def run(X, Dv, a, dt, method, par, maxn=200):
    """All rays to u = 0. Returns final direction on the far sky, capture flag, steps."""
    y, lam, eta = start(X, Dv, a, dt)
    a = dt(a); n = len(y); aa = a * a
    k = eta + (lam - a) ** 2; q = eta + lam * lam; c1 = aa - q; c3 = -2 * aa * eta
    uh = dt(1 / (1 + math.sqrt(1 - float(a) ** 2)))
    u, v, N, M, psi = y[:, 0], y[:, 1], y[:, 2:5], y[:, 5:8], np.zeros(n, dt)
    steps = np.zeros(n, int); st = np.full(n, 2)
    fu = lambda u, k, c1, c3: u * (c1 + u * (3 * k + c3 * u))
    def fn(N, q):
        r = -(q + 2 * aa * N[:, 2] ** 2)[:, None] * N; r[:, 2] += aa * N[:, 2]; return r
    def rkn(i, h):
        u0, v0, n0, m0 = u[i], v[i], N[i], M[i]; K_, C1, C3, Q, l = k[i], c1[i], c3[i], q[i], lam[i]
        h = h.astype(dt); H = h[:, None]
        f0 = fu(u0, K_, C1, C3); a0 = fn(n0, Q)
        ub = u0 + h / 2 * v0 + h * h / 8 * f0; nb = n0 + H / 2 * m0 + H * H / 8 * a0
        f1 = fu(ub, K_, C1, C3); a1 = fn(nb, Q)
        f2 = fu(u0 + h * v0 + h * h / 2 * f1, K_, C1, C3); a2 = fn(n0 + H * m0 + H * H / 2 * a1, Q)
        u1 = u0 + h * v0 + h * h / 6 * (f0 + 2 * f1)
        return (u1, v0 + h / 6 * (f0 + 4 * f1 + f2), n0 + H * m0 + H * H / 6 * (a0 + 2 * a1), m0 + H / 6 * (a0 + 4 * a1 + a2),
                psi[i] + h / 6 * (rate(u0, a, l) + 4 * rate(ub, a, l) + rate(u1, a, l)))
    def tay(i, tol):
        O = K.P; C = np.zeros((O + 1, 4, len(i)), dt)
        C[0, 0], C[1, 0] = u[i], v[i]; C[0, 1:] = N[i].T; C[1, 1:] = M[i].T
        U2 = np.zeros((O, len(i)), dt); Z2 = U2.copy(); K_, C1, C3, Q = k[i], c1[i], c3[i], q[i]
        for m in range(O - 1):
            U2[m] = sum(C[j, 0] * C[m - j, 0] for j in range(m + 1)); Z2[m] = sum(C[j, 3] * C[m - j, 3] for j in range(m + 1))
            f = dt(1 / ((m + 1) * (m + 2)))
            C[m + 2, 0] = f * (C1 * C[m, 0] + 3 * K_ * U2[m] + C3 * sum(U2[j] * C[m - j, 0] for j in range(m + 1)))
            for c in (1, 2, 3):
                C[m + 2, c] = f * ((-Q if c < 3 else aa - Q) * C[m, c] - 2 * aa * sum(Z2[j] * C[m - j, c] for j in range(m + 1)))
        b = lambda j: np.abs(C[j]).max(0) + dt(1e-30)
        return C, np.minimum((tol / b(O)) ** (1 / O), (tol / b(O - 1)) ** (1 / (O - 1))).astype(dt)
    def ev(C, h):
        s = np.zeros(C.shape[1:], dt); w = s.copy()
        for j in range(K.P, -1, -1): w = w * h + s; s = s * h + C[j]
        return s, w
    GX = (0.04691007703066802, 0.23076534494715845, 0.5, 0.7692346550528415, 0.9530899229693319)
    GW = (0.11846344252809454, 0.23931433524968324, 0.28444444444444444, 0.23931433524968324, 0.11846344252809454)
    for it in range(maxn):
        i = np.nonzero(st == 2)[0]
        if i.size == 0: break
        steps[i] += 1
        if method == 'rkn':
            h = (2 / par) / np.sqrt(1 + np.abs(q[i]) / 4 + 4.5 * k[i] * u[i])
            u1, v1, n1, m1, p1 = rkn(i, h)
        else:
            C, h = tay(i, par)
            s, w = ev(C, h)
            for _ in range(8):
                b = (s[0] > uh * 1.02) & (u[i] < uh * 0.9)
                if not b.any(): break
                h = np.where(b, h * dt(0.6), h); s, w = ev(C, h)
            u1, v1 = s[0], w[0]
        cap = u1 >= uh * dt(0.985)
        out = ~cap & (u1 <= 0)
        if out.any():
            hh = h * np.clip(u[i] / np.maximum(u[i] - u1, dt(1e-20)), 0, 1)
            for _ in range(4):
                if method == 'rkn': o = rkn(i, hh); ue, ve = o[0], o[1]
                else: s, w = ev(C, hh); ue, ve = s[0], w[0]
                hh = np.where(out, hh - ue / np.where(np.abs(ve) < 1e-12, 1, ve), hh)
            h = np.where(out, hh, h).astype(dt)
        if method == 'rkn':
            u1, v1, n1, m1, p1 = rkn(i, h)
        else:
            s, w = ev(C, h); u1, v1, n1, m1 = s[0], w[0], s[1:].T, w[1:].T
            p1 = psi[i].copy()
            for X_, W_ in zip(GX, GW):
                uu = np.zeros(len(i), dt)
                for j in range(K.P, -1, -1): uu = uu * h * dt(X_) + C[j, 0]
                p1 = p1 + dt(W_) * h * rate(uu, a, lam[i])
        u[i], v[i], N[i], M[i], psi[i] = u1, v1, n1, m1, p1
        st[i[cap]] = 1; st[i[out]] = 0
    c, s = np.cos(psi), np.sin(psi)
    d = np.stack([c * N[:, 0] - s * N[:, 1], s * N[:, 0] + c * N[:, 1], N[:, 2]], 1).astype(float)
    return d / np.linalg.norm(d, axis=1)[:, None], st, steps


# Operation counts of one step, counted from metrics.py (adds and multiplies; a divide or root as 1).
OPS = dict(rkn=175, taylor=2 * 225 + 95 + 4 * 2 * 2 * 10 + 5 * 32)


def integ():
    rng = np.random.default_rng(0); R = []
    n = 6000
    for a, inc in ((0.0, 90), (0.9, 60), (0.998, 85)):
        r0 = 1000.0; i = math.radians(inc)
        eye = r0 * np.array([math.sin(i), 0, math.cos(i)]); f = -eye / r0
        e1 = np.array([0, 1.0, 0]); e2 = np.cross(f, e1)
        s = rng.uniform(-15, 15, (n, 2)) / r0
        D = f + s[:, :1] * e1 + s[:, 1:] * e2; D /= np.linalg.norm(D, axis=1)[:, None]
        X = np.repeat(eye[None], n, 0)
        ref, sr, _ = run(X, D, -a, np.float64, 'tay', 1e-13, 400)
        # magnification: a sky-angle error divided by the local stretch is an error on the screen
        e = 1e-4 / r0
        gx = np.linalg.norm(run(X, D + e * e1, -a, np.float64, 'tay', 1e-13, 400)[0] - ref, axis=1) / e
        gy = np.linalg.norm(run(X, D + e * e2, -a, np.float64, 'tay', 1e-13, 400)[0] - ref, axis=1) / e
        g = np.hypot(gx, gy)
        for name, m, p in (('RKN4 N=6', 'rkn', 6), ('RKN4 N=10', 'rkn', 10), ('RKN4 N=15', 'rkn', 15), ('RKN4 N=20', 'rkn', 20),
                           ('Taylor 1e-4', 'tay', 1e-4), ('Taylor 1e-5', 'tay', 1e-5), ('Taylor 1e-6', 'tay', 1e-6), ('Taylor 1e-8', 'tay', 1e-8)):
            for dt in (np.float64, np.float32):
                d, st, ns = run(X, D, -a, dt, m, p)
                ok = (sr == 0) & (st == 0)
                er = np.linalg.norm(d - ref, axis=1)[ok] / g[ok] * r0      # in GM/c^2 on the screen plane
                R.append(dict(a=a, method=name, bits=32 if dt is np.float32 else 64, mean_steps=float(ns.mean()), p99_steps=float(np.percentile(ns, 99)),
                              ops_per_ray=float(ns.mean() * OPS['rkn' if m == 'rkn' else 'taylor']), median=float(np.median(er)), p99=float(np.percentile(er, 99)),
                              wrong_side_of_edge=float(((sr == 1) != (st == 1)).mean())))
    save('integrators', R)


def screen(a, r0, inc, fov, w, h):
    i = math.radians(inc)
    eye = r0 * np.array([-math.sin(i), 0, math.cos(i)])
    return S.camera(eye, -eye, fov=fov, w=w, h=h)


def dirs(cam, a, opt=P.FAST):
    eye, B, p, w, h = cam
    L, T = P.Lenses().add(P.hole((0, 0, 0), 1.0, (0, 0, a), 600.0)).arrays()
    import points
    m = points.mesh(eye, B, p, w - 1, h - 1, 1, L, T, opt, -0.5)
    return m[..., 5:8], m[..., 8]


def share():
    """Trace every k-th pixel, interpolate the final direction (cubic), and accept a cell when linear
    and cubic interpolation agree; else trace its pixels. Error in units of the local pixel footprint."""
    R = []
    for r0, fov in ((30, 60), (100, 60), (1000, 20), (20000, 5)):
        w = h = 641
        cam = screen(0.9, r0, 75, fov, w, h)
        D, st = dirs(cam, 0.9)
        gx = np.linalg.norm(np.diff(D, axis=1, append=D[:, -2:-1]), axis=2); gy = np.linalg.norm(np.diff(D, axis=0, append=D[-2:-1]), axis=2)
        foot = np.maximum(np.maximum(gx, gy), cam[2] * 0.05)
        for k in (4, 8, 16):
            c = D[::k, ::k]; cs = st[::k, ::k]
            n = c.shape[0]
            pad = np.pad(c, ((1, 1), (1, 1), (0, 0)), 'reflect', reflect_type='odd')
            ps = np.pad(cs, 1, 'edge')
            t = (np.arange((n - 1) * k) % k) / k; j = np.arange((n - 1) * k) // k
            cr = np.stack([0.5 * t * (-1 + t * (2 - t)), 0.5 * (2 + t * t * (-5 + 3 * t)), 0.5 * t * (1 + t * (4 - 3 * t)), 0.5 * t * t * (t - 1)], 1)
            rows = sum(cr[:, q, None, None] * pad[j + q][:, :] for q in range(4))
            cub = sum(cr[None, :, q, None] * rows[:, j + q] for q in range(4))
            lin1 = (1 - t)[:, None, None] * c[j] + t[:, None, None] * c[j + 1]
            lin = (1 - t)[None, :, None] * lin1[:, j] + t[None, :, None] * lin1[:, j + 1]
            m = (n - 1) * k
            f = foot[:m, :m]
            cub /= np.linalg.norm(cub, axis=2)[..., None]
            gap = np.linalg.norm(cub - lin, axis=2) / f
            edge = sum(ps[j + p][:, j + q] for p in range(4) for q in range(4))
            dark = edge == 16                       # wholly inside the shadow: nothing to trace
            edge = (edge > 0) & ~dark
            cell = lambda x: x.reshape(n - 1, k, n - 1, k).max((1, 3))
            er = np.linalg.norm(cub - D[:m, :m], axis=2) / f
            for lim in (0.5, 2.0):
                bad = (cell(gap) > lim) | (cell(edge.astype(float)) > 0)
                full = np.repeat(np.repeat(bad, k, 0), k, 1)
                kept = er[~full & (st[:m, :m] == 0)]
                R.append(dict(camera_r=r0, fov=fov, every=k, accept=lim, rays_traced=float(1 / k ** 2 + full.mean() * (1 - 1 / k ** 2)),
                              worst=float(kept.max()) if kept.size else None, p99=float(np.percentile(kept, 99)) if kept.size else None))
    save('share', R)


def table():
    """No spin: every ray lies in a plane through the hole, so the far direction depends on one number,
    the angle from the hole. Table over the angle, log-spaced from the shadow edge; rebuilt each frame."""
    R = []
    for r0 in (6.0, 30.0, 1000.0):
        edge = math.asin(math.sqrt(27 * (1 - 2 / r0)) / r0)
        def far(ps):
            X = np.repeat([[r0, 0, 0.0]], len(ps), 0); D = np.stack([-np.cos(ps), np.sin(ps), 0 * ps], 1)
            d, st, ns = run(X, D, 0.0, np.float64, 'tay', 1e-12, 400)
            return np.unwrap(np.arctan2(d[:, 1], d[:, 0])), st, ns
        pmax = math.pi * 0.98 if r0 < 100 else 0.6
        for n in (64, 256, 1024):
            x = np.linspace(math.log(1e-5), math.log(pmax - edge), n)
            ps = edge + np.exp(x)
            f, st, ns = far(ps[::-1]); f = f[::-1]
            rng = np.random.default_rng(1); y = rng.uniform(math.log(2e-5), x[-1], 4000); y.sort()
            t, _, _ = far((edge + np.exp(y))[::-1]); t = t[::-1]
            from scipy.interpolate import CubicHermiteSpline, CubicSpline
            g = CubicSpline(x, f)(y); g += 2 * math.pi * np.round((t - g) / 2 / math.pi)
            sl = np.abs(np.gradient(t, np.exp(y)))
            er = np.abs(g - t) / np.maximum(sl, 0.05)
            R.append(dict(camera_r=r0, entries=n, steps_to_build=int(ns.sum()), median_screen_rad=float(np.median(er[5:-5])), worst_screen_rad=float(er[5:-5].max())))
    save('table', R)


def disc():
    """Samples through the disc at their proper places against error, and evenly spaced samples for comparison."""
    TT, ri, _ = S.page_thorne(0.7)
    R = []
    for tau, name in ((3.0, 'part transparent'), (60.0, 'opaque')):
        D = S.disc_row(0.7, ri, tau=tau, h=0.05, scat=0.9, turb=0.6)
        for inc in (60, 82):
            cam = screen(0.7, 45, inc, 60, 256, 160)
            L = P.Lenses().add(P.hole((0, 0, 0), 1.0, (0, 0, 0.7)))
            o = P.DENSE.copy(); o[6] = 0.03
            ref, c = S.frame(cam, L, None, disc=D, TT=TT, ss=1, dns=400, opt=o)
            Y = ref @ np.array([.3, .55, .15]); f = 0.02 * np.percentile(Y, 99)
            for n in (4, 6, 8, 12, 16, 24, 48):
                im, c = S.frame(cam, L, None, disc=D, TT=TT, ss=1, dns=n)
                e = np.abs(im @ np.array([.3, .55, .15]) - Y) / (Y + f)
                R.append(dict(disc=name, view_from_axis=inc, samples_per_crossing=n, samples_per_ray=float(c[:, 1].sum() / Y.size), rms=float(np.sqrt((e ** 2).mean())), p99=float(np.percentile(e, 99))))
    save('disc', R)


def rings():
    """Share of the picture whose rays cross a face-on disc plane twice or more (5.196 < b < 6.17, total
    sweep over 3 pi/2) and three times or more (b < 5.228, sweep over 5 pi/2), no spin."""
    R = []
    for r0, fov in ((15, 70), (30, 60), (100, 60), (1000, 10)):
        w, h = 960, 600
        eye, B, p, w, h = screen(0.0, r0, 90, fov, w, h)
        y, x = np.mgrid[0:h, 0:w]; th = np.hypot((x + .5 - w / 2) * p, (y + .5 - h / 2) * p); th = np.arctan(th)
        b = r0 * np.sin(th) / math.sqrt(1 - 2 / r0)
        shadow = b < math.sqrt(27)
        R.append(dict(camera_r=r0, fov=fov, shadow=float(shadow.mean()), second_and_higher=float(((b >= 5.196) & (b < 6.17)).mean()), third_and_higher=float(((b >= 5.196) & (b < 5.228)).mean())))
    save('rings', R)


if __name__ == '__main__':
    for n in sys.argv[1:]: globals()[n]()
