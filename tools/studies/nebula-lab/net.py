"""The studied pulsar nebulae as the engine reads them: python3 tools/studies/nebula-lab/net.py WORKDIR
Writes the random draws of tools/studies/objects/nebula-physics/ref/net.py (numpy's generator, which nothing else has) to src/engine/render/study/net/map.json: seeds of
the big and the small cells, the owner of each small one, the bend's waves, heights; and the old pictures (500 pixels, float32, low then high ions) to WORKDIR."""
import json, os, sys
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(here, "../objects/nebula-physics", d) for d in ("ref", "sim")]
import net
from scipy.spatial import cKDTree
from view import frame
out = sys.argv[1]; os.makedirs(out, exist_ok=True); R = lambda a: [float("%.7g" % x) for x in np.asarray(a).ravel()]; res = {}; A, B, F = frame(5)
SEED, COUNT, SPLIT = 3, 130, 4                       # sheets.py, 'pwn'
for name, age in (("middle", .45), ("late", .8)):
    M, p = net.maps(SEED, 1800, count=COUNT, split=SPLIT, age=age); P = net.picture(M, p, 500, 1.45, A, B, F, np.array([0, 0, 1.]), 1.35, steps=900); P.astype(np.float32).tofile(f"{out}/net-{name}.f32")
    big = net.seeds(COUNT, SEED); small = net.seeds(COUNT * SPLIT, SEED + 1, .7); own = cKDTree(big).query(small)[1]; r = np.random.default_rng(SEED + 991); waves = []
    for m in range(6): k = r.standard_normal((3, 3)); k *= 5. * (1 + .5 * m) / np.linalg.norm(k, axis=1)[:, None]; waves.append(np.c_[k, 6.28 * r.random(3)])
    hh = np.random.default_rng(SEED + 5).random(COUNT) - .5; L = P.reshape(-1, 2).sum(1)
    res[name] = dict(count=COUNT, split=SPLIT, age=age, big=R(np.c_[big, hh]), small=R(np.c_[small, own]), waves=R(waves), right=R(A), up=R(B), view=R(F), half=1.45, stretch=1.35, level=R([np.percentile(L, 99.6)])[0])
json.dump(res, open(os.path.join(here, "../../../src/engine/render/study/net/map.json"), "w"), separators=(",", ":"))
