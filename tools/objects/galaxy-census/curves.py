"""Our population against the measurements, before and after.
python3 curves.py <folder with z*.f32, z*.json, before.json> <out folder>"""
import json, pathlib, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

here = pathlib.Path(__file__).parent
D = json.loads((here / "measurements.json").read_text())
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
INK, SOFT, OURS, OLD, THIRD = "#191919", "#666666", "#257de0", "#f47230", "#00b894"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 12, "axes.edgecolor": "#bbbbbb", "axes.labelcolor": INK, "text.color": INK, "xtick.color": SOFT, "ytick.color": SOFT,
                     "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": "#ececec", "axes.titlesize": 13, "axes.titleweight": "bold", "axes.titlelocation": "left", "lines.linewidth": 2, "legend.frameon": False, "legend.fontsize": 10.5})
KINDS = ["spiral", "barred spiral", "lenticular", "elliptical", "irregular", "clumpy", "compact", "merger", "disc"]


class Epoch:
    def __init__(self, f):
        self.meta = json.loads(f.with_suffix(".json").read_text())
        a = np.fromfile(f, "<f4").reshape(-1, len(self.meta["columns"])).astype(float)
        for i, c in enumerate(self.meta["columns"]): setattr(self, c, a[:, i])
        self.z, self.m = self.meta["z"], np.log10(self.stars)
        self.age = 11.  # filled below
        om, ol = .3111, .6889
        self.age = 2 / (3 * ol**.5) * 14.4516 * np.arcsinh((ol / om)**.5 * (1 + self.z)**-1.5)
        self.quiet = self.sfr / self.stars < 0.2 / (self.age * 1e9)
        r = np.random.default_rng(1)
        # what a survey reads: masses blurred by its own error
        self.seen = self.m + r.normal(0, np.hypot(.1, .05 + .04 * min(self.z, 5)), len(self.m))


E = {e.z: e for e in sorted((Epoch(f) for f in src.glob("z*.f32")), key=lambda e: e.z)}
near = lambda z: E[min(E, key=lambda k: abs(k - z))]
OLDD = json.loads((src / "before.json").read_text())
B = np.array(OLDD["near"]).T          # stars, hi, h2, sfr, bulge, bar, arms, merger, ring, kpc per unit
FAR = np.array(OLDD["far"]).T         # z, logM, passive, irregular, kpc


def wq(x, w, q):
    if len(x) < 8: return np.full(len(np.atleast_1d(q)), np.nan)
    o = np.argsort(x); c = np.cumsum(w[o]) - .5 * w[o]
    return np.interp(q, c / w.sum(), x[o])


def running(x, y, w, edges):
    c, r = [], []
    for a, b in zip(edges[:-1], edges[1:]):
        s = (x >= a) & (x < b)
        if s.sum() > 25: c.append((a + b) / 2); r.append(wq(y[s], w[s], [.16, .5, .84]))
    return np.array(c), np.array(r).reshape(-1, 3)


def share(x, flag, w, edges):
    c, r = [], []
    for a, b in zip(edges[:-1], edges[1:]):
        s = (x >= a) & (x < b)
        if s.sum() > 25: c.append((a + b) / 2); r.append((w[s] * flag[s]).sum() / w[s].sum())
    return np.array(c), np.array(r)


def band(ax, x, r, c=OURS, label="After: census"):
    if len(x): ax.fill_between(x, r[:, 0], r[:, 2], color=c, alpha=.18, lw=0); ax.plot(x, r[:, 1], color=c, label=label)


def data(ax, x, y, e=None, label="Measured", **k):
    ax.errorbar(x, y, e, fmt="o", ms=6, color=INK, mec="white", mew=.8, elinewidth=1.4, label=label, zorder=5, **k)


def page(rows, cols, title, sub, w=5.2, h=4.1):
    f, a = plt.subplots(rows, cols, figsize=(w * cols, h * rows + 1.0), constrained_layout=True)
    f.suptitle(title + "\n", x=.01, ha="left", fontsize=20, weight="bold")
    f.text(.01, 1 - .62 / (h * rows + 1.0), sub, fontsize=12.5, color=SOFT, va="top")
    f.get_layout_engine().set(w_pad=.12, h_pad=.12)
    return f, np.atleast_1d(a).ravel()


