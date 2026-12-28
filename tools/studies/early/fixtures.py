"""Numbers of the old programs for tests/unit/kinds/cosmos/early-universe/sky.test.ts.

usage: python3 tools/studies/early/fixtures.py <folder of the old branches' photoreal/tools/studies/objects>   -> tests/fixtures/early.json
The folder holds cmb/ of cloud/cmb 517aead3a and early-universe/ of cloud/early-universe 37cd9cbd2."""
import json
import os
import subprocess
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "../../../tests/fixtures/early.json")
r = lambda a: [float("%.9g" % v) for v in np.ravel(a)]


def light(old):
    sys.path.insert(0, old + "/cmb")
    import background as bg
    import cluster as cl
    import field as f
    import layer as L
    import sheets as sh
    import sky
    rng = np.random.default_rng(3)
    D = np.array([1, .3, .2]) / np.sqrt(1.13) + rng.normal(size=(12, 3)) * .03
    D /= np.linalg.norm(D, axis=1)[:, None]
    o = dict(noise=r(f.white_noise(np.array([-3, 5, 7], np.int64), np.array([2, 2, 2], np.int64), 4, 7)), ways=r(D),
             T=r(sky.temperature(D, 3, bottom=3)), E=r(sky.psi_e(D, 1)), L=r(sky.lens_potential(D, 1)))
    b = L.bake((1, .3, .2), (24, 16), 8, 40, [0, 1, 2, 3, 4])
    o["bake"] = dict(half=[24, 16], du=8, dr=40, bands=5, shape=list(b["v"].shape), v=r(b["v"]))
    d = float(bg.chi(.3)) / 1.3
    a = np.radians((np.arange(960) - 480 + .5) / 960 * 32 / 60)
    z, m = .3, (1.1e15, 3.2e14)
    R, P = [cl.r500(v, z) for v in m], [cl.p500(v, z) for v in m]
    C = np.array([[-0.10, .03, 0, R[0], P[0], .8, .35, .002], [.62, .26, .1, R[1], P[1] * 1.3, .7, .4, -.0075]])
    X, Y = np.meshgrid(a[400:760:40], -a[[460]])
    o["cluster"] = dict(row=460 - 210, cols=list(range(400, 760, 40)), v=r(cl._march(X * d, Y * d, C, np.array([.30, .13, .92, .39, .62, 2.6]), 11, 110, 3.6)))
    g = np.random.default_rng(5).normal(size=(9, 11))
    q, u = sh.polarise(g, .01)
    o["spin"] = dict(psi=r(g), q=r(q), u=r(u))
    o["scale"] = [[v, *r(sh.scale(np.array([v]), 330))] for v in (-400., -200., -30., 0., 75., 260., 330.)]
    o["sz"] = [[g, float(cl.sz_shape(g))] for g in (1., 30., 150., 217.5, 353.)]
    o["patch"] = r(sh.patch_dirs((1, .3, .2), 960, 540, 16.)[0][[0, 200, 539], [0, 700, 959]])
    # eight points of the whole sky before the matter in front bends it: the shared field, and the rest at random
    import sphere as sp
    G = sp.Grid(1536)
    ways = G.directions()[760:762, 1000:1004].reshape(-1, 3)
    G.mu, G.w, G.nlat = G.mu[760:762], G.w[760:762], 2
    o["sky"] = dict(row=760, col=1000, v=r(sky.temperature(ways, 5).reshape(2, 4) + sp.synthesise(sky.random_rest(5, 1535, 7)[0], G)[:, 1000:1004]))
    key = np.array([13880, 9000, 5000, 3000, 1500, 700, 330, 150, 60, 10, -25, -55.0])
    s = np.interp(np.linspace(0, 11, 264), np.arange(12), np.arcsinh(key / 60))
    s = np.convolve(np.pad(s, 12, mode="edge"), np.hanning(25) / np.hanning(25).sum(), "valid")
    o["approach"] = r((np.sinh(s) * 60)[::33])
    o["z"] = [[c, float(bg.z_at_chi(c))] for c in (0., 1000., 9000., 13000., 13880., 13990.)]
    return o


def web(old):
    sys.path.insert(0, old + "/early-universe")
    import cosmology as co
    import film
    import flight
    import gas
    import glow_view as gl
    import light as li
    import web_view as wv
    x, n = flight.path()
    c = [229.22928322208764, 34.82602050898616, 24.7921149067872]
    b = gl.block(np.array(c), 2.0, 12, 11.0, N=24, sub=2)
    fr = gl._fronts(b, np.array([.5] * 3), np.zeros(5), np.array([.25, 16.]), 5, .0004, 5e23, 1e52, 1e15, 3., 128, 256, np.array([0, 0, 1.]), 1.)
    d = 1.5 * np.sin(np.arange(12 * 10 * 9) * 1.7).reshape(12, 10, 9)
    M = np.array([3e11, 1e13, 5e14])
    lam = np.linspace(.3, .9, 400)
    return dict(flight=dict(lit=int(n), frames=len(x), x=r(x[::61])), block=r(b), fronts=dict(row=60, v=r(fr[60, ::16])), cleared=r(gas.bubble_growth(d, 2.0)),
                edge=r(co.r200(M, 2.) * 3), heat=r(co.t_virial(M, 2.) / 1e6), look=r(wv.look(np.array([8., 52, 33]), [60, 52, 31])), rgb=r(film.to_rgb(lam, lam**2, .1)))


if __name__ == "__main__":
    if sys.argv[1] in ("light", "web"):
        print("\n@@" + json.dumps(globals()[sys.argv[1]](sys.argv[2])))
    else:
        # both old programs have modules of the same names: each runs alone
        a = [json.loads(subprocess.run([sys.executable, __file__, k, os.path.abspath(sys.argv[1])], capture_output=True, text=True, check=True).stdout.split("@@")[1]) for k in ("light", "web")]
        json.dump(dict(light=a[0], web=a[1]), open(OUT, "w"))
        print(os.path.getsize(OUT), "bytes")
