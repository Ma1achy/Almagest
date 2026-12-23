"""Puts the scenes of scenes.ts together, with the one path from a home galaxy to first light: src/universe/scenes.json.
usage: join.py OUT.json SCENE.json..."""
import json
import sys
import numpy as np

order = "group field cluster compact-group merger wall void z2 z8 dark-ages first-light".split()
got = {s["name"]: s for s in (json.load(open(f)) for f in sys.argv[2:])}
rows = [got[n] for n in order]
home = got["group"]
# the same line as film.ts: out along one direction, distance growing by one factor in equal times, then the gap to the wall
# closing the same way; the clock stopped at home
w = np.array([0.48, 0.62, 0.62])
w /= np.linalg.norm(w)
side = np.cross(w, [0, 0, 1])
side /= np.linalg.norm(side)
up = np.cross(side, w)
start = np.array(home["homePlace"]["cell"], float) + np.array(home["homePlace"]["offset"]) / 1e6
keys = []
GROW, CLOSE = 12.1548, 4.28
TURN = GROW / (GROW + CLOSE * 4380 / 9500)
for t in np.linspace(0, 1, 17):
    r = 0.05 * np.exp(GROW * t / TURN) if t < TURN else 13880 - 4380 * np.exp(-9500 / 4380 * GROW * (t - TURN) / TURN)
    p = start + w * (r - 0.17) + side * 0.035
    c = np.round(p)
    keys.append(dict(t=round(float(t), 4), distance=round(float(r), 4), place=dict(cell=[int(v) for v in c], offset=[round(float(v), 1) for v in (p - c) * 1e6])))
rows.append(dict(name="path", what="One unbroken way from beside a home galaxy to the wall of first light: distance grows by one factor in equal times, then the gap to the wall shrinks the same way", at=home["at"],
                 camera=dict(place=keys[0]["place"], look=w.tolist(), up=up.tolist()), fov=65, clock=dict(etaNow=home["clock"]["etaNow"], s=1, origin=home["homePlace"]), numbers=dict(from_=0.05, to=13820), keys=keys))
json.dump(rows, open(sys.argv[1], "w"), indent=1)
print(len(rows), "scenes")
