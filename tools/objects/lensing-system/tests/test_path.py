import math
import numpy as np
import metrics as K, path as P, masses as M

NT = np.zeros((1, 2)); PIX = 2 * math.tan(math.radians(30)) / 3024      # 60 degrees across 3024 pixels


def go(rows, x, d, T=NT, opt=P.TRUE):
    d = np.asarray(d, float); d = d / np.linalg.norm(d)
    return P.final(np.asarray(x, float), d, np.array(rows), T, opt)


def strong(spin=(0, 0, 0)):
    h = P.hole((0, 0, 0), 1.0, spin, 1e6); h[20] = 1e6; return h


def weak():
    h = P.hole((0, 0, 0), 1.0, (0, 0, 0), 1.0); return h


def angle(a, b): return np.linalg.norm(np.cross(a, b))


def aim(D, b): return (-D, 0, 0), (math.sqrt(1 - (b / D) ** 2), b / D * .8, b / D * .6)


def test_weak_meets_strong_as_third_power():
    e = []
    for b in (100, 200, 400, 800):
        x, d = aim(1e8, b)
        e.append(angle(go([strong()], x, d)[2], go([weak()], x, d)[2]))
    slope = np.polyfit(np.log([100, 200, 400, 800]), np.log(e), 1)[0]
    assert -3.4 < slope < -2.8 and e[1] < 1e-5, (e, slope)


def test_spin_term():
    for sp in ((0, 0, 0.9), (0.5, 0.3, 0.6)):
        x, d = aim(1e8, 300); h = P.hole((0, 0, 0), 1.0, sp, 1.0)
        t = go([strong(sp)], x, d)[2]
        assert angle(t, go([h], x, d)[2]) < 3e-6 < 3e-5 < angle(t, go([weak()], x, d)[2]) + 1e-5


def test_weak_position_is_right_not_only_direction():
    for D in (300.0, 3e3, 1e5):
        x, d = aim(D, 200); d = np.array(d)
        a, b = go([strong()], x, d), go([weak()], x, d)
        off = lambda o: o[1] - (o[1] @ o[2]) * o[2]
        assert np.linalg.norm(off(a) - off(b)) < 0.06          # in GM/c^2, at closest approach 200


def test_change_from_strong_to_weak_is_invisible():
    """Default sphere (600, integrate below 150): largest error over all distances and offsets, and the jump
    exactly at the change, in pixels of a 3024-wide 60 degree picture."""
    worst = 0
    for D in np.geomspace(20, 1e9, 14):
        for b in np.geomspace(6, min(5e4, 0.9 * D), 24):
            x, d = aim(D, b)
            t, g = go([strong()], x, d), go([P.hole((0, 0, 0), 1.0)], x, d, opt=P.FAST)
            assert t[0] == g[0]
            if t[0] == 0: worst = max(worst, angle(t[2], g[2]) / max(1.0, stretch(D, b)) / PIX)
    assert worst < 0.1, worst
    jump = 0
    for D in (1e3, 1e5, 1e8):
        r = [go([P.hole((0, 0, 0), 1.0)], *aim(D, b), opt=P.FAST)[2] for b in (149.9999, 150.0001)]
        jump = max(jump, angle(*r) / PIX)
    assert jump < 0.1, jump


def stretch(D, b):
    """Sky angle per screen angle, along the line to the hole."""
    e = 1e-3 / D
    r = [go([strong()], *aim(D, b + s * e * D)) for s in (-1, 1)]
    return angle(r[0][2], r[1][2]) / (2 * e) if r[0][0] == r[1][0] == 0 else 1.0


def test_approach_has_no_jump():
    """Camera flying in across the sphere: change of the picture's error from step to step."""
    prev = None
    for D in np.linspace(590, 610, 21):
        x, d = aim(D, 100)
        e = go([P.hole((0, 0, 0), 1.0)], x, d, opt=P.FAST)[2] - go([strong()], x, d)[2]
        if prev is not None: assert np.linalg.norm(e - prev) / PIX < 0.1
        prev = e


