"""Galaxy maps and charts. python3 charts.py OUT"""
import sys, json
import numpy as np, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from table import *
import galaxy, planetary, importance as im
from yields import dying
from remnant import Remnant
OUT = sys.argv[1]; C = ["#2a78d6", "#1baf7a", "#eda100", "#4a3aa7", "#e34948", "#eb6834"]; INK, SOFT = "#1f1f1e", "#6b6a66"
plt.rcParams.update({"font.size": 13, "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": "#b9b8b2", "axes.labelcolor": INK, "text.color": INK, "xtick.color": SOFT, "ytick.color": SOFT, "axes.grid": True, "grid.color": "#e7e6e1", "axes.axisbelow": True, "figure.facecolor": "white", "axes.titlesize": 14, "axes.titlelocation": "left", "lines.linewidth": 2.2, "legend.frameon": False})
D = galaxy.Disc()
def maps():
    n = 700; g = np.linspace(-17, 17, n); X, Y = np.meshgrid(g, g); r, p = np.hypot(X, Y), np.arctan2(Y, X); rng = np.random.default_rng(4)
    def field(L, slope=-1.8):     # smooth scatter: supernova-driven patches mixed over about 1 kpc
        k = np.fft.fftfreq(n, 34 / n); K = np.hypot(k[:, None], k[None]); f = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * (K + 1 / (6.28 * L)) ** slope).real; return (f - f.mean()) / f.std()
    ph = 2 * p - 2 * np.log(np.maximum(r, .3)) / np.tan(np.radians(14)); arm = np.exp(1.9 * (np.cos(ph + .5 * field(2.)) - 1)); gas = np.exp(-r / 5.5) * (1 - np.exp(-(r / 2.5) ** 2)) * (.25 + 1.6 * arm) * np.exp(.55 * field(.5)) * (r < 16.5)
    sig = .05 * field(1.); swept = .03 * np.sin(ph - .9) * np.exp(-((r - 7) / 4) ** 2); x = D.gas(r.ravel()).reshape(n, n, -1); fig, ax = plt.subplots(2, 4, figsize=(20, 10.6)); 
    rel = lambda e: np.log10(np.maximum(x[..., IDX[e]] / x[..., 0], 1e-15) / (galaxy.SUN[IDX[e]] / galaxy.SUN[0])) + (sig + swept) * (1.5 if e in ("N", "Ba") else 1)
    todo = [("O", rel("O")), ("Fe", rel("Fe")), ("N", rel("N")), ("Ba", rel("Ba"))] + [("N over O", rel("N") - rel("O")), ("O over Fe", rel("O") - rel("Fe")), ("C over O", rel("C") - rel("O")), ("Eu over Fe", rel("Eu") - rel("Fe"))]
    cm = plt.get_cmap("viridis"); b = np.clip(gas / np.quantile(gas, .99), 0, 1) ** .55
    for a, (t, v), i in zip(ax.ravel(), todo, range(8)):
        lim = (-.45, .45) if i < 4 else (np.nanquantile(v[r < 16], .02), np.nanquantile(v[r < 16], .98)); a.imshow(cm(np.clip((v - lim[0]) / (lim[1] - lim[0]), 0, 1))[..., :3] * b[..., None], extent=(-17, 17, -17, 17), origin="lower"); a.set_title(t + (" per H" if i < 4 else "")); a.grid(False); a.set_xticks([-15, 0, 15]); a.set_yticks([]); [s.set_visible(False) for s in a.spines.values()]
        fig.colorbar(plt.cm.ScalarMappable(plt.Normalize(*lim), cm), ax=a, shrink=.72, label="dex from solar")
    fig.suptitle("Elements in the gas of a Milky Way-like disc: colour is abundance, brightness is gas (kpc)", x=.01, ha="left", fontsize=17); fig.tight_layout(); fig.savefig(OUT + "/galaxy-maps.png", dpi=100); plt.close(fig)