def save(f, name):
    out.mkdir(parents=True, exist_ok=True); f.savefig(out / name, dpi=110, facecolor="white"); plt.close(f); print(name)


bins = np.arange(8, 12.01, .25)
report = {}
sh = lambda e, sel: np.histogram(e.seen[sel], bins, weights=e.weight[sel])[0] / .25
mid = (bins[1:] + bins[:-1]) / 2
lg = lambda v: np.log10(np.maximum(v, 1e-9))

# 1: who exists -------------------------------------------------------------------
f, a = page(2, 4, "How many galaxies of each mass, today and back in time", "Points: surveys. Blue: the census, blurred by the survey's own mass error. Orange: today's rules (Surprise today; deep field further back), scaled to meet the points at 10^10.25 M☉.")
for ax, row in zip(a, D["massFunction"]["all"]):
    e = near(row["z"]); v = lg(sh(e, e.weight > 0)); ax.plot(mid, v, color=OURS, label="After: census")
    x, y, s = zip(*[(m + .029, p - .044, max(q, .05)) for m, p, q in zip(D["massFunction"]["mass"], row["phi"], row["err"]) if p is not None])
    if row["z"] < .2: old = np.histogram(np.log10(B[0]), bins)[0]
    else:
        s0 = (np.abs(np.log1p(FAR[0]) - np.log1p(e.z)) < .13); old = np.histogram(FAR[1][s0], bins)[0]
    k = 10 ** np.interp(10.25, x, y) / max(np.interp(10.25, mid, old), .5)
    if old.sum() > 30: ax.plot(mid[old > 0], lg(old * k)[old > 0], color=OLD, label="Before")
    data(ax, x, y, s); ax.set(title=f"z = {row['z']}", ylim=(-6.2, -1), xlim=(8, 12), xlabel="log stellar mass, M☉", ylabel="log number per Mpc³ per dex")
    report[f"mass function z={row['z']}, dex"] = [round(float(np.interp(p, mid, v) - q), 2) for p, q in zip(x, y)]
a[0].legend(); save(f, "1-mass-function.png")

# 2: star formation ----------------------------------------------------------------
f, a = page(2, 4, "Star formation: who is alive and how fast", "Top: rate against mass of star-forming galaxies (band: middle 68%). Bottom: share of quiet galaxies.")
for ax, row in zip(a[:4], D["sequence"]["rows"]):
    e = near(row["z"]); s = ~e.quiet; x, r = running(e.m[s], np.log10(e.sfr[s]), e.weight[s], np.arange(8, 11.9, .25)); band(ax, x, r)
    if row["z"] < .2:
        s = (B[3] > 0) & (B[3] / B[0] > 1.5e-11); band(ax, *running(np.log10(B[0][s]), np.log10(B[3][s]), np.ones(s.sum()), np.arange(8.5, 11.9, .3)), OLD, "Before: Surprise")
        ax.legend(loc="lower right")
    data(ax, D["sequence"]["mass"], row["sfr"], row["err"]); ax.set(title=f"z = {row['z']}", xlabel="log stellar mass, M☉", ylabel="log M☉ a year", ylim=(-2.5, 3), xlim=(8, 12))
    report[f"sequence z={row['z']}, dex"] = [round(float(np.interp(p, x, r[:, 1]) - q), 2) for p, q in zip(D["sequence"]["mass"], row["sfr"])]
for ax, row in zip(a[4:], [r for r in D["quietShare"]["rows"] if r["z"] in (.05, .95, 1.75, 2.75)]):
    e = near(row["z"]); x, r = share(e.seen, e.quiet, e.weight, np.arange(8.25, 12, .25)); ax.plot(x, r, color=OURS)
    if row["z"] < .2: ax.plot(*share(np.log10(B[0]), B[3] / B[0] < 1.5e-11, np.ones(B.shape[1]), np.arange(8.25, 12, .3)), color=OLD)
    else:
        s = np.abs(np.log1p(FAR[0]) - np.log1p(e.z)) < .13; ax.plot(*share(FAR[1][s], FAR[2][s], np.ones(s.sum()), np.arange(8.25, 11.6, .3)), color=OLD)
    m, y, q = zip(*[t for t in zip(D["quietShare"]["mass"], row["share"], row["err"]) if t[1] is not None])
    data(ax, m, y, q); ax.set(title=f"z = {row['z']}", ylim=(-.02, 1.02), xlim=(8, 12), xlabel="log stellar mass, M☉", ylabel="quiet share")
    report[f"quiet share z={row['z']}"] = [round(float(np.interp(p, x, r) - v), 2) for p, v in zip(m, y)]
