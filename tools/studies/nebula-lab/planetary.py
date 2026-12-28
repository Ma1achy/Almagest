"""Numbers of the old pictures of planetary nebulae that only a whole picture gives: python3 tools/studies/nebula-lab/planetary.py WORKDIR SEED ...
Runs tools/studies/planetary/pn.cpp (unchanged but for one line that prints its `skin`) at 300 pixels on a 256 x 128 grid and writes them, with those already
there, to src/engine/render/nebulae/planetary/map.json. About ten seconds a nebula."""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1]; os.makedirs(out, exist_ok=True); exe = os.path.join(out, "pn-skin"); to = os.path.join(here, "../../../src/engine/render/nebulae/planetary/map.json")
text = open(os.path.join(here, "../planetary/pn.cpp")).read(); mark = "skin = *mid; }"; assert text.count(mark) == 1
open(exe + ".cpp", "w").write(text.replace(mark, mark + ' fprintf(stderr, "%.6g\\n", skin);')); subprocess.run(["g++", "-O3", "-march=native", "-fopenmp", "-o", exe, exe + ".cpp"], check=True)
R = lambda x: float("%.5g" % x)
def one(seed):
    f = f"{out}/skin{seed}.f32"; r = subprocess.run([exe, str(seed), f, "300", "256", "128"], check=True, capture_output=True, text=True, env={**os.environ, "OMP_NUM_THREADS": "1"})
    m = json.load(open(f + ".json")); a = np.fromfile(f, np.float32).reshape(-1, 5).astype(float); px = 2 * m["half"] / 300; y = np.sort(a @ [1, 1, 4.47, 1, 1])[::-1]
    return str(seed), dict(kind=m["kind"], half=m["half"], skin=R(float(r.stderr)), hydrogen=R(a[:, 2].sum() * px * px), level=R(y[int(.015 * y.size)]))
have = json.load(open(to)) if os.path.exists(to) else {}
with ThreadPoolExecutor(4) as ex: have.update(ex.map(one, map(int, sys.argv[2:])))
json.dump(dict(sorted(have.items(), key=lambda x: int(x[0]))), open(to, "w"), indent=0)
