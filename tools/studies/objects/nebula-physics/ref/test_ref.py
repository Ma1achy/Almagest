"""python test_ref.py : the laws and the net against the runs' numbers and against known limits."""
import numpy as np, sys, os; H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, H + '/..']
import laws as L, net
def near(a, b, tol): assert abs(a / b - 1) < tol, (a, b)
def test_fingers():
    for a, want in ((5., .228), (6., .191), (13., .284), (41., .341), (156., .346)): near(L.finger_length(a), want, .3)
    assert L.finger_length(1) == 0
def test_elongation():
    for g, want in ((.5, 1.3), (.2, 2.0), (.05, 5.1), (.01, 8.6)): near(L.elongation(g), want, .32)
    near(L.surface(1., .05, 1.), L.elongation(.05), 1e-6); near(L.surface(0., .05, 1.), 1, 1e-6)
def test_density_power():
    for a, want in ((.25, .174), (.71, .274), (1.3, .33), (2., .317)): near(L.density_power(a), want, .16)
def test_bright_order():      # early the dense side shines, late the thin side (snr runs: correlation +0.95, then -0.75)
    n = np.exp(np.linspace(-1.5, 1.5, 21)); early, late = L.when_bright(n, .3), L.when_bright(n, 2.); assert np.corrcoef(np.log(n), early)[0, 1] > .5 and np.corrcoef(np.log(n), late)[0, 1] < -.5
def test_wind_stage():
    for x, spread, clumped, holes in ((.25, .024, .21, .12), (.36, .047, .26, .24), (.52, .123, .48, .37), (.73, .225, .58, .375), (.92, .408, .745, .57)): w = L.wind_stage(x); assert abs(w['spread'] - spread) < .08 and abs(w['clumped'] - clumped) < .14 and abs(w['holes'] - holes) < .16, (x, w)
def test_net_is_one_piece():
    from measure import network; from skimage.morphology import skeletonize
    r = np.random.default_rng(1); z0 = np.linspace(-.6, .6, 700); ph = np.linspace(0, 1.4, 700); z, p = np.meshgrid(z0, ph, indexing='ij'); s = np.sqrt(1 - z * z); d = np.stack([s * np.cos(p), s * np.sin(p), z], -1)
    for seed in (1, 2, 3): N = net.net(d, seed, count=130, split=5); m = network(skeletonize((N['wall'] < .02 * N['a'] * 2) | (N['swall'] < .02 * N['b'] * 2))); assert m['largest'] > .97, m
def test_net_repeats(): d = net.dirgrid(32); a, b = net.net(d, 5), net.net(d, 5); assert np.array_equal(a['tip'], b['tip'])
if __name__ == '__main__':
    bad = 0
    for k, f in list(globals().items()):
        if k.startswith('test_'):
            try: f(); print('ok  ', k)
            except AssertionError as e: bad += 1; print('FAIL', k, e)
    sys.exit(bad)
