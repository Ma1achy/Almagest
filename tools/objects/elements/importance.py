"""Which elements earn their keep? For every kind of object and band: who makes the light, and what leaving one out costs.

An object is rebuilt without the element (ionisation, temperature and colour all answer), then compared:
  dm   change of the band's brightness in magnitudes;   dE   CIELAB distance of its visible light at one exposure (L* = 70).
"mix" is the error when the element is kept but only through the source basis: its own scatter (0.10 dex in gas,
0.2 dex inside ejecta layers) times how strongly the light answers to it.
Below dE = 1 and 0.05 mag nobody sees it: those are the limits used here.
"""
import json, sys
import numpy as np
from table import EL, SOLAR, MASS, ISO, IDX, Z as NUC, MSUN, YR
import atoms as at
from plasma import (Rates, nebula, emit, blackbody, shock, flow, IONS, POS, NET, SPAN, CHARGE, freefree, ab_vec, EV, HC, shock_T)
from yields import cc_layers, ia_layers, dying, LAYERS, LAYER_X, IA, RADIO
from remnant import Remnant
BANDS = {"gamma": (0, 2.5e-5), "hard X": (1.24e-4, 6.2e-4), "soft X": (6.2e-4, 1.24e-2), "UV": (.0912, .38), "visible": (.38, .72), "near IR": (.72, 5), "mid IR": (5, 40), "far IR": (40, 1000), "radio": (1e3, 1e6)}
W = np.linspace(.38, .72, 171)
def _g(x, m, a, b): return np.exp(-.5 * ((x - m) / np.where(x < m, a, b)) ** 2)
def xyz(um):
    """CIE 1931 colour matching, multi-lobe fit of Wyman, Sloan & Shirley 2013 (PRIOR)."""
    l = np.asarray(um) * 1e3
    return np.array([1.056 * _g(l, 599.8, 37.9, 31.) + .362 * _g(l, 442., 16., 26.7) - .065 * _g(l, 501.1, 20.4, 26.2), .821 * _g(l, 568.8, 46.9, 40.5) + .286 * _g(l, 530.9, 16.3, 31.1), 1.217 * _g(l, 437., 11.8, 36.) + .681 * _g(l, 459., 26., 13.8)])
WHITE = xyz(W).sum(1)
def lab(XYZ, k):
    t = np.maximum(XYZ * k / WHITE * WHITE[1], 0); f = np.where(t > .008856, np.cbrt(t), 7.787 * t + 16 / 116); return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])
def delta_e(a, b):
    k = .4072 / max(a[1], 1e-99); return float(np.linalg.norm(lab(a, k) - lab(b, k)))   # L* = 70 for the full object, same exposure for both
# Recombination continuum of hydrogen with two-photon light, 1e-40 erg cm3/s/Hz at 1e4 K (Osterbrock table 4.7-4.9 kind). PRIOR.
_cw, _cg = np.array([.12, .20, .30, .3645, .3647, .40, .45, .50, .60, .70, .82, .8205, 1., 2., 5.]), np.array([.3, 20, 30, 62, 27, 23, 20, 17, 16, 17, 20, 12, 14, 25, 45.])
class Light:
    """Spectrum split by element: bands[element] (erg/s) and colour[element] (XYZ)."""
    def __init__(s): s.band = {b: {} for b in BANDS}; s.col = {}
    def line(s, um, erg, el):
        for b, (lo, hi) in BANDS.items():
            if lo <= um < hi: s.band[b][el] = s.band[b].get(el, 0) + erg
        if .37 < um < .75: s.col[el] = s.col.get(el, 0) + erg * xyz(um)
    def cont(s, um, per_um, el):
        for b, (lo, hi) in BANDS.items():
            w = (um >= lo) & (um < hi)
            if w.sum() > 1: s.band[b][el] = s.band[b].get(el, 0) + float(np.trapezoid(per_um[w], um[w]))
        s.col[el] = s.col.get(el, 0) + xyz(W) @ np.interp(W, um, per_um, left=0, right=0) * (W[1] - W[0])
    def total(s, b): return sum(s.band[b].values())
    def XYZ(s): return sum(s.col.values()) if s.col else np.zeros(3)
