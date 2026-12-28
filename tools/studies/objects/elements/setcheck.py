"""The recommended lists tried whole on every object, and what real scatter costs when an element is only carried by the mix."""
import json, sys
import numpy as np
import importance as im
UNION = "H He C N O Ne Na Mg Si S Ar Ca Fe Co Ni".split()
def one(n):
    f, ab, sc = im.objects()[n]; full = f(ab); al = {b: full.total(b) for b in im.BANDS}; tot = sum(al.values()); vis = full.total("visible") > 1e-6 * tot; g = np.random.default_rng(3)
    def err(q): L = f(q); d = {b: abs(2.5 * np.log10(max(L.total(b), 1e-99) / al[b])) for b in al if al[b] > im.MUST * tot}; b = max(d, key=d.get); return round(im.delta_e(full.XYZ(), L.XYZ()) * vis, 2), round(float(d[b]), 3), b
    s = [err({e: v * (10 ** (sc * g.standard_normal()) if e != "H" else 1) for e, v in ab.items()}) for _ in range(6)]
    return n, dict(union=err({e: v for e, v in ab.items() if e in UNION}), scatter_dex=sc, scatter=(round(float(np.median([q[0] for q in s])), 2), round(float(np.median([q[1] for q in s])), 3)))
if __name__ == "__main__":
    from multiprocessing import Pool
    with Pool(3) as p: r = dict(p.map(one, list(im.objects())))
    json.dump(r, open("setcheck.json", "w"), indent=0); [print("%-32s union dE %.2f dm %.3f (%s) | all elements scattered by %.2f dex: dE %.1f dm %.2f" % (n, *q["union"], q["scatter_dex"], *q["scatter"])) for n, q in r.items()]
