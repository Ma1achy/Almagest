import math
import numpy as np
from scipy.integrate import quad
import metrics as K, path as P, scene as S, speed


def schwarzschild_turn(b):
    q = 1 / max(np.roots([1, 0, -b * b, 2 * b * b]).real)
    f = lambda v: 4 * v / math.sqrt(max((1 - 2 * q) - (1 - v * v) ** 2 * (1 - 2 * q * (1 - v * v)), 1e-300))
    return quad(f, 0, 1, epsabs=1e-13, epsrel=1e-12, limit=400)[0] - math.pi


def ray(b, a=0.0, R=1e7, **k):
    x = np.array([-R, 0, 0.0]); s = b * math.sqrt(1 - 2 / R) / R
    d = np.array([math.sqrt(1 - s * s), 0, 0.0]); d[1] = -s         # aim past the hole at impact b
    x = np.array([-R, 0.0, 0.0])
    return K.kerr_ray(x, d, a, k.get('N', 40), R, k.get('method', 1), k.get('tol', 1e-13), 4000)


def turn(b, **k):
    st, x, d, n, *_ = ray(b, **k)
    s = b * math.sqrt(1 - 2e-7) / 1e7
    return (math.atan2(d[1], d[0]) + math.asin(s)) % (2 * math.pi), st, n


def test_deflection_exact():
    for b in (5.21, 5.3, 6, 10, 100, 1000):
        e = schwarzschild_turn(b) % (2 * math.pi)
        g, st, _ = turn(b)
        # the two angles agree up to the finite distance of the end points, about 2e-7
        assert st == 0 and abs(g - e) < 5e-6 * max(1, 0.01 / (b - 5.196)), (b, g, e)
    fast, _, n = turn(6, tol=1e-7)
    assert abs(fast - schwarzschild_turn(6)) < 3e-5 and n <= 12


def test_shadow_edges():
    assert ray(math.sqrt(27) * 1.0001)[0] == 0 and ray(math.sqrt(27) * 0.9999)[0] == 1
    # Kerr, equatorial camera: the edge crosses the equator at the two circular photon orbits
    a, R = 0.9, 1e6
    for sgn in (1, -1):
        r = 2 * (1 + math.cos(2 / 3 * math.acos(-sgn * a)))       # prograde for sgn = +1
        lam = -(r ** 3 - 3 * r * r + a * a * r + a * a) / (a * (r - 1))
        edge = abs(lam)
        side = np.sign(lam)
        def captured(b):
            d = np.array([math.sqrt(1 - (b / R) ** 2), side * b / R, 0.0])
            # K takes the reversed photon, so the spin is reversed
            return K.kerr_ray(np.array([-R, 0, 0.0]), d, -a, 40, R, 1, 1e-13, 4000)[0] == 1
        lo, hi = 1.0, 12.0
        for _ in range(40):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if captured(m) else (lo, m)
        assert abs(lo - edge) < 2e-4 * edge, (sgn, lo, edge)


def test_two_coordinate_systems():
    rng = np.random.default_rng(1); R = 1e6
    for a in (0.5, 0.99):
        for _ in range(3):
            v = rng.normal(size=3); v /= np.linalg.norm(v)
            o = np.cross(v, rng.normal(size=3)); o /= np.linalg.norm(o); b = rng.uniform(8, 12)
            d = -v * math.sqrt(1 - (b / R) ** 2) + o * b / R
            st, _, dd, *_ = K.kerr_ray(v * R, d, a, 40, R, 1, 1e-13, 4000)
            s2, y = K.ks_ray(v * R, d, a, R, 0.01)
            f = np.empty(6); K._ksrhs(y, a, f)
            assert st == s2 == 0 and np.linalg.norm(f[:3] / np.linalg.norm(f[:3]) - dd) < 3e-6


def test_extremal_charged_hole_shadow_is_exactly_4M():
    H = np.array([[0, 0, 0, 1.0]]); T = np.zeros((1, 2)); E = np.zeros((0, 5)); R = 1e5
    def cap(b):
        # b = n r sin(angle) with n = (1 + 1/R)^2
        s = b / ((1 + 1 / R) ** 2 * R)
        return K.medium_ray(np.array([-R, 0, 0.0]), np.array([math.sqrt(1 - s * s), s, 0]), H, 1, T, E, 0.02, np.zeros(3), 2 * R, 1e18, 200000)[0] == 1
    assert cap(3.999) and not cap(4.001)


def test_medium_is_schwarzschild():
    H = np.array([[0, 0, 0, 1.0]]); T = np.zeros((1, 2)); E = np.zeros((0, 5)); R = 1e6
    for b in (5.5, 8.0):
        n = (1 + .5 / R) ** 3 / (1 - .5 / R); s = b / (n * R)
        st, x, d, _ = K.medium_ray(np.array([-R, 0, 0.0]), np.array([math.sqrt(1 - s * s), -s, 0]), H, 0, T, E, 0.02, np.zeros(3), R, 1e18, 200000)
        assert st == 0 and abs((math.atan2(d[1], d[0]) + s) % (2 * math.pi) - schwarzschild_turn(b) % (2 * math.pi)) < 1e-5


def test_disc_numbers():
    for a, ri, eff in ((0.0, 6.0, 0.0572), (0.9, 2.32, 0.156), (0.998, 1.237, 0.321)):
        TT, r, E = S.page_thorne(a)
        assert abs(r - ri) < 0.01 and abs(1 - E - eff) < 1e-3
    TT, _, _ = S.page_thorne(0.0)
    assert abs(TT[TT[:, 1].argmax(), 0] - 9.6) < 0.2          # hottest ring, black-holes.md table


def test_disc_shift():
    """Gas frame photon energy for edge-on circular gas, no spin: sqrt(1-3/r)/(1 -/+ Omega lam)."""
    D = S.disc_row(0.0, 6.0, turb=0.0); TT = S.page_thorne(0.0)[0]
    for lam in (-5.0, 0.0, 5.0):
        nu = S.disc_local(D, TT, 10.0, 0.0, 0.0, lam, 1.0)[4]
        assert np.isclose(1 / nu, math.sqrt(1 - 0.3) / (1 + lam * 10 ** -1.5))


def test_32_bit():
    rng = np.random.default_rng(0); r0 = 1000.0; eye = np.array([r0, 0, 0]); s = rng.uniform(-15, 15, (500, 2)) / r0
    D = np.stack([-np.ones(500), s[:, 0], s[:, 1]], 1); D /= np.linalg.norm(D, axis=1)[:, None]; X = np.repeat(eye[None], 500, 0)
    d, s0, _ = speed.run(X, D, -0.9, np.float64, 'tay', 1e-6); f, s1, _ = speed.run(X, D, -0.9, np.float32, 'tay', 1e-6)
    ok = (s0 == 0) & (s1 == 0)
    assert (s0 == s1).mean() > 0.995 and np.percentile(np.linalg.norm(d - f, axis=1)[ok], 95) < 1e-4