save(f, "2-star-formation.png")

# 3: cosmic history ------------------------------------------------------------------
f, a = page(1, 4, "The whole universe through time", "Sums over all galaxies in a fair volume.")
zs = np.array(list(E)); tot = lambda k: np.array([np.log10((e.weight * getattr(e, k)).sum()) for e in E.values()])
for ax, k, d, t in zip(a, ("sfr", "stars", "h2", "hi"), ("cosmicRate", "cosmicStars", "cosmicH2", "cosmicHI"), ("Star formation, M☉/yr/Mpc³", "Stars, M☉/Mpc³", "Molecular gas, M☉/Mpc³", "Atomic gas, M☉/Mpc³")):
    ax.plot(np.log10(1 + zs), tot(k), "-", color=OURS, label="Census"); d = D[d]; data(ax, np.log10(1 + np.array(d["z"])), d["log"], d.get("err")); ax.set(title=t, ylabel="log")
    ax.set_xticks(np.log10([1, 2, 3, 5, 9]), ["0", "1", "2", "4", "8"]); ax.set_xlabel("redshift"); report["cosmic " + k + ", dex"] = [round(float(np.interp(np.log10(1 + z), np.log10(1 + zs), tot(k)) - v), 2) for z, v in zip(d["z"], d["log"])]
a[0].legend(); save(f, "3-cosmic-history.png")

# 4: gas, metals, dust ------------------------------------------------------------------
f, a = page(2, 4, "Gas, metals and dust", "Bands: middle 68% of the census. Bars on gas points: the measured spread, cut off below by what the telescopes can detect.")
e = near(0.05); g = D["gas"]; ed = np.arange(8.25, 11.8, .25)
for ax, k, i in ((a[0], "hi", 1), (a[1], "h2", 2)):
    band(ax, *running(e.m, np.log10(getattr(e, k) / e.stars), e.weight, ed)); s = B[i] > 0; band(ax, *running(np.log10(B[0][s]), np.log10(B[i][s] / B[0][s]), np.ones(s.sum()), np.arange(8.5, 11.8, .3)), OLD, "Before: Surprise")
    data(ax, g["mass"], g[k], [np.full(9, .6), np.full(9, g["high"])]); ax.set(title=("Atomic" if k == "hi" else "Molecular") + " gas over stars, today", xlabel="log stellar mass, M☉", ylabel="log ratio", ylim=(-4, 1.5))
    x, r = running(e.m, np.log10(getattr(e, k) / e.stars), e.weight, ed); report[k + " over stars, dex"] = [round(float(np.interp(p, x, r[:, 1]) - v), 2) for p, v in zip(g["mass"], g[k])]
a[0].legend(loc="lower left")
gb = np.arange(7, 11, .2); gm = (gb[1:] + gb[:-1]) / 2
sch = lambda d, x: np.log10(np.log(10) * d["phi"] * 10 ** ((d["alpha"] + 1) * (x - d["logM"])) * np.exp(-10 ** (x - d["logM"])))
for ax, k in ((a[2], "hi"), (a[3], "h2")):
    v = lg(np.histogram(np.log10(getattr(e, k) + 1), gb, weights=e.weight)[0] / .2); ax.plot(gm, v, color=OURS)
    if k == "hi": ax.plot(gm, sch(D["hiFunction"], gm), "--", color=INK, label="ALFALFA (not fitted)"); ax.legend()
    else: data(ax, D["h2Function"]["mass"], D["h2Function"]["log"])
    ax.set(title=("Atomic" if k == "hi" else "Molecular") + " gas masses, today", ylim=(-6, -.8), xlabel="log mass, M☉", ylabel="log number per Mpc³ per dex")
ax = a[4]
for (row, c) in zip([D["oxygen"]["rows"][i] for i in (0, 1, 3)], (OURS, OLD, THIRD)):
    q = near(row["z"]); s = ~q.quiet; band(ax, *running(q.m[s], q.oxygen[s], q.weight[s], np.arange(7.75, 11.6, .25)), c, f"z = {row['z']}"); ax.plot(row["mass"], row["oh"], "o", color=c, mec=INK, ms=7)
    x, r = running(q.m[s], q.oxygen[s], q.weight[s], np.arange(7.75, 11.6, .25)); report[f"oxygen z={row['z']}, dex"] = [round(float(np.interp(p, x, r[:, 1]) - v), 2) for p, v in zip(row["mass"], row["oh"])]
