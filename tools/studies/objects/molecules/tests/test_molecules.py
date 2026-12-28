"""Known limits. Run: python -m pytest tests -q"""
import os, sys
import numpy as np, pytest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matter as m, solve as so, chem as c, slab, sheets as s, bands as bd
AB = np.array([m.ORION[e] for e in m.EL])

def test_closed_forms_match_full_solve():
    T, ne = 9000., 300.; w = np.zeros((7, 160)); out = np.zeros(160); so.coll_lines(T, ne, out, w[1], w[2:7, :5], np.ones(so.NI), True)
    E, g, tr = m.FIVE["Ne", 4]; st = 8.629e-6 / np.sqrt(T) * ne; k = sum(len(m.FIVE[i][2]) for i in so.FI[:so.FI.index(("Ne", 4))]); d = {(t[0], t[1]): t for t in tr}
    p1, p2 = so.three_level(g, *(g[j] / g[0] * np.exp(-m.HCK * E[j] / T) for j in (1, 2)), d[1, 0][3] * st / g[1], d[2, 0][3] * st / g[2], d[2, 1][3] * st / g[2], d[1, 0][2], d[2, 0][2], d[2, 1][2])
    assert p1 * d[1, 0][2] * m.H * m.C * E[1] == pytest.approx(out[k], rel=.01)
def test_levels_reach_boltzmann_when_dense():
    pop, M = np.zeros(160), np.zeros((5, 5)); so.five(so.FI.index(("O", 2)), 1e4, 1e13, pop, M); E, g = m.FIVE["O", 2][:2]; b = np.array(g) * np.exp(-m.HCK * np.array(E) / 1e4)
    assert pop[:5] / pop[0] == pytest.approx(b / b[0], rel=1e-3)
def test_doublet_ratios():
    """[OIII] 5007/4959 near 3; [SII] 6716/6731 runs from about 1.45 to about 0.44."""
    src = s.Source(); L, _ = s.exact(src, -2.5, 2., 5., AB); L = L.ravel(); f = lambda u: L[np.argmin(abs(so.UM - u))]; assert 2.85 < f(.50082) / f(.4960) < 3.1
    r = [(lambda L: L[np.argmin(abs(so.UM - .6718))] / L[np.argmin(abs(so.UM - .6733))])(s.exact(src, -3., n, 5., AB)[0].ravel()) for n in (.5, 6.)]; assert 1.35 < r[0] < 1.5 and .4 < r[1] < .5
def test_nebula_temperature_and_metals():
    src = s.Source(); T = [float(s.exact(src, -2.5, 2., 4., np.where(np.arange(8) < 2, AB, AB * z))[1]) for z in (.1, 1., 3.)]; assert T[0] > T[1] > T[2] and 6000 < T[1] < 9500 and T[0] > 11000
def test_photons_counted():
    """Each ion chain's shares add to one; hydrogen recombinations equal ionisations."""
    src = s.Source(); L, T, ne, X = so.nebula(np.array([1e11]), np.array([500.]), np.array([3.]), src.G, src.Q, AB, so.NL); x = X[0]
    for i, n in zip(so.START, so.NST): assert x[i:i + n + 1].sum() == pytest.approx(1, abs=1e-12)
    up = 1e11 * (src.G[3, 0]) * x[0] + ne[0] * 5.85e-11 * np.sqrt(T[0]) * np.exp(-157809 / T[0]) * x[0]; assert up == pytest.approx(ne[0] * 2.59e-13 * (T[0] / 1e4) ** -.83 * x[1], rel=1e-3)
def test_rotor_limits():
    E, nu, A, q = so.rotor("CO"); assert nu[0] == pytest.approx(115.2712e9, rel=1e-5) and A[0] == pytest.approx(7.2e-8, rel=.02)
    # Thick and dense: brightness is a black body at the gas temperature less the sky's, over the line width.
    T, N = 20., 1e18; out, tau = so.rotor_lines(np.array([T]), np.array([1e6]), np.array([N]), E, nu, A, q); B = lambda t: 2 * m.H * nu[0] ** 3 / m.C ** 2 / np.expm1(m.H * nu[0] / m.K / t)
    I = out[0, 0] * N / (4 * np.pi) ; assert tau[0, 0] > 20 and I == pytest.approx((B(T) - B(2.725)) * nu[0] / m.C * 1e5, rel=.02)
