import math
import numpy as np
import path as P, points as Q, scene as S, masses as M, cluster as C

D = 1e6
E = math.sqrt(2 / D)                                    # ring of a unit mass half way to 2 D


def setup(width=0.8, n=600, step=12, rows=None, T=None):
    L, T0 = P.Lenses().add(P.hole((0, 0, 0), 1.0)).arrays()
    if rows is not None: L, T0 = rows, T
    cam = S.camera((-D, 0, 0), (1, 0, 0), fov=width, w=n, h=n)
    return cam, L, T0, Q.mesh(*cam[:2], *cam[2:], step, L, T0, P.FAST, 0.0)


def solve(cam, M_, L, T, X):
    s = np.array([[*x, 1, 6000, 0] for x in X], float)
    return Q.solve(*cam, M_, L, T, P.FAST, s, 8)


def test_point_lens_images_and_brightness():
    cam, L, T, me = setup()
    for u in (0.05, 0.3, 1.0, 2.0):
        im, c = solve(cam, me, L, T, [(D, 2 * D * math.tan(u * E), 0)])
        assert c[0] == 2
        F = im[0, :2, 2] * 4 * D * D; A = (u * u + 2) / (u * math.sqrt(u * u + 4))
        assert np.isclose(F.sum(), A, rtol=1e-3)
        assert np.isclose(F.max(), (A + 1) / 2, rtol=2e-3)
        r = np.sort(np.arctan(np.hypot(im[0, :2, 0] - 300, im[0, :2, 1] - 300) * cam[2])) / E
        np.testing.assert_allclose(r, [(math.sqrt(u * u + 4) - u) / 2, (math.sqrt(u * u + 4) + u) / 2], atol=3e-3)
        assert sorted(im[0, :2, 3]) == [-1, 1]            # one image is mirrored


def test_ring_radius_at_every_scale():
    """Aligned source: root of the bent ray hitting it, from far to a camera at 200 GM/c^2."""
    for d in (1e8, 1e6, 1e4, 200.0):
        L, T = P.Lenses().add(P.hole((0, 0, 0), 1.0)).arrays()
        def miss(t):
            st, x, dd, _, _ = P.final(np.array([-d, 0, 0.0]), np.array([math.cos(t), math.sin(t), 0]), L, T, P.FAST)
            return 1.0 if st else -(x[1] + dd[1] / dd[0] * (d - x[0])) if dd[0] > 0 else 1.0
        lo, hi = 1e-3 * math.sqrt(2 / d), 3 * math.sqrt(2 / d)
        for _ in range(60):
            m = (lo + hi) / 2; lo, hi = (m, hi) if miss(m) > 0 else (lo, m)
        weak = math.sqrt(2 / d)
        assert abs(lo / weak - 1) < max(3 * math.sqrt(1 / d), 1e-3) and lo > 0.999 * weak


def test_point_star_equals_the_same_star_drawn_small():
    cam, L, T, me = setup()
    c0 = 300
    for u in (0.3, 0.8):
        X = (D, 2 * D * math.tan(u * E), 0)
        im, c = solve(cam, me, L, T, [X])
        # each image separately, so the ray patch can be small and dense
        for k in range(2):
            rad = 0.01 * E * 2 * D
            half = 6 * rad / (2 * D) / cam[2] * max(1, math.sqrt(im[0, k, 2] * 4 * D * D)) * 1.5
            f = Q.extended_flux(cam, L, T, P.FAST, X, rad, im[0, k, 0], im[0, k, 1], half, 1500)
            assert np.isclose(f, im[0, k, 2], rtol=0.01), (u, k, f, im[0, k, 2])


def test_true_size_caps_the_brightness():
    cam, L, T, _ = setup()
    rho = 0.1
    f = Q.extended_flux(cam, L, T, P.FAST, (D, 0, 0), rho * E * 2 * D, 300, 300, 1.15 * E / cam[2], 1600) * 4 * D * D
    assert np.isclose(f, math.sqrt(1 + 4 / rho ** 2), rtol=0.01)


