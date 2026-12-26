"""The parts of the ranking that are not hot gas: gamma rays, X-ray absorption, dust, cool stars, new heavy elements."""
import numpy as np
from table import SOLAR, MASS, ISO, Z as NUC, YR, MSUN, decay_rate, MEV
from yields import RADIO
import importance as im

def gamma(kind, t_days, M_ej, E51):
    """Photon rate (1/s) by isotope that gets out. Escape: exp(-tau), tau = 0.03 cm2/g x column of a uniform ball."""
    r = RADIO[kind]; v = np.sqrt(10 * E51 * 1e51 / (3 * M_ej * MSUN)); tau = .03 * 3 * M_ej * MSUN / (4 * np.pi * (v * t_days * 86400) ** 2); out = {}
    for i, d in ISO.items():
        p = {"Co56": ("Ni56", r["Ni56"]), "Co57": ("Ni57", r["Ni57"])}.get(i); n = decay_rate(i, r.get(i, 0), t_days, *(p or (None, 0)))
        out[i] = float(n * sum(f for _, f in d["lines"]) * np.exp(-tau))
    return out, tau
def heating(kind, t_days, M_ej, E51):
    """Power (erg/s) deposited in the debris by isotope: gamma rays trapped by 1 - exp(-tau), positrons kept."""
    r = RADIO[kind]; _, tau = gamma(kind, t_days, M_ej, E51); out = {}
    for i, d in ISO.items():
        p = {"Co56": ("Ni56", r["Ni56"]), "Co57": ("Ni57", r["Ni57"])}.get(i); n = decay_rate(i, r.get(i, 0), t_days, *(p or (None, 0)))
        out[i] = float(n * MEV * (d["egam"] * -np.expm1(-tau) + d["epos"]))
    return out
EDGE = dict(H=.0136, He=.0246, C=.284, N=.410, O=.543, Ne=.870, Na=1.07, Mg=1.305, Al=1.56, Si=1.84, P=2.15, S=2.47, Cl=2.82, Ar=3.21, K=3.61, Ca=4.04, Ti=4.97, Cr=5.99, Mn=6.54, Fe=7.11, Co=7.71, Ni=8.33, Zn=9.66)
def xray_abs(keV):
    """Cross-section per hydrogen by element (cm2). K shell: 3.3e-17/Z^2 cm2 at the edge, falling as E^-2.9 (fits the known
    C, O, Fe edges within 15 %, PRIOR); Fe and Ni L shell 8e-19 at 0.72 keV; H and He with their high-energy fall-off."""
    o = {}
    for e, k in EDGE.items():
        s = 0.
        if e == "H": s = 6.3e-18 * (k / keV) ** 3.35 * 1.6
        elif e == "He": s = 7.4e-18 * (.0246 / keV) ** 3.1 * 1.6
        else:
            if keV >= k: s += 3.3e-17 / NUC[e] ** 2 * (k / keV) ** 2.9
            if NUC[e] >= 19:
                l = .72 * (NUC[e] / 26) ** 2.4
                if keV >= l: s += 8e-19 * (l / keV) ** 2.7
            elif NUC[e] >= 11 and keV < k: s += 1.2e-18 * (NUC[e] / 14) ** 1.5 * (.12 / keV) ** 2.6     # L shell of Na-Ar
        o[e] = s * SOLAR[e]
    return o
def dust():
    """What each element does for dust: mass per H atom with the oxygen it brings, and the light lost if it is absent.
    Silicate MgFeSiO4-like plus carbon; V-band extinction 60 % silicate, 40 % carbon (Hensley & Draine 2021 kind, PRIOR)."""
    solid = {"C": .45 * 2.95e-4, "Mg": .9 * 5.3e-5, "Si": .9 * 4.5e-5, "Fe": .97 * 4.4e-5, "O": 1.9e-4, "S": .3 * 1.7e-5, "Al": .98 * 3.4e-6, "Ca": .99 * 3.2e-6, "Ni": .97 * 2.0e-6, "Cr": .95 * 5e-7, "Mn": .9 * 3.3e-7, "Na": .5 * 2.1e-6, "Ti": .99 * 1.0e-7, "P": .4 * 3.2e-7}
    m = {e: n * MASS[e] for e, n in solid.items()}; tot = sum(m.values()); share = {e: v / tot for e, v in m.items()}
    sil = {e: v for e, v in m.items() if e != "C"}; st = sum(sil.values()); o = m["O"]
    need = {"Si": 1., "O": 1., "Mg": (m["Mg"] + .45 * o) / st, "Fe": (m["Fe"] + .20 * o) / st}      # share of the silicate that cannot form without it
    ext = {e: .60 * need.get(e, m[e] / st) for e in sil}; ext["C"] = .40
    return share, ext