GRID = np.unique(np.concatenate([np.geomspace(1e-5, .1, 90), np.linspace(.1, .75, 260), np.geomspace(.75, 1e6, 160)]))
STARTS = [SPAN[e].start for e in NET]
def gather(R, a, zones, dust=None):
    L = Light(); E = emit(R, a, zones); hp = 0.
    for u, e, i in zip(E["um"], E["erg"], E["ion"]):
        if e > 0: L.line(u, e, IONS[i][0])
    nu = 2.998e14 / GRID
    acc = np.zeros((len(NET), len(GRID)))
    for z in zones:
        y = z["x"] * a * z["n"]; T = z["T"]; w = z["ne"] * z["vol"]; hv = np.exp(-np.minimum(4.7994e-11 * nu / T, 600))
        gff = np.maximum(.55 * np.log(1 + np.exp(np.minimum(17.7 + 1.5 * np.log(T) - np.log(nu), 50))), .2)
        acc += np.add.reduceat(y * CHARGE ** 2, STARTS)[:, None] * (6.84e-38 * T ** -.5 * w * hv * gff * nu / GRID)
        if T < 4e4: hp += (y[POS["H", 1]] + .81 * y[POS["He", 1]]) * w * (T / 1e4) ** -.6
    for e, c in zip(NET, acc):
        if c.max() > 0: L.cont(GRID, c, e)
    if hp: L.cont(GRID, np.interp(GRID, _cw, _cg, left=0, right=0) * 1e-40 * hp * nu / GRID, "H")
    if dust: L.line(*dust)
    return L
DEPLETE = {"C": .55, "O": .85, "Mg": .1, "Si": .1, "Fe": .03, "Al": .02, "Ca": .003, "Ti": .003, "Ni": .02, "Cr": .02, "Mn": .05, "Na": .4, "K": .3, "P": .6, "S": .8, "Co": .02}   # gas-phase share in ionised gas (Jenkins 2009 at F* = .5; others PRIOR)
def gasmix(ab, dep=1.): return {e: v * (1 - dep * (1 - DEPLETE.get(e, 1))) for e, v in ab.items() if e in NET}

_R = {}
def rates(*ne): return _R.setdefault(ne, Rates(ne))
def hii(ab): R = rates(30., 100., 300.); N = nebula(R, ab, blackbody(3.8e4, 1e49), 100, 1e18, 5e19); return gather(R, N["a"], N["zones"])
def pn(ab): R = rates(1e3, 3e3, 1e4); N = nebula(R, ab, blackbody(1.1e5, 3e47), 3000, 1.5e17, 9e17); return gather(R, N["a"], N["zones"])
def crab(ab):
    # Helium-rich filaments under synchrotron light, F_E ~ E^-1.8 photons.
    R = rates(300., 1e3, 3e3); N = nebula(R, ab, lambda E: 4.5e11 * (E / 13.6) ** -2.1, 1000, 0., 3e17, area=False); return gather(R, N["a"], N["zones"])
def old(ab):
    R = rates(1., 30., 300., 3e3); s = shock(R, ab, 130., 3.); L = gather(R, s["flow"]["a"], s["flow"]["zones"]); M = gather(R, s["slab"]["a"], s["slab"]["zones"]) if "slab" in s else Light(); return merge(L, M)
def merge(*Ls):
    O = Light()
    for L in Ls:
        for b in BANDS:
            for e, v in L.band[b].items(): O.band[b][e] = O.band[b].get(e, 0) + v
        for e, c in L.col.items(): O.col[e] = O.col.get(e, 0) + c
    return O
def knot(ab):
    # Hydrogen-free knot of a young core-collapse remnant: slow shock into dense ejecta.
    R = rates(1e2, 3e3, 1e5, 1e7); s = shock(R, ab, 120., 100.); L = gather(R, s["flow"]["a"], s["flow"]["zones"]); M = gather(R, s["slab"]["a"], s["slab"]["zones"]) if "slab" in s else Light(); return merge(L, M)
def hot(ab, T=2.0e7, tau=5e10, n=1.):
    R = rates(1.); F = flow(R, ab, T, n, tmax=tau / n, fixT=True, isobaric=False); z = dict(F["zones"][-1]); z["vol"] = 1.; return gather(R, F["a"], [z])