ax.legend(); ax.set(title="Oxygen in the gas", xlabel="log stellar mass, M☉", ylabel="12 + log O/H (circles: measured)")
d = D["starMetals"]; ax = a[5]; band(ax, *running(e.m, e.metals, e.weight, ed)); data(ax, d["mass"], d["log"], [np.full(7, d["low"]), np.full(7, d["high"])]); ax.set(title="Metals in the stars, today", xlabel="log stellar mass, M☉", ylabel="log over the Sun's")
x, r = running(e.m, e.metals, e.weight, ed); report["star metals, dex"] = [round(float(np.interp(p, x, r[:, 1]) - v), 2) for p, v in zip(d["mass"], d["log"])]
ax = a[6]
for row, c in zip([D["dust"]["rows"][i] for i in (0, 2, 4)], (OURS, OLD, THIRD)):
    q = near(row["z"]); x, r = running(q.m, q.dust, q.weight, np.arange(9.25, 11.6, .25))
    mean = [np.log10((q.weight * q.dust)[(q.m > p - .2) & (q.m < p + .2)].sum() / q.weight[(q.m > p - .2) & (q.m < p + .2)].sum()) for p in D["dust"]["mass"]]
    ax.plot(D["dust"]["mass"], mean, color=c, label=f"z = {row['z']}"); ax.plot(D["dust"]["mass"], row["log"], "o", color=c, mec=INK, ms=7); report[f"dust z={row['z']}, dex"] = [round(m - v, 2) for m, v in zip(mean, row["log"])]
ax.legend(); ax.set(title="Mean dust mass (circles: stacks)", xlabel="log stellar mass, M☉", ylabel="log M☉")
ax = a[7]; db = np.arange(5, 9, .2); ax.plot((db[1:] + db[:-1]) / 2, lg(np.histogram(np.log10(e.dust + 1), db, weights=e.weight)[0] / .2), color=OURS); ax.plot(db, sch(D["dustFunction"], db) - np.log10(np.log(10)), "--", color=INK, label="GAMA"); ax.legend(); ax.set(title="Dust masses, today", ylim=(-6, -.8), xlabel="log M☉", ylabel="log number per Mpc³ per dex")
save(f, "4-gas-metals-dust.png")

# 5: size and form ------------------------------------------------------------------------
f, a = page(2, 4, "Size and form", "Top: half-light radius, star-forming in blue, quiet in green; dashed: measured. Bottom: shares.")
for ax, z in zip(a[:4], (.25, .75, 1.75, 2.75)):
    e = near(z); i = D["size"]["z"].index(z); x0 = np.array([9.5, 11.3]); ee = np.arange(8.5, 11.7, .25)
    for s, c, k, lo in ((~e.quiet, OURS, "late", 9.3), (e.quiet, THIRD, "early", 10.2)):
        x, r = running(e.m[s], np.log10(e.radius[s]), e.weight[s], ee); band(ax, x, r, c, "Star-forming" if k == "late" else "Quiet"); A, bb = D["size"][k][i]; xx = np.array([lo, 11.3]); ax.plot(xx, A + bb * (xx - 10.7), "--", color=INK)
        report[f"size {k} z={z}, dex"] = [round(float(np.interp(p, x, r[:, 1]) - A - bb * (p - 10.7)), 2) if len(x) else None for p in ((9.5, 10, 10.5, 11) if k == "late" else (10.5, 11))]
    ax.set(title=f"z = {z}", ylim=(-1, 1.6), xlabel="log stellar mass, M☉", ylabel="log kpc")
