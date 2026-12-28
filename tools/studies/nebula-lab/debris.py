"""The studied remnants by element as the engine reads them: python3 tools/studies/nebula-lab/debris.py WORKDIR
Runs the old program of tools/objects/elements (tables.py, then march.cpp at 400 pixels) and writes src/engine/render/nebulae/debris/map.json: the head of
its job, its table, and the level of each channel in its picture. g++ and numpy are needed; about a minute."""
import json, os, subprocess, sys
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); old = os.path.join(here, "../objects/elements"); sys.path.insert(0, old)
out = sys.argv[1]; os.makedirs(out, exist_ok=True); march = os.path.join(out, "march")
if not os.path.exists(march): subprocess.run(["g++", "-O3", "-march=native", "-ffast-math", "-fopenmp", "-o", march, os.path.join(old, "march.cpp")], check=True)
import shoot
R = lambda a: [float("%.5g" % x) for x in np.asarray(a).ravel()]
res = {}
for name, kind in shoot.JOBS[:4]:
    if not os.path.exists(f"{out}/{name}.f32"): shoot.job((name, kind, 400, out, march))
    raw = np.fromfile(f"{out}/{name}.job", np.float32); H, T = raw[:24], raw[24:].reshape(int(raw[4]), int(raw[3]))
    im = np.fromfile(f"{out}/{name}.f32", np.float32).reshape(-1, 17); z = np.load(f"{out}/{name}.npz")
    res[name] = dict(kind=int(H[0]), seed=int(H[2]), head=R(H[5:10]), steps=int(H[10]), how=R(H[14:21]), rows=T.shape[0], table=R(T[:, :14]),
      level=R([np.quantile(im[:, c], .99 if c in (7, 8, 16) else .985) for c in range(17)]), radiusPc=round(float(z["Rb"]), 3))
json.dump(res, open(os.path.join(here, "../../../src/engine/render/nebulae/debris/map.json"), "w"), separators=(",", ":"))
