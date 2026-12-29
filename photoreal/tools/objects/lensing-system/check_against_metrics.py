"""Cross-check with the separate tracer on cloud/metrics (different coordinates, equations and integrator).
    git archive origin/cloud/metrics photoreal/tools/objects/metrics | tar -x -C <folder>     (from the repository root)
    python3 check_against_metrics.py <folder>/photoreal/tools/objects/metrics
"""
import math, os, sys
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [sys.argv[1]]; sys.path.append(here)
import trace as Tr, spacetimes as Sp
import metrics as K


def main():
    rng = np.random.default_rng(2)
    for a in (0.0, 0.9, 0.99):
        m = Sp.kerr(a); r, th = 30.0, 1.1; x = Tr.place(m, r, th)
        D = rng.normal(size=(300, 3)) * [0, .25, .25] + [-1, 0, 0]; D /= np.linalg.norm(D, axis=1)[:, None]
        R = Tr.trace(m, Tr.launch(m, x, D, frame='zamo'), tol=1e-10, sky=1e7)
        n, t, f = np.array([math.sin(th), 0, math.cos(th)]), np.array([math.cos(th), 0, -math.sin(th)]), np.array([0, 1.0, 0])
        o = [K.kerr_ray(n * r, d[0] * n + d[1] * t + d[2] * f, -a, 40, 1e7, 1, 1e-13, 4000) for d in D]
        same = np.mean([(q[0] == 1) == (s == 1) for q, s in zip(o, R.status)])
        e = [np.linalg.norm(q[2] - v) for q, s, v in zip(o, R.status, R.dir) if q[0] == 0 and s == 0]
        print('Kerr a = %.2f: same fate %.3f, %d escaping rays, largest difference %.1e rad' % (a, same, len(e), max(e)))
    H = np.array([[0, -6, 0, .6], [0, 6, 0, .4]]); x = np.array([60.0, 0, 0])
    D = np.array([[-1, b, c] for b in np.linspace(-.3, .3, 9) for c in (-.1, .05)]); D /= np.linalg.norm(D, axis=1)[:, None]
    for name, make, law in (('charged', Sp.majumdar_papapetrou, 1), ('uncharged', Sp.weak, 0)):
        m = make([list(h) for h in H]); R = Tr.trace(m, Tr.launch(m, x, D), tol=1e-10, sky=1e6)
        o = [K.medium_ray(x, np.array([d[0], d[2], -d[1]]), H, law, np.zeros((1, 2)), np.zeros((0, 5)), .005, np.zeros(3), 1e6, 1e18, 400000) for d in D]
        e = [np.linalg.norm(q[2] - v) for q, s, v in zip(o, R.status, R.dir) if q[0] == 0 and s == 0]
        print('Two %s holes: same fate %s, largest difference %.1e rad' % (name, all((q[0] == 1) == (s == 1) for q, s in zip(o, R.status)), max(e)))


if __name__ == '__main__': main()