a[0].legend()
e = near(.05); ax = a[4]; x, r = share(e.m, e.bulge, e.weight, np.arange(8.5, 11.9, .25)); ax.plot(x, r, color=OURS); x, r = share(np.log10(B[0]), B[4], np.ones(B.shape[1]), np.arange(8.5, 11.9, .3)); ax.plot(x, r, color=OLD); data(ax, D["bulge"]["mass"], D["bulge"]["share"], .12); ax.set(title="Mean bulge share, today", ylim=(0, 1), xlabel="log stellar mass, M☉")
big = lambda q: (q.m > 10) & (q.bulge < .7)
for ax, key, fn, t in ((a[5], "bars", lambda q: (q.weight * (q.bar > 0))[big(q)].sum() / q.weight[big(q)].sum(), "Barred share of big discs"), (a[6], "clumpy", lambda q: (q.weight * (q.clumpy > .33))[(q.m > 9.5) & ~q.quiet].sum() / q.weight[(q.m > 9.5) & ~q.quiet].sum(), "Clumpy share, star-forming")):
    d = D[key]; ax.fill_between(d["z"], d["low"], d["high"], color="#999999", alpha=.35, lw=0, label="Measured range"); y = [fn(q) for q in E.values()]; ax.plot(zs[zs < 5], np.array(y)[zs < 5], color=OURS); ax.set(title=t, ylim=(0, 1), xlabel="redshift"); report[key] = [round(float(np.interp(z, zs, y)), 2) for z in d["z"]]
a[5].plot(0.03, (B[5][(B[0] > 1e10) & (B[4] < .7)] > 0).mean(), "D", color=OLD, ms=9, label="Before: Surprise"); a[5].legend()
ax = a[7]; left = np.zeros(len(E)); pal = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#9aa0a6"]
for i, k in enumerate(KINDS):
    y = np.array([(q.weight * (q.kind == i))[q.m > 9.5].sum() / q.weight[q.m > 9.5].sum() for q in E.values()]); ax.bar(range(len(E)), y, .78, left * 0 + left, color=pal[i], edgecolor="white", lw=1.5, label=k); left += y
ax.set_xticks(range(len(E)), [f"{z:g}" for z in E], fontsize=9, rotation=45); ax.set(title="Kinds above 10^9.5 M☉", xlabel="redshift", ylim=(0, 1.0)); ax.grid(False); ax.legend(loc="upper left", bbox_to_anchor=(1, 1), fontsize=9.5)
save(f, "5-size-and-form.png")

# 6: pairs of properties --------------------------------------------------------------------
f, a = page(2, 4, "Properties together", "Shade: number of census galaxies today, above 10^8.5 M☉. Measured values in black.")
e = near(.05); s = e.m > 8.5
def cloud(ax, x, y, w, xl, yl):
    h, xe, ye = np.histogram2d(x, y, 60, [xl, yl], weights=w); h = h / np.maximum(h.max(1, keepdims=True), 1e-30); ax.pcolormesh(xe, ye, h.T, cmap="Blues", vmax=1.1, rasterized=True); ax.grid(False)
ax = a[0]; b = (e.mr < -17.5); cloud(ax, -e.mr[b], e.gr[b], e.weight[b], (17.5, 23), (.1, 1)); c = D["colour"]; ax.errorbar(-np.array(c["mr"]), c["blue"], c["blueWidth"], fmt="o", color=INK, mfc="white", label="blue ones"); ax.errorbar(-np.array(c["mr"]), c["red"], c["redWidth"], fmt="o", color=INK, label="red ones"); ax.legend(loc="lower right"); ax.set(title="Colour with brightness", xlabel="−M$_r$", ylabel="g − r"); 
report["red share by M_r"] = [round(float((e.weight * (e.gr > (B0 + R0) / 2))[np.abs(e.mr - m) < .38].sum() / e.weight[np.abs(e.mr - m) < .38].sum()), 2) for m, B0, R0 in zip(c["mr"], c["blue"], c["red"])]
report["colour of blue, red (median) by M_r"] = [[round(float(wq(e.gr[t], e.weight[t], .5)), 2) if t.sum() > 9 else None for t in ((np.abs(e.mr - m) < .38) & ~e.quiet, (np.abs(e.mr - m) < .38) & e.quiet)] for m in c["mr"]]
ax = a[1]; cloud(ax, e.m[s], np.log10(e.sfr[s]), e.weight[s], (8.5, 11.8), (-4, 1.5)); ax.set(title="Star formation with mass", xlabel="log stellar mass", ylabel="log M☉ a year"); data(ax, D["sequence"]["mass"], D["sequence"]["rows"][0]["sfr"], D["sequence"]["rows"][0]["err"])
ax = a[2]; cloud(ax, np.log10(e.sfr[s] / e.stars[s]), np.log10((e.hi + e.h2)[s] / e.stars[s]), e.weight[s], (-13, -8.5), (-3.5, 1.5)); ax.set(title="Gas with star formation", xlabel="log star formation per star, 1/yr", ylabel="log gas over stars")
ax = a[3]
for z, col in zip((0.05, .95, 2.75), (OURS, OLD, THIRD)):
    q = near(z); t = (q.m > 10) & (q.m < 10.6); h, xe = np.histogram(np.log10(q.radius[t]), np.arange(-.8, 1.5, .08), weights=q.weight[t]); ax.stairs(h / h.sum(), xe, color=col, lw=2, label=f"z = {z:g}")