# Cool stars at fixed effective temperature: magnitudes of B, V, R the element's lines and bands take out (atoms, and the
# molecules it is the scarcer partner of). ESTIMATE from memory of the solar atlas and band strengths: the least certain table here.
STAR = {
 "Sun-like (5770 K)": (5770, {"H": (.03, .01, .02), "C": (.035, .004, .002), "N": (.012, .001, 0), "Na": (.001, .004, .001), "Mg": (.012, .012, .002), "Si": (.004, .003, .002), "Ca": (.022, .006, .006), "Ti": (.018, .006, .002), "Cr": (.014, .005, .001), "Mn": (.008, .002, 0), "Fe": (.150, .045, .020), "Co": (.004, .001, 0), "Ni": (.009, .006, .003), "Al": (.002, 0, 0), "V": (.003, .001, 0), "K": (0, 0, .0005), "Sr": (.0015, 0, 0), "Ba": (.001, .0005, .0002), "Eu": (.0003, 0, 0), "O": (0, 0, .002)}),
 "red giant (4300 K)": (4300, {"H": (.005, .002, .01), "C": (.13, .015, .02), "N": (.05, .003, .015), "Na": (.004, .015, .004), "Mg": (.04, .05, .004), "Si": (.006, .003, .003), "Ca": (.09, .02, .015), "Ti": (.07, .03, .02), "Cr": (.05, .02, .004), "Mn": (.03, .008, .003), "Fe": (.33, .11, .05), "Co": (.015, .006, .003), "Ni": (.02, .014, .008), "Al": (.008, 0, 0), "V": (.015, .012, .008), "K": (0, 0, .002), "Sr": (.003, 0, 0), "Ba": (.003, .002, .001), "Eu": (.0008, 0, 0)}),
 "cool giant (3300 K)": (3300, {"Ti": (.9, 1.6, 1.0), "O": (.9, 1.6, 1.0), "V": (.02, .06, .08), "Fe": (.45, .15, .05), "Ca": (.20, .05, .02), "Na": (.02, .07, .01), "Mg": (.05, .06, .01), "Cr": (.08, .03, .01), "C": (.05, .02, .01), "Mn": (.05, .01, 0), "K": (0, 0, .01), "Ba": (.004, .003, .001), "Ni": (.02, .01, .01), "Co": (.02, .01, 0)}),
 "carbon star (2900 K)": (2900, {"C": (3.0, 1.6, .7), "N": (.5, .3, .4), "Na": (.02, .15, .01), "Fe": (.3, .1, .04), "Ca": (.2, .04, .01), "Si": (.4, .1, .02), "Ba": (.01, .015, .005), "Sr": (.01, .002, .001), "Ti": (.03, .02, .01), "Cr": (.05, .02, .005), "K": (0, 0, .01)}),
}
def star_errors():
    out = {}
    for name, (T, t) in STAR.items():
        B = 1 / im.W ** 5 / np.expm1(14388. / im.W / T); base = np.zeros(len(im.W)); row = {}
        prof = lambda q: np.interp(im.W, [.38, .44, .55, .64, .72], [q[0] * 1.2, q[0], q[1], q[2], q[2]])
        for q in t.values(): base += prof(q)
        full = im.xyz(im.W) @ (B * 10 ** (-.4 * base))
        for e, q in t.items():
            less = im.xyz(im.W) @ (B * 10 ** (-.4 * (base - prof(q)))); mix = im.xyz(im.W) @ (B * 10 ** (-.4 * (base + .12 * prof(q))))   # +0.10 dex on the flat part of the curve of growth: about 12 %
            row[e] = (max(q), im.delta_e(full, less), im.delta_e(full, mix))
        out[name] = row
    return out
if __name__ == "__main__":
    print("## gamma lines, share by isotope")
    for k, M, E in (("cc", 15 * .8, 1.), ("cc", 3.6, 2.), ("ia", 1.38, 1.3)):
        for t in (20, 60, 200, 600, 1500, 20 * YR, 340 * YR, 1e4 * YR, 1e6 * YR):
            g, tau = gamma(k, t, M, E); s = sum(g.values()); h = heating(k, t, M, E); hs = sum(h.values()); f = lambda d, s: " ".join("%s %.0f%%" % (a, 100 * v / s) for a, v in sorted(d.items(), key=lambda p: -p[1]) if v > .01 * s)
            print("  %s M=%.1f t=%-8.3g d tau %.2g photons/s %.2e | %s || heat %.2e | %s" % (k, M, t, tau, s, f(g, s), hs, f(h, hs)))
    g = lambda i, m: m * MSUN / (ISO[i]["a"] * 1.66e-24) / (ISO[i]["tau"] * 86400); print("## Milky Way: 26Al 2 Msun, 60Fe %.2f Msun if made at the yield ratio; flux ratio 1173/1809 keV %.2f" % (2 * .5 * 2.62 / .717, (RADIO["cc"]["Fe60"] / 60) / (RADIO["cc"]["Al26"] / 26)))
    print("## X-ray absorption, share by element"); 
    for k in (.2, .35, .6, 1., 2., 5., 8.): a = xray_abs(k); s = sum(a.values()); print("  %.2f keV sigma/H %.2e " % (k, s), " ".join("%s %.0f%%" % (e, 100 * v / s) for e, v in sorted(a.items(), key=lambda p: -p[1]) if v > .015 * s))
    sh, ex = dust(); print("## dust mass share", {e: round(v, 3) for e, v in sorted(sh.items(), key=lambda p: -p[1])}); print("   A_V lost per magnitude", {e: round(v, 3) for e, v in sorted(ex.items(), key=lambda p: -p[1])})
    print("## stars: (largest band mag, dE left out, dE at +0.1 dex)"); [print("  ", n, " ".join("%s(%.3f,%.1f,%.2f)" % (e, *q) for e, q in sorted(r.items(), key=lambda p: -p[1][1]))) for n, r in star_errors().items()]
