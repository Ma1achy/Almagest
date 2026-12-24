"""Plots of the catalogue against published numbers.
usage: plots.py OUTDIR DUMPS   (DUMPS holds z0_*.f64 of a 256 x 256 x 384 Mpc box, z05_, z1_, z2_*.f64 of 128 x 128 x 128, counts.json)"""
import glob
import json
import sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from check_people import load, people, schechter
from check_clustering import RB, xi, H

BLUE, ORANGE, AQUA, INK, SOFT = "#257de0", "#f47230", "#00b894", "#191919", "#666666"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 12, "axes.edgecolor": "#cccccc", "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": SOFT,
                     "axes.spines.top": False, "axes.spines.right": False, "axes.titlecolor": INK, "axes.titlelocation": "left", "axes.titlesize": 13, "lines.linewidth": 2, "axes.grid": True, "grid.color": "#eeeeee", "legend.frameon": False})
out, dumps = sys.argv[1], sys.argv[2]
d = load(sorted(glob.glob(f"{dumps}/z0_*.f64")))
V = 256 * 256 * 384
P = people(d, V)

fig, ax = plt.subplots(2, 2, figsize=(16, 11), dpi=120)
a = ax[0, 0]
c = json.load(open(f"{dumps}/counts.json"))
m, n = np.array(c["mag"]), np.array(c["per_deg2"])
a.semilogy(m, n, color=BLUE, label="Catalogue, r band")
F = np.array([2.0, 9.7, 20.1, 37.4, 69.6, 129.6, 234.4, 383.7]) * 3600
a.plot(np.arange(22.5, 30), F, "o", ms=8, color=ORANGE, label="Hubble, F606W (table in the renderer)")
s = np.arange(12.5, 17.6)
a.plot(s, 90 * (1 - 10**-0.6) * 10 ** (0.6 * (s + 0.5 - 17.77)), "s", ms=8, color=AQUA, label="Slope 0.6 through 90 per deg² at r < 17.77 (Strauss+ 2002)")
a.set(title="Galaxies per square degree and magnitude", xlabel="magnitude")
a.legend(loc="lower right")

a = ax[0, 1]
rows = np.array(P["r light function: M_r, all, quiet, active"])
for i, (col, name) in enumerate(((BLUE, "All"), (ORANGE, "Quiet"), (AQUA, "Star-forming"))):
    a.semilogy(rows[:, 0], np.maximum(rows[:, i + 1], 1e-7), "-o", ms=7, color=col, label=name)
x = np.linspace(-24, -17.5, 60)
L = 10 ** (-0.4 * (x - (-20.44 + 5 * np.log10(H) - 0.22)))
a.semilogy(x, 0.4 * np.log(10) * 1.49e-2 * H**3 * L**-0.05 * np.exp(-L), "--", color=SOFT, label="SDSS, all (Blanton+ 2003, from memory)")
a.set(title="Light function today, per Mpc³ and magnitude", xlabel="$M_r$", ylim=(1e-6, 3e-2))
a.invert_xaxis()
a.legend(loc="lower left")

a = ax[1, 0]
X = np.stack([d["x"], d["y"], d["z"]], 1)
lo, hi = np.array([-1280, 576, -448.0]) + 20, np.array([-1024, 832, -64.0]) - 20
ins = np.all((X > lo) & (X < hi), 1)
Mr = 4.65 - 2.5 * np.log10(d["r"]) - 5 * np.log10(H)
rc = np.sqrt(RB[1:] * RB[:-1])
for cut, r0, g, col in ((-19.5, 5.2, 1.88, BLUE), (-20.8, 5.98, 1.96, ORANGE)):
    a.loglog(rc, xi(X[ins & (Mr < cut)], lo, hi), "o", ms=8, color=col, label=f"Catalogue, brighter than {cut}")
    a.loglog(rc, (r0 / H / rc) ** g, "-", color=col, alpha=0.6, label=f"SDSS power law, r₀ = {r0}/h, slope {g}")
a.set(title="Clustering: extra pairs over chance", xlabel="distance, Mpc", ylim=(5e-2, 5e3))
a.legend(loc="lower left")