ax.legend(); ax.set(title="Sizes at 10^10–10^10.6 M☉", xlabel="log kpc", ylabel="share")
ax = a[4]; d = D["satellites"]; x, r = share(e.m, e.satellite, e.weight, np.arange(8.5, 11.9, .25)); ax.plot(x, r, color=OURS); data(ax, d["mass"], d["share"], .07); ax.set(title="Satellite share", ylim=(0, .6), xlabel="log stellar mass"); report["satellite share"] = [round(float(np.interp(p, x, r) - v), 2) for p, v in zip(d["mass"], d["share"])]
ax = a[5]; H = np.log10(e.host); t = (e.m > 9.7) & (e.m < 10.5)
for flag, col, l in ((e.satellite > 0, OLD, "satellites"), (e.satellite == 0, OURS, "centrals")): ax.plot(*share(H[t & flag], e.quiet[t & flag], e.weight[t & flag], np.arange(11.4, 15.2, .35)), color=col, label=l)
ax.legend(); ax.set(title="Quiet share by surroundings, 10^10 M☉", ylim=(0, 1), xlabel="log mass of the halo lived in")
ax = a[6]; t = (e.eddington > .003) & (e.m > 8.5); cloud(ax, e.m[s], np.log10(e.blackHole[s]), e.weight[s], (8.5, 12), (3, 10)); xx = np.array([9, 11.5]); ax.plot(xx, 7.45 + 1.05 * (xx - 11), color=INK, label="active galaxies, R&V 2015"); ax.legend(loc="upper left"); ax.set(title="Black hole with mass", xlabel="log stellar mass", ylabel="log M☉")
ax = a[7]; bz = np.arange(-24, -15.9, .5); zc = (bz[1:] + bz[:-1]) / 2
for z, col in zip((4., 6., 8.), (OURS, OLD, THIRD)):
    if z in E: q = E[z]; ax.plot(zc, lg(np.histogram(q.muv, bz, weights=q.weight)[0] / .5), color=col, label=f"z = {z:g}")
for z, col, Ms, ph, al in ((4, OURS, -20.93, 1.69e-3, -1.69), (6, OLD, -20.93, .51e-3, -1.93), (8, THIRD, -20.63, .21e-3, -2.23)): x = 10 ** (-.4 * (zc - Ms)); ax.plot(zc, lg(.4 * np.log(10) * ph * x ** (al + 1) * np.exp(-x)), ":", color=col)
ax.legend(); ax.set(title="Ultraviolet light, dotted: Bouwens+ (PRIOR)", ylim=(-6.5, -1), xlabel="M$_{UV}$", ylabel="log number per Mpc³ per mag")
save(f, "6-together.png")

report["scatter of the sequence at 10^10, dex"] = {str(z): round(float(np.diff(running(q.m[~q.quiet], np.log10(q.sfr[~q.quiet]), q.weight[~q.quiet], np.array([9.75, 10.25]))[1][0, [0, 2]])[0] / 2), 2) for z, q in E.items() if z < 5}
report["spheroid share of all stars"] = round(float((e.weight * e.stars * e.bulge).sum() / (e.weight * e.stars).sum()), 2)
report["drawn"] = {str(z): [q.meta["n"], q.meta["us"]] for z, q in E.items()}
report["1 in how many merge or show it, above 10^10"] = {str(z): round(float((q.weight * (q.disturbed > .3))[q.m > 10].sum() / q.weight[q.m > 10].sum()), 3) for z, q in E.items()}
(out / "report.json").write_text(json.dumps(report, indent=1) + "\n"); print(json.dumps(report, indent=0))
