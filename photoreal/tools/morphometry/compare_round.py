"""Join shapes, votes and drawing parameters of a round, compare with the real side, make the sheets.

compare_round.py REAL.parquet ROUND_DIR"""

import glob
import json
import subprocess
import sys
import os
from pathlib import Path

import numpy as np
import pandas as pd
import torch

from cloud import distance
from targets import MEASURES, gaps, ready
from votes import TREE, Heads, predict

G = Path(os.environ['LAB'] + "/tmp/galaxy-fit")


def heads():
    c = torch.load(G / "tables/votes_ep6.pt", weights_only=False)
    m = Heads(c["dim"], c["hidden"])
    m.load_state_dict(c["state"])
    return m


def votes(x):
    """Vote shares p_aNN, the width of their distribution s_tNN, and whether the stamp looks like a voted galaxy at all."""
    out = {}
    for q, (p, s) in predict(heads(), x).items():
        for j, name in enumerate(TREE[q]):
            out["p_" + name[:3]] = p[:, j]
        out["s_" + q] = s
    c = np.load(G / "tables/cloud_ep6.npz")
    out["cloud"] = distance(c, x) / c["limit"]  # above 1: outside
    return pd.DataFrame(out)


def embeddings(folder):
    e = [np.load(f) for one in str(folder).split(",") for f in sorted(glob.glob(f"{one}/*.npz"))]
    return np.concatenate([a["ids"] for a in e]).astype(str), np.concatenate([a["x"] for a in e])


def join(shape_dir, emb_dir):
    d = pd.concat([pd.read_csv(f, dtype={"id": str}, low_memory=False) for one in str(shape_dir).split(",") for f in sorted(glob.glob(f"{one}/part*.csv"))], ignore_index=True)
    ids, x = embeddings(emb_dir)
    v = votes(x)
    v["id"] = ids
    return d.merge(v, on="id", validate="one_to_one"), dict(zip(ids, x))


if __name__ == "__main__":
    real, O = ready(pd.read_parquet(sys.argv[1])), Path(sys.argv[2])
    real_all = real
    real = real[real.unseen]  # the readout never learned from these; it never saw a drawn one either
    d, _ = join(O / "shape", O / "emb")
    plan = pd.DataFrame([json.loads(l) for f in ("plan", "bright") if (O / f"{f}.jsonl").exists() for l in open(O / f"{f}.jsonl")])
    par = pd.json_normalize(plan.params).add_prefix("d_").select_dtypes(["number", "bool"]).astype(float)
    d = d.merge(pd.concat([plan[["id", "preset", "redshiftZ", "fwhm", "target"]], par], axis=1), on="id")
    d["path"] = [str(O / "shape" / f"{i}.npy") for i in d.id]
    d["tier"] = np.where(d.id.str.startswith("515-"), "bright", "usual")
    d.to_parquet(O / "drawn.parquet")
    # First of all: votes of a drawn galaxy that looks like no voted one mean nothing.
    kind = np.where(d.get("d_mergerActive", 0) > 0, "collision", np.where(d.d_arms > 0, "with arms", np.where(d.d_bulge > 0.7, "elliptical", "disc without arms")))
    out = d.assign(kind=kind, outside=d.cloud > 1).groupby(["tier", "kind"]).agg(n=("outside", "size"), outside=("outside", "mean"), cloud=("cloud", "median"))
    out.to_csv(O / "outside.csv")
    print("outside the voted cloud (1 % of voted galaxies are)\n", out.round(2).to_string(), "\nreal, never seen by the readout:", round((real.cloud > 1).mean(), 3))
    d.groupby("preset").cloud.agg(["size", "median", lambda c: (c > 1).mean()]).round(2).to_csv(O / "outside_presets.csv")
    bright = lambda t: t[(t.rpetro_circ >= 35) & (t.sn_per_pixel >= 4) & (t.ellipticity_asymmetry < 0.6)]
    calm = ready(d)
    calm = calm[calm.get("d_mergerActive", pd.Series(0.0, calm.index)).fillna(0) == 0]
    for name, side in (("all", ready(d[d.tier == "usual"])), ("calm", calm[calm.tier == "usual"]), ("bright", bright(calm))):
        try:
            g, R, D = gaps(bright(real_all) if name == "bright" else real, side)
        except ValueError as e:
            print(name, "too few to compare:", e)
            continue
        g.to_csv(O / f"gaps_{name}.csv", index=False)
        R.to_parquet(O / f"match_real_{name}.parquet")
        D.to_parquet(O / f"match_drawn_{name}.parquet")
        t = g[g.type == "all"].sort_values("distance", ascending=False)
        print(name, "matched", len(R), "\n", t[["measure", "real", "drawn", "shift", "shift_err", "distance", "distance_real_halves", "width"]].head(14).round(2).to_string(index=False))
        subprocess.run([sys.executable, str(Path(__file__).with_name("sheet.py")), str(O / f"match_real_{name}.parquet"), str(O / f"match_drawn_{name}.parquet"), str(O / f"sheet_{name}.png")], check=False)