def halo(m, rs, pos, L, plane=0):
    return L.extended(pos, M.nfw(m, 8, 8 * rs, 12), 0.99999, (0, 1, 0), plane=plane)


def truth(x, d, ext, terms, H=np.zeros((0, 4)), centre=(0, 0, 0), R=1e4, eta=0.03):
    d = np.asarray(d, float); d = d / np.linalg.norm(d)
    return K.medium_ray(np.asarray(x, float), d, H, 0, terms, np.array(ext, float).reshape(-1, 5), eta, np.asarray(centre, float), R, 1e18, 200000)


def test_extended_mass_against_continuous_3d_field():
    m, rs = 1e-5, 1.0
    L = P.Lenses(); halo(m, rs, (0, 0, 0), L); rows, T = L.arrays()
    for b in (0.1, 1.0, 5.0):
        x, d = (-3000, 0, 0), (1, b / 3000, 0)
        g = go(rows, x, d, T); t = truth(x, d, [(0, 0, 0, 0, len(T))], T)
        bend = angle(g[2], np.array(d) / np.linalg.norm(d))
        assert angle(g[2], t[2]) < 0.02 * bend, (b, bend, angle(g[2], t[2]))
    # camera inside the halo: the part of the bend ahead has a closed form
    worst = 0
    for s in (-2.0, -0.5, 0.0, 0.5, 2.0):
        x, d = (s, -0.7, 0), (1, 0.02, 0)
        g = go(rows, x, d, T); t = truth(x, d, [(0, 0, 0, 0, len(T))], T)
        full = 4 * M.mass2d(T, 0.7) / 0.7
        worst = max(worst, angle(g[2], t[2]) / full)
    assert worst < 1e-4, worst


def test_several_planes_in_either_order_of_the_list():
    m = 2e-6
    L1, L2 = P.Lenses(), P.Lenses()
    A, B = (0, 0.3, 0.1), (400.0, -0.5, 0.2)
    halo(m, 1.0, A, L1); halo(3 * m, 2.0, B, L1); halo(3 * m, 2.0, B, L2); halo(m, 1.0, A, L2)
    r1, T1 = L1.arrays(); r2, T2 = L2.arrays()
    n = int(r1[0, 11])
    for y in (0.0, 0.8, -1.5):
        x, d = (-800, 0, 0), (1, y / 800, 0.0002)
        a, b = go(r1, x, d, T1), go(r2, x, d, T2)
        np.testing.assert_allclose(a[2], b[2], atol=1e-15); np.testing.assert_allclose(a[1], b[1], atol=1e-9)
        t = truth(x, d, [(*A, 0, n), (*B, n, len(T1))], T1, R=3e3, centre=(200, 0, 0))
        bend = angle(a[2], np.array(d) / np.linalg.norm(d))
        assert angle(a[2], t[2]) < 0.05 * bend, (y, bend, angle(a[2], t[2]))
    # swapping which mass is nearer must change the answer: planes do not commute
    L3 = P.Lenses(); halo(m, 1.0, (400.0, 0.3, 0.1), L3); halo(3 * m, 2.0, (0, -0.5, 0.2), L3); r3, T3 = L3.arrays()
    assert angle(go(r3, (-800, 0, 0), (1, 0.001, 0.0002), T3)[2], go(r1, (-800, 0, 0), (1, 0.001, 0.0002), T1)[2]) > 1e-8


