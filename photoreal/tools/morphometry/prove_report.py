"""Table of what the rig gives back for known discs. prove_report.py OUT.csv PART.csv..."""

import sys
import warnings

import numpy as np
import pandas as pd
from scipy.stats import spearmanr

PAIRS = [("in_lop", "A1_outer"), ("in_arm", "arm_strength"), ("in_arm", "contrast"), ("in_unequal", "arm_unequal"), ("in_bar", "bar"), ("in_bar", "bar_a2"),
         ("in_clump", "clump_fine"), ("in_clump", "clump_mid"), ("in_clump", "smoothness"), ("in_bulge", "concentration"), ("in_pitch", "pitch"), ("in_q", "ellipticity_asymmetry")]
KEEP = ["asymmetry", "shape_asymmetry", "A1_outer", "concentration", "gini", "m20", "smoothness", "clump_fine", "clump_mid", "clump_coarse", "gr_all", "gr_step", "edge", "arm_strength", "contrast", "bar_a2", "bar"]


def main(out, *parts):
    warnings.simplefilter("ignore")
    d = pd.concat([pd.read_csv(p).assign(part=i) for i, p in enumerate(parts)]).copy()
    d["key"] = d.part.astype(str) + "-" + d.disc.astype(str)
    d = d[d.flag < 2]
    sharp = d[d.condition == "sharp"].set_index("key")
    rows = []
    for c, g in d.groupby("condition", sort=False):
        g = g.set_index("key")
        for a, b in PAIRS:
            s = g
            if b in ("pitch", "arm_unequal"):
                s = g[(g.in_arm > 0.25) & (g.arm_number == g.in_arms)]
            x, y = s[a], s[b]
            ok = x.notna() & y.notna()
            x, y = x[ok], y[ok]
            k = np.polyfit(x, y, 1)
            rows.append(dict(condition=c, test=f"{b} against known {a[3:]}", n=len(x), slope=k[0], at_zero=k[1], scatter=np.std(y - np.polyval(k, x)), rank=spearmanr(x, y)[0]))
        s = g[g.in_arm > 0.25]
        rows.append(dict(condition=c, test="arm number right (arm .25 or more)", n=len(s), slope=(s.arm_number == s.in_arms).mean()))
        s = g[(g.in_bar > 0.5)]
        rows.append(dict(condition=c, test="bar length found (true .45)", n=len(s), slope=s.bar_len.median(), scatter=(s.bar_len.quantile(0.84) - s.bar_len.quantile(0.16)) / 2))
        if c != "sharp":
            for m in KEEP:
                j = g[[m]].join(sharp[[m]].rename(columns={m: m + "_true"})).dropna()
                e = j[m] - j[m + "_true"]
                sd = j[m + "_true"].std()
                rows.append(dict(condition=c, test=f"{m}: stamp less sharp, in units of the true spread", n=len(j), slope=e.median() / sd, scatter=(e.quantile(0.84) - e.quantile(0.16)) / 2 / sd, rank=spearmanr(j[m], j[m + "_true"])[0]))
    r = pd.DataFrame(rows)
    r.to_csv(out, index=False)
    pd.set_option("display.width", 200)
    print(d.groupby("condition").agg(n=("flag", "size"), rp=("rpetro_ellip", "median"), sn=("sn_per_pixel", "median"), mag=("mag_r", "median")).round(2).to_string())
    print(r.round(2).to_string(index=False))


if __name__ == "__main__":
    main(*sys.argv[1:])