def cie(ab, T=2.5e6):
    R = rates(1.); a = ab_vec(ab); x = np.concatenate([at.equilibrium(e, T)[:, 0] for e in NET]); return gather(R, a, [dict(T=T, ne=float((x * a * CHARGE).sum()), n=1., x=x, vol=1.)])
def by_number(massfrac):
    v = {e: massfrac[IDX[e]] / MASS[e] for e in EL if massfrac[IDX[e]] > 0}; s = sum(v.values()); return {e: q / s for e, q in v.items()}
def xray_cc(ab): return hot(ab, 2.0e7, 1e11)
def xray_ia(ab): return hot(ab, 2.5e7, 3e10)
def _debris(ab, stage):
    a = ab_vec(ab); x = np.zeros(len(IONS))
    for e in NET:
        for j, w in stage(e).items(): x[SPAN[e].start + min(j, len(at.IP[e]))] += w
    return a, x
def powered(stage, T0, ne):
    """Unshocked debris, months to years after the explosion, kept warm by radioactive power; ion shares set by hand
    (PRIOR). It must radiate what it is given, so without an element the temperature moves until the light is the same."""
    ref = {}; R = rates(1e5, 1e6, 1e7)
    def power(a, x, T): i, f, k, h = R.at(T, ne); return float((x * a * R.pickn(R.cool, i, f, k, h)).sum()) * ne
    def g(ab):
        a, x = _debris(ab, stage); T = T0
        if "P" not in ref: ref["P"] = power(a, x, T0)
        elif abs(power(a, x, T0) / ref["P"] - 1) > 1e-9:
            lo, hi = 800., 4e4
            for _ in range(30): T = np.sqrt(lo * hi); lo, hi = (T, hi) if power(a, x, T) < ref["P"] else (lo, T)
        return gather(R, a, [dict(T=T, ne=ne, n=1., x=x, vol=1. / ne)])
    return g
ia_stage = lambda e: {1: .35, 2: .6, 3: .05} if e not in ("O", "C", "S", "Si", "Ar", "Ca") else {0: .2, 1: .8} if e in "OC" else {1: .8, 2: .2}
cc_stage = lambda e: {0: .9, 1: .1} if e in ("O", "H", "C", "N", "Ne", "Ar", "He") else {1: 1.} if e != "Mg" and e != "Na" else {0: .04, 1: .96}

def objects():
    sol = gasmix(SOLAR); pnc = dying(2.5); cr = {"H": 1., "He": 1.2, "C": 1.0e-3, "N": 1.2e-4, "O": 1.6e-3, "Ne": 5e-4, "S": 4e-5, "Ar": 1.5e-5, "Fe": 6e-5, "Ni": 2e-5, "Mg": 4e-5, "Si": 5e-5, "Ca": 2e-6, "Cl": 3e-7, "Na": 4e-6, "Al": 3e-6, "P": 5e-7, "K": 2e-7, "Cr": 6e-7, "Mn": 5e-7, "Ti": 1e-7}
    L = cc_layers(18, None, "IIb"); mid = L[3] + 2.5 * L[4] + 1.5 * L[5]; mix = L.sum(0); near = by_number(mix); near = {e: v for e, v in near.items() if e in NET}
    I = ia_layers("chandra"); ia_n = by_number(I.sum(0)); ia_l = dict(ia_n); fe = ia_l["Fe"]; ia_l["Fe"], ia_l["Co"] = .80 * fe, .20 * fe + ia_l["Co"]
    solN = {e: v for e, v in by_number(np.array([L[1:].sum(0)])[0]).items()}
    return {"star-forming region": (hii, sol, .10), "planetary nebula": (pn, {e: v * (DEPLETE.get(e, 1) if e not in ("C", "O", "S") else .8) for e, v in pnc.items() if e in NET}, .10),
      "old remnant (130 km/s shock)": (old, gasmix(SOLAR, .5), .10), "oxygen-rich knot": (knot, {e: v for e, v in by_number(mid).items() if e in NET}, .20), "Crab filament": (crab, cr, .15),
      "core-collapse debris, X-ray": (xray_cc, near, .20), "Ia debris, X-ray": (xray_ia, {e: v for e, v in ia_n.items() if e in NET}, .20), "swept-up shell, X-ray": (xray_cc, {e: v for e, v in SOLAR.items() if e in NET}, .10),
      "hot bubble or halo": (cie, {e: v * (.4 if e not in ("H", "He") else 1) for e, v in SOLAR.items() if e in NET}, .10),
      "Ia debris, day 250": (powered(ia_stage, 7500., 1e6), {e: v for e, v in ia_l.items() if e in NET}, .20), "core-collapse debris, day 300": (powered(cc_stage, 5000., 3e7), {e: v for e, v in solN.items() if e in NET}, .20)}

