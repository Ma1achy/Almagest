"""Known discs through the same sky and the same measuring code: what comes back, how biased, how noisy.

prove.py SKIES.npy OUT.csv COUNT [seed] [ladder|edge]  -> one row per disc and condition, inputs as in_*.
Conditions: `sharp` (no blur to speak of, hardly any noise, big), then survey stamps `big`, `usual`, `small`."""

import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

from shape import full
from stamp import observe

N, SCALE = 512, 0.198
CONDITIONS = {"sharp": (14.0, 24.0, 0.45), "big": (14.8, 20.0, 1.2), "usual": (16.2, 11.0, 1.3), "small": (17.2, 7.0, 1.35)}
# How accuracy grows: Petrosian radius in pixels about three times the second number.
LADDER = {"sharp": CONDITIONS["sharp"]} | {f"{px}px r{m}": (m, px / 3.05, 1.3) for px in (40, 50, 60, 75, 90, 120) for m in (13.5, 14.5, 15.5)}


def disc(rng, rp_arcsec, mag, given=None):
    """Exponential disc, bulge, bar, wound arms of unequal strength, one-sided light, clumps; all inputs known."""
    t = dict(
        q=rng.uniform(0.4, 1), pa=rng.uniform(0, np.pi), bulge=rng.uniform(0, 0.4),
        lop=rng.choice([0, 1]) * rng.uniform(0.02, 0.4), arms=int(rng.choice([2, 2, 3, 4])), pitch=rng.uniform(8, 35),
        arm=rng.choice([0, 1, 1]) * rng.uniform(0.1, 0.7), unequal=rng.choice([0, 1]) * rng.uniform(0.1, 0.6),
        bar=rng.choice([0, 0, 1]) * rng.uniform(0.2, 1), clump=rng.choice([0, 1]) * rng.uniform(0.05, 0.4), hand=rng.choice([-1, 1]), bar_at=rng.uniform(0, np.pi),
    ) | (given or {})
    h = rp_arcsec / 2.2
    yy, xx = (np.indices((N, N)) - (N - 1) / 2) * SCALE
    c, s = np.cos(t["pa"]), np.sin(t["pa"])
    u, v = xx * c + yy * s, (yy * c - xx * s) / t["q"]
    r, phi = np.hypot(u, v), np.arctan2(v, u)
    d = np.exp(-r / h)
    k = t["hand"] * t["arms"] / np.tan(np.radians(t["pitch"]))
    phase = t["arms"] * phi - k * np.log(np.maximum(r, 0.2 * h) / h)
    ramp = np.clip((r / h - 0.5) / 0.7, 0, 1)
    uneven = 1 + t["unequal"] * np.cos(phase / t["arms"])
    w = 1 + t["arm"] * ramp * np.cos(phase) * uneven + t["lop"] * np.clip((r / h - 1) / 1.5, 0, 1) * np.cos(phi - 1)
    d = d * np.maximum(w, 0.02)
    if t["clump"]:  # Gaussian knots, a tenth of the scale length, thrown where the disc is bright
        n = 60
        a, b = rng.uniform(0, 2 * np.pi, n), h * rng.gamma(2, 1, n)
        size = 0.12 * h
        kn = sum(np.exp(-((u - q * np.cos(p)) ** 2 + (v - q * np.sin(p)) ** 2) / (2 * size**2)) * np.exp(-q / h) for p, q in zip(a, b))
        d = d + kn * d.sum() * t["clump"] / kn.sum()
    d /= d.sum()
    if t["bar"]:
        L = 0.45 * rp_arcsec
        m = np.hypot(u * np.cos(t["bar_at"]) + v * np.sin(t["bar_at"]), (v * np.cos(t["bar_at"]) - u * np.sin(t["bar_at"])) / 0.3) / L
        b = np.clip(1 - m**2, 0, None)
        d += 0.25 * t["bar"] * b / b.sum()
        t["bar_len"] = 0.45
    e = np.hypot(xx, yy)
    bul = np.exp(-7.67 * (((e + 0.05) / (0.25 * h)) ** 0.25 - 1))
    old = t["bulge"] * bul / bul.sum()
    young = (1 - t["bulge"]) * d / d.sum()
    img = np.array([old * a + young * b for a, b in zip((0.45, 1, 1.45), (0.62, 1, 1.25))])
    return img * 10 ** (0.4 * (22.5 - mag)), t


def side_on(rng, rp_arcsec, mag):
    """Edge-on disc with a round bulge, an S or U bend and a dust layer half way through the light."""
    t = dict(pa=rng.uniform(0, np.pi), flat=rng.uniform(0.08, 0.3), bulge=rng.uniform(0, 0.4), lane=rng.choice([0, 1, 1]) * rng.uniform(0.3, 3),
             s_bend=rng.choice([0, 1]) * rng.uniform(0.02, 0.12), u_bend=rng.choice([0, 1]) * rng.uniform(0.02, 0.12), tilt=rng.uniform(-0.5, 0.5))
    h = rp_arcsec / 2.0
    yy, xx = (np.indices((N, N)) - (N - 1) / 2) * SCALE
    c, s = np.cos(t["pa"]), np.sin(t["pa"])
    u, v = xx * c + yy * s, yy * c - xx * s
    out = np.clip(np.abs(u) / h - 1, 0, None)
    v = v - h * out * (t["s_bend"] * np.sign(u) + t["u_bend"])
    d = np.exp(-np.abs(u) / h) / np.cosh(v / (t["flat"] * h)) ** 2
    e = np.hypot(xx, yy)
    bul = np.exp(-7.67 * (((e + 0.05) / (0.25 * h)) ** 0.25 - 1))
    old, young = t["bulge"] * bul / bul.sum(), (1 - t["bulge"]) * d / d.sum()
    tau = t["lane"] * np.exp(-np.abs(u) / h - np.abs(v / h - 0.1 * t["flat"] * np.sign(t["tilt"])) / (0.35 * t["flat"]))
    img = np.array([(old * a + young * b) * (0.5 + 0.5 * np.exp(-tau * k)) for a, b, k in zip((0.45, 1, 1.45), (0.62, 1, 1.25), (1.4, 1, 0.75))])
    return img / img[1].sum() * 10 ** (0.4 * (22.5 - mag)), t


def main(skies, out, count, seed=0, ladder=""):
    start, rows = time.time(), []
    with ProcessPoolExecutor(2) as pool:
        for part in pool.map(one, [(skies, int(seed), i, LADDER if ladder == "ladder" else CONDITIONS, ladder == "edge") for i in range(int(count))]):
            rows += part
            if time.time() - start > 420:  # a job here has ten minutes: what is finished is kept
                pool.shutdown(wait=True, cancel_futures=True)
                break
    pd.DataFrame(rows).to_csv(out, index=False)
    print("discs", len({r["disc"] for r in rows}), "of", count)


def one(job):
    skies, seed, i, conditions, edge = job
    sky = np.load(skies, mmap_mode="r")
    rows = []
    for name, (mag, rp, fwhm) in conditions.items():
        rng = np.random.default_rng([seed, i])
        scene, t = (side_on if edge else disc)(rng, rp, mag)
        back = rng.normal(0, 0.0008, (3, 256, 256)) if name == "sharp" else sky[rng.integers(len(sky))]
        row = dict(disc=i, condition=name, **{"in_" + k: v for k, v in t.items()})
        try:
            row.update(full(observe(scene, fwhm, back, rng), fwhm))
        except (ValueError, IndexError, RuntimeError) as e:
            row["error"] = str(e)
        rows.append(row)
    return rows


if __name__ == "__main__":
    main(*sys.argv[1:])