a = ax[1, 1]
t = np.array(P["type by density: over the mean, E, S0, spiral"])
for i, (col, name) in enumerate(((ORANGE, "Elliptical"), (AQUA, "Lenticular"), (BLUE, "Spiral and disc"))):
    a.semilogx(t[:, 0], t[:, i + 1], "-o", ms=8, color=col, label=name)
a.set(title="Type against surroundings, above 10¹⁰ Suns", xlabel="density of large galaxies over the mean (to the 5th neighbour)", ylabel="share", ylim=(0, 1))
a.legend(loc="upper left")
fig.tight_layout(pad=2)
fig.savefig(f"{out}/checks_1.png")

fig, ax = plt.subplots(2, 2, figsize=(16, 11), dpi=120)
a = ax[0, 0]
r = np.array(P["mass function: log M*, ours, over Wright+ 2017"], float)
x = np.linspace(9, 11.9, 80)
a.semilogy(r[:, 0], r[:, 1], "o", ms=8, color=BLUE, label="Catalogue")
a.semilogy(x, schechter(x, 10.78, (2.93e-3, -0.62), (0.63e-3, -1.5)), color=ORANGE, label="GAMA (Wright+ 2017)")
a.set(title="Numbers by stellar mass, per Mpc³ and dex", xlabel="log stellar mass, Suns", ylim=(1e-6, 5e-2))
a.legend(loc="lower left")
a = ax[0, 1]
u, inv = np.unique(d["id"], return_inverse=True)
M = np.zeros(len(u))
M[inv] = d["M"]
e = np.arange(11.6, 15, 0.25)
for cut, col in ((9.5, AQUA), (10, BLUE), (10.5, ORANGE)):
    ns = np.bincount(inv, weights=((d["inside"] > 0) & (d["ms"] > cut)).astype(float), minlength=len(u))
    y = [ns[(M >= p) & (M < p + 0.25)].mean() for p in e]
    a.semilogy(e + 0.125, np.maximum(y, 1e-3), "-o", ms=7, color=col, label=f"above 10^{cut} Suns")
a.set(title="Satellites per halo today", xlabel="log halo mass, Suns", ylim=(1e-2, 200))
a.legend(loc="upper left")
zs, q = [0], [people(d, V)]
for tag, z in (("z05", 0.5), ("z1", 1), ("z2", 2)):
    f = glob.glob(f"{dumps}/{tag}_*.f64")
    if f:
        zs.append(z)
        q.append(people(load(f), 128**3, z))
a = ax[1, 0]
for i, (name, col) in enumerate((("10^10", AQUA), ("10^10.5", BLUE), ("10^11", ORANGE))):
    a.plot(zs, [p["quiet share by log M* 9.5 10 10.5 11"][i + 1] for p in q], "-o", ms=8, color=col, label=f"{name} Suns")
a.set(title="Share of quiet galaxies against redshift", xlabel="redshift", ylim=(0, 1))
a.legend()
a = ax[1, 1]
a.plot(zs, [p["share over 10^10 disturbed; joining 1:4 within 1 Gyr"][1] for p in q], "-o", ms=8, color=BLUE, label="Catalogue: joins one of 1:4 or more within 1 Gyr")
a.plot(zs, [p["share over 10^10 in a pair (1:3, 20 kpc/h on the sky)"] for p in q], "-o", ms=8, color=AQUA, label="Catalogue: in a close pair (1:3, 20 kpc/h)")
x = np.linspace(0, 2, 50)
a.plot(x, 0.021 * (1 + x) ** 1.53, "--", color=SOFT, label="Close pairs, 0.021 (1+z)^1.53 (Robotham+ 2014)")
a.set(title="Merging and close pairs, above 10¹⁰ Suns", xlabel="redshift", ylabel="share", ylim=(0, 0.13))
a.legend(loc="upper left")
fig.tight_layout(pad=2)
fig.savefig(f"{out}/checks_2.png")
for z, p in zip(zs, q):
    print(z, {k: v for k, v in p.items() if "quiet share by" in k or "pair" in k or "disturbed" in k or "star formation" in k})