def test_total_light_is_conserved():
    """Stars on an even grid behind a hole plus galaxy: summed image light equals the screen area whose rays
    land on the grid's square, so nothing is gained or lost, only moved."""
    H = P.Lenses().add(P.hole((0, 0, 0), 1.0))
    H.extended((0, 3e2, 0), M.nfw(3.0, 8, 8e3, 12), 0.7, (0, 1, 0))
    L, T0 = H.arrays()
    cam, L, T0, me = setup(1.6, 640, 8, L, T0)
    side = 5 * E * 2 * D; n = 61
    big = Q.mesh(*cam[:2], *cam[2:], 0.5, L, T0, P.FAST, 0.0)
    s = (D - big[..., 2]) / big[..., 5]
    y, z = big[..., 3] + s * big[..., 6], big[..., 4] + s * big[..., 7]
    p = cam[2]; r2 = ((big[..., 0] - 320) ** 2 + (big[..., 1] - 320) ** 2) * p * p
    om = p * p * 0.25 / (1 + r2) ** 1.5 * (big[..., 8] == 0)
    # one star almost on a caustic can carry several percent of a grid, so average over shifted grids
    rng = np.random.default_rng(0); ratio = []
    for _ in range(12):
        oy, oz = rng.random(2) * side / n
        gy = np.arange(n) / n * side - side / 2 + oy; gz = np.arange(n) / n * side - side / 2 + oz
        im, c = solve(cam, me, L, T0, [(D, u, v) for u in gy for v in gz])
        assert (c > 0).all()
        pts = sum(im[i, :c[i], 2].sum() for i in range(n * n)) * (side / n) ** 2
        lo = -side / 2 - side / n / 2
        area = (om * (abs(y - oy - lo - side / 2) < side / 2) * (abs(z - oz - lo - side / 2) < side / 2)).sum()
        ratio.append(pts / area)
    assert abs(np.median(ratio) - 1) < 0.02 and abs(np.mean(ratio) - 1) < 0.03, ratio


def test_uniform_sky_stays_uniform():
    """Surface brightness is carried by the ray, so every ray that escapes brings the sky's own value; the
    solid angle lost is the shadow alone."""
    cam = S.camera((-30, 0, 0), (1, 0, 0), fov=60, w=200, h=200)
    L, T = P.Lenses().add(P.hole((0, 0, 0), 1.0)).arrays()
    me = Q.mesh(*cam[:2], *cam[2:], 1, L, T, P.FAST, 0.0)
    sh = math.asin(math.sqrt(27 * (1 - 2 / iso(30))) / iso(30))
    want = math.pi * (math.tan(sh) / cam[2]) ** 2
    assert np.isclose((me[..., 8] == 1).sum(), want, rtol=0.03)


def iso(rho): return rho * (1 + .5 / rho) ** 2


def test_isothermal_ring():
    """A truncated isothermal member: ring at 4 pi (sigma/c)^2 D_ls/D_s inside its cut radius."""
    v = 220 / 299792.458; Dl = 1.0e6                       # lengths in kpc
    m = math.pi * v * v * 2000.0                            # total mass: sigma^2 pi r_cut / G
    t = M.dpie(m, 1e-3, 2000.0, 14)
    b = np.hypot(*M.cse_bend(5.0, 0.0, 0.99999, t, 0, len(t)))
    assert np.isclose(b, 4 * math.pi * v * v, rtol=0.02)


def test_motion_of_a_lensed_image():
    cam, L, T, me = setup()
    X = [(D, 2 * D * math.tan(u * E), 2e2) for u in (0.5, 0.501)]
    im, c = solve(cam, me, L, T, X)
    for k in range(2):
        px = im[0, k, :2]
        def beta(q):
            st, x, d, _, _ = P.final(cam[0], S.pixel_dir(*cam[1:], *q), L, T, P.FAST)
            s = (D - x[0]) / d[0]; return np.array([x[1] + s * d[1], x[2] + s * d[2]])
        h = 0.05
        J = np.stack([(beta(px + e) - beta(px - e)) / (2 * h) for e in (np.array([h, 0]), np.array([0, h]))], 1)
        v, det = P.image_motion(J, np.array(X[1])[1:] - np.array(X[0])[1:])
        j = np.argmin(np.hypot(*(im[1, :2, :2] - px).T))
        np.testing.assert_allclose(v, im[1, j, :2] - px, rtol=0.02, atol=1e-3)