def test_h2_transition_and_atoms():
    n, G = 1e4, 1e3; N = NC = 0.; T0 = None; ab = dict(C=1.6e-4, O=3.2e-4); half = None
    for Av in np.arange(0, 12, .05):
        g = G * np.exp(-1.8 * Av); p = c.partition(n, g, Av, ab, N, NC); dN = .05 * 1.87e21; N += p["H2"] * dN; NC += p["CO"] * dN; ice = p["ice"]
        assert p["C+"] + p["C"] + p["CO"] + sum(ice[k] * m.ICE_C.get(k, 0) for k in ice) == pytest.approx(ab["C"], rel=1e-9)
        assert p["O"] + p["CO"] + p["OH"] + p["H2O"] + sum(ice[k] * m.ICE_O.get(k, 0) for k in ice) == pytest.approx(ab["O"], rel=1e-9)
        assert min(p[k] for k in ("C+", "C", "CO", "O", "H", "H2")) >= 0
        if half is None and p["H2"] > .25: half = Av
        if T0 is None and p["CO"] > .5 * ab["C"]: T0 = Av
    assert .3 < half < 1.5 and 2 < T0 < 4.5          # the usual order: hydrogen turns molecular near 0.5-1, carbon near 2-4 magnitudes
def test_slab_surface_law():
    """Deep slab: the source function at the surface is sqrt(eps) B (exact for complete redistribution)."""
    z, S, F = slab.solve(3e4, 1e-3); assert S[0] == pytest.approx(np.sqrt(1e-3), rel=.05) and S[80] == pytest.approx(1, rel=.03)
def test_escape_probability_within_stated_error():
    for eps in (1e-1, 1e-3):
        for t, tol in ((.1, .02), (1., .05), (10., .09), (100., .13)): assert slab.approx(t, eps, slab.beta_lvg)[1] / slab.solve(t, eps)[2] == pytest.approx(1, abs=tol)
def test_clump_average_of_power_laws_is_exact():
    """<n^p> of a lognormal = nbar^p exp(p (p - 1) s^2 / 2): the shift and weights used by the spread axis."""
    sg = 1.3; d = 1.5 * sg ** 2 + sg * s.GH_X
    for p in (0., .5, 1., 2.): assert np.exp(sg ** 2) * (np.exp(d * (p - 2)) @ s.GH_W) == pytest.approx(np.exp(p * (p - 1) * sg ** 2 / 2), rel=1e-4)
def test_recommended_sheet():
    rng = np.random.default_rng(5); src = s.Source(); N = 3000; U, n, r = rng.uniform(-4.5, -1, N), rng.uniform(.5, 5.5, N), rng.uniform(0, 11, N); X, _ = s.exact(src, U, n, r, AB); a = s.Axes(25, 19, rows=np.linspace(0, 12, 8)); L = s.library(src, a, AB)
    for k in ("narrow", "sdss"): W = bd.matrix(bd.SETS[k], so.UM); d = s.delta_e(X @ W.T, s.read(L @ W.T, (a.rows, a.u, a.v), (r, U, n), "sqrt", True)); assert np.percentile(d, 95) < 1.6
def test_redshift_moves_the_line():
    assert bd.weight("nb.ha", .65628) > 0 and bd.weight("nb.ha", .65628, z=.02) == 0 and bd.weight("sdss.i", .65628, z=.1) > 0 and bd.weight("sdss.r", .65628, v_kms=300.) > 0
def test_small_scene_table_against_exact():
    import scene
    r = scene.run(160, 3, both=True); a, b_ = r["I"][True].astype(float), r["I"][False].astype(float)
    for k in range(a.shape[2]): on = a[..., k] > .02 * a[..., k].max(); assert np.percentile(np.abs(b_[..., k] / a[..., k] - 1)[on], 95) < .08; assert abs(b_[..., k].sum() / a[..., k].sum() - 1) < .03
def test_scene_spends_no_more_light_than_the_star_has():
    import scene as S
    W, H = 200, 112; px = 2.4 / W; xs, ys = .4, .27; L, q = S.gas(.05, W, H, px, xs, ys, 5); F = S.plane(.05, L, q, px, xs, ys, 400, 180, px).astype(float); left = F[1]; assert left.max() <= 1
    for t in range(0, 400, 37): on = left[t] > 0; v = left[t][on]; assert np.all(np.diff(v) <= 1e-6)