MUST = 1e-3         # a band holding less than this share of the object's light is not judged
def study(names=None):
    out = {}
    for name, (f, ab, sc) in objects().items():
        if names and name not in names: continue
        full = f(ab); allb = {b: full.total(b) for b in BANDS}; whole = sum(allb.values()); bands = [b for b in BANDS if allb[b] > MUST * whole]
        def err(L): return {b: float(abs(2.5 * np.log10(max(L.total(b), 1e-99) / allb[b]))) for b in bands}, delta_e(full.XYZ(), L.XYZ())
        sees = full.total("visible") > 1e-6 * whole; row = {}
        for e in ab:
            if ab[e] <= 0: continue
            if e == "H" and ab.get("H", 0) > .5: row[e] = dict(dm={b: 9. for b in bands}, dE=99., mix_dm=0, mix_dE=0); continue
            dm, dE = err(f({k: v for k, v in ab.items() if k != e})); sm, sE = err(f({k: v * (10 ** sc if k == e else 1) for k, v in ab.items()}))
            row[e] = dict(dm=dm, dE=dE if sees else 0., mix_dm=max(sm.values()), mix_dE=sE if sees else 0.)
        rank = {b: sorted(((e, v / allb[b]) for e, v in full.band[b].items() if v > .004 * allb[b]), key=lambda p: -p[1]) for b in bands}
        # Smallest set: drop the least important first for as long as the whole error stays invisible.
        keep = sorted(row, key=lambda e: max(row[e]["dE"], 20 * max(row[e]["dm"].values()))); kept = list(keep); gone = []; last = (0., 0.)
        for e in keep:
            dm, dE = err(f({k: v for k, v in ab.items() if k in kept and k != e}));
            if dE * sees < 1 and max(dm.values()) < .05: kept.remove(e); gone.append(e); last = (dE * sees, max(dm.values()))
        ten = f({k: v for k, v in ab.items() if k in ("H", "He", "C", "N", "O", "Ne", "Mg", "Si", "S", "Ar", "Fe")}); tm, tE = err(ten)
        out[name] = dict(bands={b: allb[b] / whole for b in bands}, rank=rank, leave=row, kept=sorted(kept, key=lambda e: NUC[e]), dropped=gone, kept_err=last, ten=dict(dm=tm, dE=tE * sees))
        print("\n##", name, {b: round(v, 3) for b, v in out[name]["bands"].items()}); [print("  %-8s" % b, " ".join("%s %.0f%%" % (e, 100 * v) for e, v in rank[b][:9])) for b in bands]
        print("  keep:", " ".join(out[name]["kept"]), "| error dE %.2f dm %.3f" % last, "| ten: dE %.1f, worst dm %.2f %s" % (tE * sees, max(tm.values()), max(tm, key=tm.get)))
        print("  out: ", " ".join("%s(%.1f,%.2f)" % (e, q["dE"], max(q["dm"].values())) for e, q in sorted(row.items(), key=lambda p: -p[1]["dE"] - 20 * max(p[1]["dm"].values())) if q["dE"] > .3 or max(q["dm"].values()) > .02)); sys.stdout.flush()
    return out
def _one(n):
    import io, contextlib; f = io.StringIO()
    with contextlib.redirect_stdout(f): r = study([n])
    return r, f.getvalue()
if __name__ == "__main__":
    from multiprocessing import Pool
    out = {}
    with Pool(4) as p:
        for r, text in p.imap(_one, list(objects())): out.update(r); print(text, end="", flush=True)
    json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "importance.json", "w"), indent=0, default=float)
