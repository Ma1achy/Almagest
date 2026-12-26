"""Do real galaxies fit in? Where each measured one stands among census galaxies of its own mass (percentile).
Values: src/makers/galaxy/real-galaxies.ts, and Bland-Hawthorn & Gerhard 2016 for the Milky Way. python3 real.py <folder with z0.05.f32>"""
import json, sys
import numpy as np
m = json.load(open(sys.argv[1] + "/z0.05.json")); a = np.fromfile(sys.argv[1] + "/z0.05.f32", "<f4").reshape(-1, len(m["columns"])).astype(float); c = {k: a[:, i] for i, k in enumerate(m["columns"])}
for name, M, sfr, rd, dust in (("Milky Way", 5e10, 1.65, 2.6, None), ("M31", 1.03e11, .4, 5.3, 5.4e7), ("M33", 4.8e9, .45, 1.8, None), ("LMC", 2.7e9, .2, 1.4, None), ("M51", 4.6e10, 3.6, 3.0, None), ("M106", 5.7e10, 1.0, 3.2, 7.5e7)):
    s = (np.abs(np.log10(c["stars"] / M)) < .12) & (c["sfr"] / c["stars"] > 2e-12) & (c["bulge"] < .7); w = c["weight"][s]
    p = lambda k, v: None if v is None else round(100 * float((w * (c[k][s] < v)).sum() / w.sum()))
    print(f"{name:10} star formation {p('sfr', sfr)}%  disc length {p('discScale', rd)}%  dust {p('dust', dust)}%  of {s.sum()}")
