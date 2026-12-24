import math
import numpy as np
from scipy.integrate import quad
import masses as M, metrics as K


def test_term_is_its_own_density_and_curl_free():
    e = 1e-5
    for q in (0.3, 0.7, 0.999):
        for s in (0.05, 1.0):
            for x, y in ((0.7, 0.4), (-2.0, 0.1), (0.01, 3.0)):
                g = M.cse(x, y, q, s)
                assert np.isclose(0.5 * (g[2] + g[4]), 1 / (2 * (s * s + x * x + y * y / q / q) ** 1.5), rtol=1e-6, atol=1e-9)
                dx = (np.array(M.cse(x + e, y, q, s)) - M.cse(x - e, y, q, s)) / 2 / e
                dy = (np.array(M.cse(x, y + e, q, s)) - M.cse(x, y - e, q, s)) / 2 / e
                np.testing.assert_allclose([dx[0], dy[0], dx[1], dy[1]], [g[2], g[3], g[3], g[4]], rtol=1e-6, atol=1e-7)


def test_profile_fits():
    sig, m2, rs = M.nfw_exact(1, 10, 10.0); t = M.nfw(1, 10, 10.0, 12)
    R = np.geomspace(3e-3, 50, 300) * rs
    assert (t[:, 0] > 0).all() and len(t) <= 12
    assert abs(M.sigma(t, R) / sig(R) - 1).max() < 5e-3 and abs(M.mass2d(t, R) / m2(R) - 1).max() < 1.5e-3
    h = M.hernquist(1, 1.0, 10); hs, hm = M.hernquist_exact(1, 1.0); R = np.geomspace(7e-3, 30, 300)
    assert abs(M.mass2d(h, R) / hm(R) - 1).max() < 4e-3
    d = M.disc(1, 1.0, 8); R = np.linspace(0.1, 8, 100)
    assert abs(M.mass2d(d, R) / (1 - np.exp(-R) * (1 + R)) - 1).max() < 0.01


def test_one_mass_for_rotation_view_and_bend():
    t = M.nfw(1, 10, 10.0, 12)
    r = 3.0
    assert np.isclose(M.mass3d(t, r), quad(lambda x: 4 * math.pi * x * x * M.density(t, x), 0, r, epsrel=1e-10)[0], rtol=1e-7)
    assert np.isclose((M.potential(t, r + 1e-4) - M.potential(t, r - 1e-4)) / 2e-4, M.mass3d(t, r) / r ** 2, rtol=1e-5)
    assert np.isclose(M.column(t, 0.7, -2.0, 5.0), quad(lambda z: M.density(t, math.hypot(0.7, z)), -2, 5, epsrel=1e-10)[0], rtol=1e-7)
    assert np.isclose(M.column(t, 0.7, -1e9, 1e9), M.sigma(t, 0.7), rtol=1e-7)
    b = np.hypot(*M.cse_bend(0.7, 0.0, 0.99999, t, 0, len(t)))
    assert np.isclose(b, 4 * M.mass2d(t, 0.7) / 0.7, rtol=1e-4)


def test_projection_keeps_mass_and_matches_column():
    t = M.nfw(1, 10, 10.0, 12)
    rng = np.random.default_rng(0)
    R = np.linalg.qr(rng.normal(size=(3, 3)))[0]
    ax = (1.0, 0.8, 0.6)
    view = rng.normal(size=3); view /= np.linalg.norm(view)
    p, q, e1, e2 = M.project(t, ax, R, view)
    assert np.isclose((np.pi * q * p[:, 0] / p[:, 1]).sum(), (np.pi * t[:, 0] / t[:, 1]).sum(), rtol=1e-9)
    x, y = 0.9, -0.5
    o = x * e1 + y * e2
    f = lambda z: M.density(t, np.linalg.norm((R @ (o + z * view)) / ax)) / np.prod(ax)
    direct = quad(f, -400, 400, points=[-1, 0, 1], limit=400, epsrel=1e-9)[0]
    s = (p[:, 0] / (2 * (p[:, 1] ** 2 + x * x + y * y / q / q) ** 1.5)).sum()
    assert np.isclose(s, direct, rtol=1e-4)
