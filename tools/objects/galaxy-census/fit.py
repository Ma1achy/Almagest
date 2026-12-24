"""Fit the constants of LAW (galaxy.ts) to mass functions, quiet shares, the
main sequence and the cosmic rate, all epochs at once. The chance numbers are
held fixed, so the model is smooth in its constants and Gauss-Newton works.
python3 fit.py [rounds]  -> prints the constants to put in galaxy.ts."""
import json, pathlib, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.optimize import least_squares

here = pathlib.Path(__file__).parent
D = json.loads((here / "measurements.json").read_text())
MASS = D["massFunction"]["mass"]
ZS = [r["z"] for r in D["massFunction"]["all"]]
P = {  # start, lowest, highest, weak pull towards the start
    "m1": (11.55, 11.0, 12.2, .3), "m1z": (.55, -3, 4, .8), "m1y": (0., -4, 4, .8), "e0": (.28, .03, 2.5, .3), "ez": (.15, -1, 2, .5),
    "b0": (1.6, .5, 4, .6), "bz": (-.5, -5, 4, 1.), "by": (0., -5, 5, 1.), "early": (.3, 0, 1.2, .3), "icl": (.4, 0, .9, .25), "c0": (.8, .0, 2, .4), "cz": (.2, -2, 2, .6),
    "quiet": (12.2, 11.6, 13.2, .4), "quietZ": (.2, -.4, .8, .2), "quietSpread": (.4, .15, .9, .2), "quietGyr": (1., .3, 4, .8),
    "wait": (5., 1.5, 9, 1.5), "waitMass": (-.2, -.6, .4, .2)}
names = list(P)
W = [subprocess.Popen(["node", str(here / "fit-worker.mjs"), "600"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) for _ in range(4)]
free = list(range(4))

def model(x):
    k = free.pop()
    try:
        W[k].stdin.write(json.dumps({"law": dict(zip(names, map(float, x))), "zs": ZS, "mass": MASS}) + "\n"); W[k].stdin.flush()
        return json.loads(W[k].stdout.readline())
    finally:
        free.append(k)

def residual(x):
    m = model(x)
    r = []
    at = lambda row, key, mm: np.interp(mm, MASS, row[key])
    for row, d in zip(m, D["massFunction"]["all"]):
        # h70 -> 67.7: masses +0.029 dex, densities -0.044 dex; surveys differ by 0.1 dex, so no smaller error is believed
        for mm, p, e in zip(MASS, d["phi"], d["err"]):
            if p is not None: r.append((at(row, "phi", mm + .029) - p + .044) / max(e, .1))
    by = {row["z"]: row for row in m}
    for d in D["quietShare"]["rows"]:
        for mm, p, e in zip(D["quietShare"]["mass"], d["share"], d["err"]):
            if p is not None: r.append((at(by[d["z"]], "quiet", mm + .029) - p) / max(e, .03))
    for d in D["sequence"]["rows"]:
        for mm, p, e in zip(D["sequence"]["mass"], d["sfr"], d["err"]):
            r.append((at(by[d["z"]], "sfr", mm) - p) / e)
    c = D["cosmicRate"]
    for z, p, e in zip(c["z"], c["log"], c["err"]): r.append((by[z]["rate"] - p) / e)
    return np.clip(np.array(r), -8, 8)

lo, hi = (np.array([P[n][i] for n in names]) for i in (1, 2))
x0, pull = np.array([P[n][0] for n in names]), np.array([P[n][3] for n in names])
f = lambda x: np.concatenate([residual(x), (x - x0) / pull * .7])
def jac(x):
    h = np.where(x + .02 * (hi - lo) < hi, .02, -.02) * (hi - lo)
    pts = [x] + [x + h[i] * np.eye(len(x))[i] for i in range(len(x))]
    with ThreadPoolExecutor(4) as ex: y = list(ex.map(f, pts))
    return np.stack([(y[i + 1] - y[0]) / h[i] for i in range(len(x))], 1)

if __name__ == "__main__":
    if pathlib.Path(here / "fit.json").exists(): start = np.array([json.loads((here / "fit.json").read_text())["law"].get(n, P[n][0]) for n in names])
    else: start = x0
    s = least_squares(f, np.clip(start, lo + 1e-6, hi - 1e-6), jac, bounds=(lo, hi), loss="soft_l1", max_nfev=int(sys.argv[1]) if len(sys.argv) > 1 else 12, x_scale=pull, verbose=0)
    r = residual(s.x)
    law = {n: round(float(v), 4) for n, v in zip(names, s.x)}
    (here / "fit.json").write_text(json.dumps({"law": law, "chi2 per point": round(float((r**2).mean()), 2), "points": len(r)}, indent=1) + "\n")
    print(json.dumps(law), "rms in units of error", (r**2).mean()**.5, "of", len(r))
    for row, d in zip(model(s.x), D["massFunction"]["all"]):
        print("z", row["z"], "phi-data", [None if p is None else round(a - p, 2) for a, p in zip(row["phi"], d["phi"])], "\n   quiet", np.round(row["quiet"], 2), "sfr", np.round(row["sfr"], 2), "sat", np.round(row["sat"], 2), "rate %.2f stars %.2f" % (row["rate"], row["stars"]))
    for w in W: w.stdin.close()
