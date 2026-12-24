"""Why bar strength comes back or not: sharp known discs, all with a bar of any strength, measured with the tilt
taken from the picture and with the true one, with and without arms, knots and one-sided light.

bars.py measure SKIES.npy OUT.csv COUNT SEED     bars.py say OUT.csv[,OUT.csv]"""

import sys
import time
import warnings
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

from prove import CONDITIONS, disc
from shape import background, shapes
from stamp import observe


def one(job):
    from measure import central, measure

    skies, seed, i = job
    sky, rows = np.load(skies, mmap_mode="r"), []
    for name in ("sharp", "big"):
        mag, rp, fwhm = CONDITIONS[name]
        for extras in (False, True):
            rng = np.random.default_rng([seed, i])
            given = dict(bar=float(rng.uniform(0, 1))) | ({} if extras else dict(arm=0, clump=0, lop=0))
            scene, t = disc(rng, rp, mag, given)
            back = rng.normal(0, 0.0008, (3, 256, 256)) if name == "sharp" else sky[rng.integers(len(sky))]
            row = dict(disc=f"{seed}-{i}", condition=name, extras=extras, **{"in_" + k: v for k, v in t.items()})
            try:
                with warnings.catch_warnings(), np.errstate(all="ignore"):
                    warnings.simplefilter("ignore")
                    img, noise = background(observe(scene, fwhm, back, rng))
                    seg, label = central(img[1], noise[1])
                    m = measure(img[1], seg, label, noise[1], fwhm)
                    seen = [m["xc_asymmetry"], m["yc_asymmetry"], 1 - m["ellipticity_asymmetry"], m["orientation_asymmetry"], m["rpetro_ellip"]]
                    row.update(flag=m["flag"], q=seen[2], pa=seen[3])
                    for k, geo in dict(seen=seen, true=[*seen[:2], t["q"], t["pa"], seen[4]]).items():
                        s = shapes(img, seg, label, geo, noise)
                        row.update({f"{k}_bar": s.get("bar"), f"{k}_a2": s.get("bar_a2")})
            except (ValueError, IndexError, RuntimeError) as e:
                row["error"] = str(e)
            rows.append(row)
    return rows


def say(files):
    d = pd.concat([pd.read_csv(f) for f in files.split(",")])
    d = d[(d.flag < 2) & d.seen_bar.notna() & d.true_bar.notna()].copy()
    rng = np.random.default_rng(1)
    # Angle between bar and long axis of the tilt, 0 along it to 90 across it, on the disc.
    d["across"] = np.degrees(np.abs((d.in_bar_at + np.pi / 2) % np.pi - np.pi / 2))
    d["q_off"], d["pa_off"] = d.q - d.in_q, np.degrees((d.pa - d.in_pa + np.pi / 2) % np.pi - np.pi / 2).abs()
    # What a ring can show of the bar at best: its light against the disc's and the bulge's.
    d["shown"] = 0.25 * d.in_bar * (1 - d.in_bulge) / (1 - d.in_bulge + 1.5 * d.in_bulge)

    def rank(g, a, b="in_bar"):
        f = lambda x: x[a].corr(x[b], method="spearman")
        if len(g) < 12:
            return "too few"
        e = np.percentile([f(g.iloc[rng.integers(len(g), size=len(g))]) for _ in range(200)], [16, 84])
        return f"{f(g):.2f} [{e[0]:.2f},{e[1]:.2f}] {len(g)}"

    rows = []
    for (c, x), g in d.groupby(["condition", "extras"]):
        for name, k in {"all": g.q > 0, "round, q > .75": g.in_q > 0.75, "tilted, q < .6": g.in_q < 0.6, "bar along the tilt": g.across < 30, "bar across": g.across > 60,
                        "faint bulge": g.in_bulge < 0.13, "bright bulge": g.in_bulge > 0.27}.items():
            h = g[k]
            rows.append(dict(condition=c, extras=x, discs=name, tilt_from_picture=rank(h, "seen_bar"), true_tilt=rank(h, "true_bar"), true_tilt_and_bulge=rank(h, "true_bar", "shown")))
    print(pd.DataFrame(rows).to_string(index=False))
    print("tilt from the picture against the true one, middle error\n", d.groupby(["condition", "extras"])[["q_off", "pa_off"]].agg(["median", lambda x: x.abs().quantile(0.84)]).round(2).to_string())


if __name__ == "__main__":
    if sys.argv[1] == "say":
        say(sys.argv[2])
    else:
        skies, out, count, seed = sys.argv[2:]
        start, rows = time.time(), []
        with ProcessPoolExecutor(2) as pool:
            for part in pool.map(one, [(skies, int(seed), i) for i in range(int(count))]):
                rows += part
                if time.time() - start > 420:
                    pool.shutdown(wait=True, cancel_futures=True)
                    break
        pd.DataFrame(rows).to_csv(out, index=False)
        print(len(rows) // 4, "discs")
