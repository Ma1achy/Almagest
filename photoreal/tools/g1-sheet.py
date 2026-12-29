"""Plot the G1 diagnostics streamed by g1-dump.ts."""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

data = json.load(sys.stdin)
ink, grey, teal, orange = "#162d45", "#566a7c", "#007e80", "#ca6027"
plt.rcParams.update({
    "font.size": 10, "axes.spines.top": False, "axes.spines.right": False,
    "text.color": ink, "axes.labelcolor": grey, "xtick.color": grey,
    "ytick.color": grey, "axes.edgecolor": "#becad3", "legend.frameon": False,
})
fig, axes = plt.subplots(2, 2, figsize=(13.5, 9))
fig.subplots_adjust(left=.075, right=.966, top=.81, bottom=.13, wspace=.22, hspace=.52)
fig.text(.075, .936, "Galaxy dynamics", fontsize=24, weight="bold")
fig.text(.075, .898, "Circular speeds in the disc plane   /   Baryonic Tully–Fisher relation", fontsize=13, color=grey)
for ax in axes.flat:
    ax.grid(axis="y", color="#e5ebf0")
    ax.set_axisbelow(True)
    ax.tick_params(length=0, pad=7)

labels = ["Total", "Dark halo", "Stellar disc", "Gas", "Bulge"]
for ax, model, title in zip(axes.flat, data["curves"], ["Dwarf", "Milky Way analogue", "Massive spiral"]):
    r, *speeds = np.array(model["rows"]).T
    for i, (v, color, style) in enumerate(zip(speeds, [ink, teal, orange, "#5177c1", "#935991"],
                                               ["-", "-", "-", "--", ":"])):
        ax.plot(r, v, color=color, ls=style, lw=2.8 if i == 0 else 2, label=labels[i])
    ax.set(xlim=(0, r[-1]), ylim=(0, max(speeds[0]) * 1.16), xlabel="Radius  (kpc)", ylabel="Speed  (km/s)")
    ax.set_title(title, loc="left", weight="bold", pad=12)
    ax.text(1, 1.055, rf"$M_\star$ {model['mass']/1e9:g} billion M$_\odot$    $R_d$ {model['rd']:.2f} kpc",
            transform=ax.transAxes, ha="right", color=grey)
fig.legend(*axes[0, 0].get_legend_handles_labels(), ncol=5, loc="upper right", bbox_to_anchor=(.975, .968))

ax = axes[1, 1]
ax.set_title("Baryonic Tully–Fisher", loc="left", weight="bold", pad=12)
x = np.linspace(1.86, 2.8)
y = 3.85 * x + 1.99
ax.fill_between(x, y - .1, y + .1, color="#e0e7ed")
ax.plot(x, y, lw=1.5, color=ink, label="SPARC ±0.10 dex")
for key, label, colour in [("moster", "Moster median", orange), ("spiral", "Spiral prior", teal)]:
    xx, yy, residual = np.array([[p["x"], p["y"], p["residual"]] for p in data[key]]).T
    slope = np.polyfit(xx, yy, 1)[0]
    print(key, "slope", slope, "RMS dex", np.sqrt(np.mean(residual**2)), "max dex", max(abs(residual)))
    ax.scatter(xx, yy, s=21, color=colour, label=f"{label}  ({slope:.2f})", zorder=3)
ax.scatter(data["mw"]["x"], data["mw"]["y"], marker="*", color=ink, s=100, label="MW analogue", zorder=4)
ax.set(xlim=(1.86, 2.8), ylim=(9.3, 11.6), xlabel=r"$\log_{10}$ flat speed  (km/s)",
       ylabel=r"$\log_{10}$ baryonic mass  (M$_\odot$)")
ax.legend(loc="lower right", fontsize=9)
fig.text(.075, .047, "Flat speed averages 5, 6 and 7 disc scale lengths. Dwarf and massive spiral use the spiral prior. The MW analogue uses Moster with λ = 0.016.", color=grey)
fig.text(.075, .024, "Median sequences share the same gas law and λ = 0.035. Slopes in brackets are model fits. SPARC reference from Lelli et al. (2019), Table 1.", color=grey)
fig.savefig(sys.argv[1], dpi=180)
