"""Charts from measured.json: python charts.py outdir"""
import json, sys
import numpy as np, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
D = json.load(open("measured.json")); O = sys.argv[1]; C = ["#257de0", "#f47230", "#00b894"]; INK, SUB, GRID = "#1b1b1b", "#5f5f5f", "#e6e6e6"
plt.rcParams.update({"font.size": 11, "axes.edgecolor": "#bdbdbd", "axes.labelcolor": SUB, "xtick.color": SUB, "ytick.color": SUB, "text.color": INK, "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID, "grid.linewidth": .8, "axes.axisbelow": True, "legend.frameon": False})
def ax_(a, title, x, y): a.set_title(title, loc="left", fontsize=12, color=INK, pad=10); a.set_xlabel(x); a.set_ylabel(y); a.grid(True, which="major"); a.minorticks_off()
def seen(a, x=.01): a.axhline(1, color="#8a8a8a", lw=1, ls=(0, (4, 3))); a.text(x, 1.04, "least difference seen", transform=a.get_yaxis_transform(), ha="left", va="bottom", fontsize=9, color=SUB)
fig, A = plt.subplots(2, 2, figsize=(15, 10.5)); a = A[0, 0]
for i, e in enumerate(("linear", "sqrt", "log")):
    q = [g for g in D["grid"] if g["enc"] == e and not g["f16"]]; a.plot([g["bytes"] / 1024 for g in q], [np.mean([g[k]["dE"][1] for k in ("narrow", "sdss", "miri")]) for g in q], "-o", color=C[i], lw=2, ms=7, label={"linear": "stored as is", "sqrt": "stored as square root", "log": "stored as logarithm"}[e])
a.set_xscale("log"); a.set_yscale("log"); ax_(a, "Table size against error: photoionised gas, one read a sample", "Memory of one object's sheet (KiB, 16-bit)", "Colour difference, 95th percentile"); seen(a); a.legend()
a = A[0, 1]; names = list(D["rank"]["kinds"])
for i, k in enumerate(names): q = D["rank"][k]; a.plot([r["bytes"] / 1024 for r in q], [r["dE"]["narrow"][1] for r in q], "-o", color=C[i], lw=2, ms=7, label=k)
a.axvline(q[0]["full"] / 1024, color="#8a8a8a", lw=1); a.text(q[0]["full"] / 1024 * .94, 60, "whole library,\nno factors", ha="right", fontsize=9, color=SUB); a.set_xscale("log"); a.set_yscale("log"); ax_(a, "Low-rank library of 118 lines: 2 to 40 factors", "Memory of the library (KiB, 16-bit)", "Colour difference, 95th percentile"); seen(a, .62); a.legend(loc="lower left")
a = A[1, 0]; q = D["clumps"]
for i, (k, l) in enumerate((("mean_density", "mean density only"), ("factor_only", "mean density x clumping factor"), ("spread13", "spread axis, 13 layers"))): a.plot([r["s"] for r in q], [r["narrow"][k]["rel"][0] * 100 for r in q], "-o", color=C[i], lw=2, ms=7, label=l)
a.set_yscale("log"); ax_(a, "Clumps smaller than a sample: narrow-band light", "Spread of ln(density) inside the sample", "Median error of the light (%)"); a.legend(loc="upper left")
a = A[1, 1]; q = D["bands"]["CO"]
for i, (k, l) in enumerate((("sorted depths", "sorted depths (correlated-k)"), ("fitted sum", "fitted sum of exponentials"))): r = [z for z in q if z["form"] == k]; a.plot([z["ng"] for z in r], [z["err"] * 100 for z in r], "-o", color=C[i], lw=2, ms=7, label=l)
a.plot([1], [q[0]["err"] * 100], "o", color=C[2], ms=8, label="one mean depth"); a.set_xscale("log", base=2); a.set_yscale("log"); a.set_xticks([1, 2, 4, 8, 16], [1, 2, 4, 8, 16]); ax_(a, "Dense band of CO at 4.7 um: light passed, any column", "Exponentials per band and sample", "Largest error (% of the light behind)"); a.legend()
fig.tight_layout(h_pad=3, w_pad=3); fig.savefig(f"{O}/curves-error-memory.png", dpi=130, facecolor="white"); plt.close(fig)
fig, A = plt.subplots(1, 3, figsize=(18, 5.6)); a = A[0]
for i, (k, l) in enumerate((("linear", "one normal mix, scaled by each element"), ("anchors", "four metal mixes, blended"))): q = sorted([r for r in D["mix"]["cases"] if r["z"] != 1], key=lambda r: r["z"]); a.plot([r["z"] for r in q], [r[k]["narrow"]["dE"][0] for r in q], "-o", color=C[i], lw=2, ms=7, label=l)
a.set_xscale("log"); a.set_yscale("log"); a.set_xticks([.2, .5, 1, 2], [.2, .5, 1, 2]); ax_(a, "Composition by mixing tables", "Metals relative to a normal nebula", "Colour difference, median"); seen(a, .4); a.legend()
a = A[1]
for i, (k, l) in enumerate((("none", "filters fixed at rest"), ("first", "first order in velocity"), ("layers17", "17 velocity layers"))): q = [r for r in D["shift"] if r["set"] == "sdss"]; a.plot([r["v"] for r in q], [max(r[k]["dE"][1], 1e-3) for r in q], "-o", color=C[i], lw=2, ms=7, label=l)
a.set_xscale("log"); a.set_yscale("log"); ax_(a, "Velocity in broad filters", "Largest velocity (km/s)", "Colour difference, 95th percentile"); seen(a); a.legend(loc="upper left")
a = A[2]
for i, k in enumerate(("CO", "13CO", "HCN")): q = D["thick"][k]; a.plot([r["bytes"] / 1024 for r in q], [r["rel"][1] * 100 for r in q], "-o", color=C[i], lw=2, ms=7, label=k)
a.set_xscale("log"); a.set_yscale("log"); ax_(a, "Thick rotational lines on (temperature, density, column)", "Memory (KiB, 16-bit)", "Error, 95th percentile (%)"); a.legend(); fig.tight_layout(w_pad=3); fig.savefig(f"{O}/curves-mixing-velocity-thick.png", dpi=130, facecolor="white")
