"""Run the marcher for every object of the sheets. python3 shoot.py OUTDIR MARCH [size]"""
import subprocess, sys, os
from multiprocessing import Pool
import numpy as np
from tables import *
from yields import dying
OLD = lambda: {**{e: SOLAR[e] for e in ("H", "He", "C", "N", "O", "Ne", "Mg", "Si", "S", "Ar", "Fe")}}         # what the engine uses inside a nebula today: the gas around it
def job(a):
    name, kind, W, out, march = a; steps = 260
    if kind in ("cc", "ia"):
        spec = {"cassiopeia": ("cc", 18, 2.3, 2.1, 340, "IIb", 11), "old_cc": ("cc", 20, 1.2, .6, 2500, "Ib", 23), "tycho": ("ia", 0, 1.2, .35, 430, "chandra", 5), "old_ia": ("ia", 0, 1.2, .6, 2200, "chandra", 9), "young_ia": ("ia", 0, 1.2, .35, 60, "light", 31)}[name]; q = Remnant(*spec[:6])
        t, X = debris(q); tab = np.concatenate([t, np.zeros((len(t), 3))], 1); x = MIXING[kind]; Rr = max(q.Rr / q.Rb, .12); np.savez(f"{out}/{name}.npz", X=X, m=np.linspace(0, 1, len(t)), Rr=Rr, Rb=q.Rb, shocked=q.shocked_mass(), swept=q.swept(), M=q.M)
        head = [0 if kind == "cc" else 1, W, spec[6], 0, 0, min(Rr, .80), q.shocked_mass(), x["plume"], x["jets"], .22 if kind == "cc" else .10, steps, 1, 0, 0, 1, 1, 1, -1, -1, -1, 0]
    else:
        m, Ts, a_, b_, Q, kn, halo, tilt, seed = {"carbon": (3., 1.05e5, .62, .8, .95, .22, .06, .45, 3), "nitrogen": (6., 1.7e5, .97, 1.1, .85, .12, .03, .30, 8)}[name.split("-")[0]]
        ab = OLD() if name.endswith("before") else dying(m); ab = {e: v * (im.DEPLETE.get(e, 1) if e not in ("C", "O", "S") else .8) for e, v in ab.items() if e in NET}
        t, _ = shells(ab, Ts); tab = np.concatenate([t, np.zeros((len(t), 1))], 1); head = [2, W, seed, 0, 0, a_, b_, Q, kn, 0, steps, 1, halo, tilt]
    p = f"{out}/{name}.job"; write(p, head, tab); subprocess.run([march, p, f"{out}/{name}.f32"], check=True, env={**os.environ, "OMP_NUM_THREADS": "4"}); return name
JOBS = [("cassiopeia", "cc"), ("old_cc", "cc"), ("tycho", "ia"), ("old_ia", "ia"), ("carbon-before", "pn"), ("carbon-after", "pn"), ("nitrogen-before", "pn"), ("nitrogen-after", "pn")]
if __name__ == "__main__":
    out, march, W = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 400; only = sys.argv[4].split(",") if len(sys.argv) > 4 else None
    for n, k in JOBS:
        if not only or n in only: print(job((n, k, W, out, march)), flush=True)