def test_hole_inside_galaxy_inside_cluster():
    """One ray, three scales, against the continuous truth. Potentials as deep as real ones (1e-5): a hole deep
    in a well bends light by a further share equal to the potential, which single bends leave out."""
    L = P.Lenses().add(P.hole((0, 0, 0), 1.0))
    halo(1e2, 1e6, (0, 0, 0), L); halo(2e2, 3e7, (2e7, 1e7, 0), L)
    r, T = L.arrays(); a, b, c = int(r[1, 10]), int(r[1, 11]), int(r[2, 11])
    x, d = (-1e5, 0, 0), (1, 20 / 1e5, 0)
    g = go(r, x, d, T)
    H = np.array([[0, 0, 0, 1.0]])
    t = truth(x, d, [(0, 0, 0, a, b), (2e7, 1e7, 0, b, c)], T, H=H, R=1e9, eta=0.02)
    assert g[0] == t[0] == 0 and angle(g[2], t[2]) / PIX < 0.05, angle(g[2], t[2]) / PIX


def test_two_holes_one_after_another_and_together():
    H = lambda s: np.array([[-s / 2, 0, 0, 1.0], [s / 2, 0, 0, 1.0]])
    e = {}
    for s in (3e3, 3e4, 3e5):
        rows = [P.hole((-s / 2, 0, 0), 1.0), P.hole((s / 2, 0, 0), 1.0)]
        w = 0
        for b in (12.0, 60.0):
            D = 4 * s
            x, d = (-D, 0, 0), (1, b / (D - s / 2), 0.3 * b / D)
            g, t = go(rows, x, d), truth(x, d, [], NT, H=H(s), R=D)
            if g[0] == t[0] == 0: w = max(w, angle(g[2], t[2]))
        e[s] = w
    assert e[3e4] < e[3e3] and e[3e5] / PIX < 0.3, {k: v / PIX for k, v in e.items()}
    # close pair: one common sphere
    s = 12.0
    G = P.group([P.hole((-s / 2, 0, 0), 1.0), P.hole((s / 2, 0, 0), 1.0)])
    for b in (15.0, 40.0):
        x, d = (0, -5e4, 0), (b / 5e4, 1, 0.2 * b / 5e4)
        g = go(G, x, d, opt=P.FAST); t = truth(x, d, [], NT, H=H(s), R=1e8, eta=0.02)
        assert g[0] == t[0] == 0 and angle(g[2], t[2]) / PIX < 0.5, angle(g[2], t[2]) / PIX


def test_light_time():
    """Clock part of the delay between two rays round one mass, against the integrated truth."""
    H = np.array([[0, 0, 0, 1.0]])
    def t_true(x, X):
        s = np.linspace(-1, 1, 400001); s = np.sinh(s * 14) / math.sinh(14)
        d = X - x; L = np.linalg.norm(d); S = -(x @ d) / L
        z = np.where(s < 0, S + s * S, S + s * (L - S)); p = x + d / L * z[:, None]
        r = np.linalg.norm(p, axis=1); n = (1 + .5 / r) ** 3 / (1 - .5 / r) - 1
        return ((n[1:] + n[:-1]) / 2 * np.diff(z)).sum()
    X = np.array([2e6, 0, 0.0])
    a, b = np.array([-1e6, 3e3, 0.0]), np.array([-1e6, 9e3, 0.0])
    want = t_true(a, X) - t_true(b, X)
    got = P.light_time(a, X, 1.0, (0, 0, 0)) - P.light_time(b, X, 1.0, (0, 0, 0))
    assert np.isclose(got, want, rtol=2e-3), (got, want)


def test_shadows_of_a_pair_are_black():
    """No light leaks inside either shadow at the loose steps used for pictures: the escaping part of the view
    is one connected region."""
    import points as Q, scene as S
    from scipy.ndimage import label
    G = P.group([P.hole((0, -8.4, 0), 0.6), P.hole((0, 5.6, 0), 0.4)], 300.0)
    cam = S.camera((-70, 0, 0), (1, 0, 0), fov=24, w=240, h=120)
    me = Q.mesh(*cam[:2], *cam[2:], 1, np.array(G), NT, P.DENSE, 0.0)
    out, n = label(me[..., 8] == 0)
    sizes = np.sort(np.bincount(out.ravel())[1:])[::-1]
    assert (me[..., 8] == 1).sum() > 1500 and n == 1, sizes[:5]