def tests():
    fig, ax = plt.subplots(2, 3, figsize=(19, 11.5)); R, T = galaxy.R, galaxy.T; a = ax[0, 0]
    for r, c in ((4, C[4]), (8.2, C[0]), (13, C[1])): i = np.argmin(abs(R - r)); f, o = D.feh()[i], D.feh("O")[i]; a.plot(f[8:], (o - f)[8:], color=c, label="birth radius %g kpc" % r)
    a.fill_between([-1.2, -.7, -.3, .1], [.22, .22, .16, .04], [.38, .36, .28, .16], color="#c9c8c2", alpha=.5, lw=0, label="thick-disc stars (from memory)"); a.fill_between([-.6, -.2, .2, .4], [.05, 0, -.05, -.07], [.17, .1, .05, .04], color="#9b9a94", alpha=.45, lw=0, label="thin-disc stars (from memory)"); a.set(xlabel="[Fe/H]", ylabel="[O/Fe]", xlim=(-1.6, .55), title="Milky Way stars: alpha against iron"); a.legend(fontsize=11)
    a = ax[0, 1]; oh = 8.69 + D.feh("O")[:, -1]; a.plot(R, oh, color=C[0], label="model gas now"); q = np.linspace(6, 17, 9); a.plot(q, 8.78 - .037 * q + .21, color=C[4], label="H II regions, slope −0.037, moved up 0.21"); a.fill_between(q, 8.78 - .037 * q + .14, 8.78 - .037 * q + .28, color=C[4], alpha=.15, lw=0, label="±0.07 dex scatter"); a.set(xlabel="Galactic radius, kpc", ylabel="12 + log O/H", xlim=(0, 18), title="Oxygen across the Milky Way"); a.legend(fontsize=11)
    a = ax[0, 2]; x = D.x; no = np.log10(x[..., IDX["N"]] / 14 / (x[..., IDX["O"]] / 16)); o = 12 + np.log10(x[..., IDX["O"]] / 16 / x[..., 0])
    for r, c in ((4, C[4]), (8.2, C[0]), (13, C[1])): i = np.argmin(abs(R - r)); a.plot(o[i, 6:], no[i, 6:], color=c, label="ring at %g kpc" % r)
    z = np.linspace(7.4, 9, 60); a.plot(z, np.log10(10 ** -1.732 + 10 ** (z - 12 + 2.19)), "--", color=SOFT, label="law in abundances.ts"); [(a.plot(u, v, "o", ms=9, color=C[2]), a.annotate(n, (u, v), xytext=(9, -5), textcoords="offset points", fontsize=12)) for n, u, v in (("SMC", 8.01, -1.5), ("LMC", 8.37, -1.35), ("M31", 8.6, -.81))]; a.set(xlabel="12 + log O/H", ylabel="log N/O", xlim=(7.4, 9), ylim=(-1.8, -.4), title="Nitrogen against oxygen"); a.legend(fontsize=11, loc="upper left")
    a = ax[1, 0]; p = planetary.population(2500); c = p["CO"] > 1; a.scatter(p["He"][~c], np.log10(p["NO"][~c]), s=12, color=C[0], alpha=.5, label="oxygen-rich"); a.scatter(p["He"][c], np.log10(p["NO"][c]), s=12, color=C[5], alpha=.6, label="carbon-rich"); a.errorbar([.112, .129], np.log10([.28, 1.0]), xerr=[.015, .012], yerr=[.18, .2], fmt="D", ms=8, color=INK, capsize=3, label="observed means, ordinary and type I (memory)"); a.set(xlabel="He/H by number", ylabel="log N/O", title="Bright planetary nebulae", ylim=(-1.1, .95)); a.legend(fontsize=11, loc="upper left", markerscale=2)
    a = ax[1, 1]; q = Remnant("cc", 18, 2.3, 2.1, 340, "IIb"); e = q.element_mass(); names = ["O", "Ne", "Mg", "Si", "S", "Ar", "Ca", "Fe"]; a.barh(names[::-1], [e[n] for n in names[::-1]], color=C[0], height=.62); a.set_xscale("log"); a.set(xlabel="solar masses in the debris", title="Cas A model: %.1f solar masses" % q.M); a.plot([.13, .03, .01], ["Fe", "S", "Mg"], "D", color=C[4], ms=9, label="seen in X-rays only (Chandra)"); a.legend(fontsize=11, loc=(.42, .20)); a.grid(axis="y", visible=False)
    a = ax[1, 2]; w = [("Cas A", ("cc", 18, 2.3, 2.1, 340, "IIb"), 2.5), ("Tycho", ("ia", 0, 1.2, .25, 430), 3.3), ("Kepler", ("ia", 0, 1.2, 2.5, 400), 2.6), ("SN 1006", ("ia", 0, 1.2, .05, 1000), 9.6), ("N132D", ("cc", 20, 1.5, 1.4, 2500, "Ib"), 11.5)]; a.plot([1, 13], [1, 13], color="#b9b8b2", lw=1.4)
    for n, k, ob in w: v = Remnant(*k).Rb; a.plot(ob, v, "o", ms=10, color=C[0]); a.annotate(n, (ob, v), xytext=(8, -16 if n == "Cas A" else 6 if n == "Kepler" else -4), textcoords="offset points", fontsize=12)
    a.set(xlabel="observed radius, pc", ylabel="model radius, pc", title="Remnant sizes (N132D sits in a cavity)", xlim=(0, 13), ylim=(0, 13)); fig.tight_layout(); fig.savefig(OUT + "/tests.png", dpi=100); plt.close(fig)
def ranking():
    d = json.load(open("importance.json")); names = list(d); els = ["He", "C", "N", "O", "Ne", "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca", "Ti", "Cr", "Mn", "Fe", "Co", "Ni", "Kr", "Se"]
    A = np.array([[max(d[n]["leave"].get(e, {}).get("dE", 0), 20 * max(d[n]["leave"].get(e, {}).get("dm", {"": 0}).values())) if e in d[n]["leave"] else np.nan for e in els] for n in names]); fig, ax = plt.subplots(figsize=(19, 8)); from matplotlib.colors import LogNorm, LinearSegmentedColormap; cm = LinearSegmentedColormap.from_list("b", ["#f3f6fb", "#86b6ef", "#2a78d6", "#0d2f63"]); cm.set_bad("white"); ax.imshow(np.maximum(A, .05), norm=LogNorm(.1, 100), cmap=cm, aspect="auto"); ax.grid(False)
    for i in range(len(names)):
        for j in range(len(els)):
            if np.isfinite(A[i, j]) and A[i, j] >= .1: ax.text(j, i, "%.0f" % A[i, j] if A[i, j] >= 9.5 else "%.1f" % A[i, j], ha="center", va="center", fontsize=11, color="white" if A[i, j] > 8 else INK, weight="bold" if A[i, j] >= 1 else "normal")
    ax.set_xticks(range(len(els)), els); ax.set_yticks(range(len(names)), names); ax.tick_params(length=0); [s.set_visible(False) for s in ax.spines.values()]; ax.set_title("Error from leaving one element out, in just-visible steps (bold: 1 or more, so someone could see it). Larger of colour difference and brightness change / 0.05 mag", pad=14); fig.tight_layout(); fig.savefig(OUT + "/ranking.png", dpi=100); plt.close(fig)
if __name__ == "__main__": maps(); tests(); ranking()
