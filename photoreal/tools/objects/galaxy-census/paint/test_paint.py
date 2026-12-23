"""python3 -m pytest paint/test_paint.py: a dot and a disc are the same galaxy."""
import numpy as np
import draw  # sets the path to census
import census


def some(z, M, n=6, **k):
    return draw.rows(census.record(np.arange(1, n + 1, dtype=np.uint64) * np.uint64(0x9E3779B97F4A7C15), M, z, past=True, **k))


def test_same_from_python_in_any_order():
    ids = np.arange(1, 60, dtype=np.uint64) * np.uint64(0x9E3779B97F4A7C15); a, b = census.record(ids, 1e12, 1.), census.record(ids[::-1], 1e12, 1.)
    assert all(np.array_equal(a[k], b[k][::-1], equal_nan=True) for k in a)


def test_light_and_colour_hold_from_dot_to_disc():
    for g in (some(0., 1.5e12)[1], some(1.8, 8e11)[2]):
        tot = []
        for px in (g["radius"] / 2.5, g["radius"] / 12):
            t, _, s = draw.render(g, px, half=s["box"] if (s := draw.setup(g)) else None, incl=50, ss=2, steps=120); tot.append(t.sum((0, 1)) * px**2)
        assert np.abs(tot[0] / tot[1] - 1).max() < .06, tot


def test_no_light_is_lost_without_dust():
    g = dict(some(0., 1.2e12)[3]); g["dust"] = 1e-6
    s = draw.setup(g); px = g["radius"] / 8; t, _, _ = draw.render(g, px, half=s["box"], incl=40, ss=2, steps=140)
    vol = draw.volumes(s["p"], s["c"], s["seed"], 72, s["box"], s["zmax"])
    want = (s["E"] * vol[:5, None]).sum(0) + s["young"] + s["knot"]
    assert np.abs(t.sum((0, 1)) * px**2 / want - 1).max() < .08
