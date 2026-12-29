"""Light and size of every draw against real galaxies, as planned and after its distance was moved to match the light.

sizes.py CORPUS.parquet CATALOGUE.parquet ROUND_DIR
Moving a galaxy changes light and size together, so what is left in size at equal light is a fault of the model:
its light for its size, never something to tune away here. Two comparisons:
- with the real galaxy whose light and seeing the draw took. Which one it took is chance, so single ratios scatter;
  the middle of many counts;
- with real galaxies of the same luminosity and the same half of the bulge-to-disc order (concentration), in kpc.
Both sides through measure.py, blur and noise included."""

import glob
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from astropy.cosmology import FlatLambdaCDM

COSMOS = FlatLambdaCDM(70, 0.3)


def table(folder):
    f = sorted(glob.glob(f"{folder}/part*.csv"))
    d = pd.concat([pd.read_csv(x, dtype={"id": str}, low_memory=False) for x in f])
    return d[d.flag < 4].drop_duplicates("id").set_index("id")[["mag_r", "rhalf_circ", "concentration"]]


def intrinsic(d, z):
    """Luminosity (without the shift of the band, alike on both sides) and half-light radius in kpc."""
    return d.mag_r - COSMOS.distmod(z).value, d.rhalf_circ * 0.396 / 206265 * COSMOS.angular_diameter_distance(z).value * 1000


def at_equal_light(M, logr, c, RM, Rr, Rc, k=40):
    """log size against the k real galaxies nearest in luminosity and concentration, in units of their spread too."""
    if not np.isfinite([M, logr, c]).all():
        return np.nan, np.nan
    near = np.argsort(((RM - M) / 0.3) ** 2 + ((Rc - c) / 0.25) ** 2)[:k]
    if abs(np.median(RM[near]) - M) > 0.3:  # no real ones as bright or faint
        return np.nan, np.nan
    q = np.percentile(Rr[near], [16, 50, 84])
    return logr - q[1], (logr - q[1]) / ((q[2] - q[0]) / 2)


def main(corpus, catalogue, folder):
    O = Path(folder)
    c = pd.read_parquet(catalogue, columns=["object_id", "specz", "part"])
    c["id"] = c.object_id.astype(str)
    real = pd.read_parquet(corpus)
    real["id"] = real[("object_id" if "object_id" in real else "id")].astype(str)
    real = real.drop(columns=["specz", "part"], errors="ignore").merge(c[["id", "specz", "part"]], on="id").set_index("id")
    real = real[(real.part == "fit") & (real.flag < 2)]  # the final part stays out of every comparison
    draws = [json.load(open(f)) for p in ("plan", "bright") for f in sorted(glob.glob(f"{O}/{p}/*.json"))]
    draws = pd.DataFrame([{k: d.get(k) for k in ("id", "preset", "like", "plannedZ", "redshiftZ", "off")} | {"with": bool(d["params"].get("arms")), "bulge": d["params"].get("bulge", 0), "hit": bool(d["params"].get("mergerActive"))} for d in draws]).set_index("id")
    draws["kind"] = np.where(draws.hit, "collision", np.where(draws["with"], "with arms", np.where(draws.bulge > 0.7, "elliptical", "disc without arms")))
    stand = real.loc[draws.like]
    out = draws[["preset", "kind", "like", "plannedZ", "redshiftZ", "off"]].copy()
    out["moved"] = out.redshiftZ / out.plannedZ
    r = real[(real.specz > 0.005) & (real.rhalf_circ > 0) & real.concentration.notna()]
    RM, Rk = intrinsic(r, r.specz.to_numpy())
    RM, Rl, Rc = RM.to_numpy(), np.log10(Rk.to_numpy()), r.concentration.to_numpy()
    for when, where, z in (("planned", "shape_planned", "plannedZ"), ("moved", "shape", "redshiftZ")):
        d = table(O / where).reindex(draws.index)
        out[f"mag_{when}"] = d.mag_r - stand.mag_r.to_numpy()
        out[f"size_{when}"] = d.rhalf_circ / stand.rhalf_circ.to_numpy()
        # Mean surface brightness inside the half-light radius: positive is fainter than the real one.
        out[f"bright_{when}"] = out[f"mag_{when}"] + 5 * np.log10(out[f"size_{when}"])
        M, k = intrinsic(d, draws[z].to_numpy())
        rest = [at_equal_light(*x, RM, Rl, Rc) for x in zip(M, np.log10(k), d.concentration)]
        out[f"kpc_{when}"], out[f"kpc_spreads_{when}"] = [10 ** x[0] for x in rest], [x[1] for x in rest]
    out.to_csv(O / "sizes.csv")
    show = ["moved", "off", "mag_planned", "size_planned", "mag_moved", "size_moved", "bright_moved", "kpc_moved", "kpc_spreads_moved"]
    t = out.groupby("kind")[show]
    print("middle of each kind; size: half-light radius over that of its real galaxy; kpc: over that of real ones of its luminosity, and in units of their spread")
    print(t.median().assign(n=t.size()).round(2).to_string())
    print("furthest moved\n", out.assign(far=np.abs(np.log(out.moved))).sort_values("far", ascending=False).head(8)[["preset", "moved", "size_planned", "size_moved", "kpc_moved"]].round(2).to_string())


if __name__ == "__main__":
    main(*sys.argv[1:])
