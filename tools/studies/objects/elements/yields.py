"""What each kind of star returns. Typed from memory of the named sources (PRIOR), rounded to two figures: the tables
themselves could not be opened from this machine. tests/ holds them against remnants, solar shares and gamma rays."""
import numpy as np
from table import EL, IDX, SOLAR, MASS

# Share of each solar abundance made by core collapse / Type Ia / dying low-mass stars / r-process. H, He: see below.
# After the two-process fits (Weinberg+2019, Griffith+2019), s-process shares (Bisterzo+2014) and Kobayashi+2020. PRIOR.
SHARE = {
 "C": (.62, 0, .38, 0), "N": (.25, 0, .75, 0), "O": (1, 0, 0, 0), "F": (.5, 0, .5, 0), "Ne": (.99, 0, .01, 0), "Na": (.93, 0, .07, 0), "Mg": (1, 0, 0, 0),
 "Al": (.98, .02, 0, 0), "Si": (.80, .20, 0, 0), "P": (.93, .05, .02, 0), "S": (.74, .26, 0, 0), "Cl": (.85, .15, 0, 0), "Ar": (.70, .30, 0, 0), "K": (.85, .15, 0, 0),
 "Ca": (.66, .34, 0, 0), "Sc": (.9, .1, 0, 0), "Ti": (.75, .25, 0, 0), "V": (.5, .5, 0, 0), "Cr": (.45, .55, 0, 0), "Mn": (.28, .72, 0, 0), "Fe": (.46, .54, 0, 0),
 "Co": (.60, .40, 0, 0), "Ni": (.45, .55, 0, 0), "Cu": (.90, .05, .05, 0), "Zn": (.85, .13, .02, 0), "Se": (.65, 0, .10, .25), "Kr": (.40, 0, .45, .15), "Sr": (.20, 0, .72, .08), "Ba": (0, 0, .85, .15), "Eu": (0, 0, .06, .94)}
SOURCES = ["cc", "ia", "agb", "r"]
ZSUN_X = {e: SOLAR[e] * MASS[e] / sum(SOLAR[k] * MASS[k] for k in EL) for e in EL}     # solar mass fractions

# Ejecta by layer (Msun), from outside in, for a star that keeps its envelope. After Woosley & Weaver 1995, Rauscher+2002
# and Sukhbold+2016 for solar metallicity: 15 and 25 Msun columns; other masses interpolate in log mass. PRIOR.
LAYERS = ["envelope", "helium", "carbon-oxygen", "oxygen-neon", "oxygen-silicon", "silicon-sulphur", "nickel"]
CC = {  # layer: total mass, composition by mass fraction of what is new there
 15: dict(mass=[8.5, 1.35, .35, .45, .25, .10, .075], remnant=1.45),
 25: dict(mass=[5.5, 2.3, .85, 2.55, .80, .28, .11], remnant=1.9),
}
LAYER_X = {
 "helium": dict(He=.97, N=.013, C=.006, Ne=.0015, Na=.0002, O=.004),
 "carbon-oxygen": dict(He=.22, C=.36, O=.39, Ne=.022, Mg=.002),
 "oxygen-neon": dict(O=.70, Ne=.21, Mg=.055, Na=.0045, Al=.0055, C=.02, Si=.003, P=.0003),
 "oxygen-silicon": dict(O=.74, Si=.13, S=.06, Mg=.045, Ne=.004, P=.0012, Cl=.0004, Ar=.008, K=.0002, Ca=.004, Al=.003),
 "silicon-sulphur": dict(Si=.47, S=.30, Ar=.055, Ca=.045, Fe=.10, Cr=.009, Mn=.003, Ti=.0006, O=.017, Cl=.0004, K=.0003),
 "nickel": dict(Fe=.905, He=.05, Ni=.034, Co=.006, Ti=.0015, Zn=.0015, Cr=.0015, Ca=.0005),
}
FE_IS_NI56 = {"nickel": .97, "silicon-sulphur": .90}        # share of the iron that starts as nickel-56 (or iron-52)

# Type Ia: near the Chandrasekhar limit (delayed detonation / W7 kind) and a lighter double detonation. Msun, PRIOR.
IA = {
 "chandra": dict(layers=["carbon-oxygen", "silicon", "nickel", "stable iron"], mass=[.13, .42, .62, .20], X=[
   dict(O=.72, C=.17, Mg=.09, Si=.02), dict(Si=.42, S=.24, Ar=.045, Ca=.038, O=.10, Mg=.015, Fe=.13, Cr=.010, Mn=.002),
   dict(Fe=.965, Ni=.015, Co=.002, Si=.01, Cr=.003, S=.005), dict(Fe=.77, Ni=.165, Mn=.043, Cr=.022)], ni56=[0, .75, .97, .05]),
 "light": dict(layers=["helium ash", "carbon-oxygen", "silicon", "nickel"], mass=[.05, .10, .38, .53], X=[
   dict(He=.45, Ca=.12, Ti=.02, Cr=.05, Fe=.25, S=.05, Si=.06), dict(O=.75, C=.12, Mg=.09, Si=.04),
   dict(Si=.46, S=.27, Ar=.055, Ca=.05, O=.09, Fe=.07, Cr=.005), dict(Fe=.97, Ni=.018, Co=.001, Si=.006, Mn=.001, S=.004)], ni56=[.6, 0, .8, .98]),
}
# Radioactive masses (Msun). Ti44: SN 1987A 1.5e-4, Cas A 1.5-3.1e-4 (SECONDHAND, search extracts); the rest PRIOR.
RADIO = {"cc": dict(Ni56=.07, Ni57=.0033, Ti44=1.5e-4, Al26=5e-5, Fe60=2.5e-5), "ia": dict(Ni56=.60, Ni57=.018, Ti44=2e-5, Al26=0, Fe60=0)}

def vec(d): v = np.zeros(len(EL)); [v.__setitem__(IDX[e], x) for e, x in d.items()]; return v
SUN = vec(ZSUN_X); METAL = np.array([e not in ("H", "He") for e in EL])

def cc_layers(m, x0=None, kind="II"):
    """Element masses [layer, element] of a core collapse of m Msun born with mass fractions x0. kind II, IIb (little
    envelope), Ib (none), Ic (no helium either)."""
    x0 = SUN if x0 is None else x0; w = np.clip(np.log(m / 15) / np.log(25 / 15), -.75, 1.6)
    M = np.exp((1 - w) * np.log(CC[15]["mass"]) + w * np.log(CC[25]["mass"]))
    M[0] = max(m * (1 - .010 * (m - 8)) - 1.5 - M[1:].sum(), .5) if m < 30 else 2.
    if kind != "II": M[0] = .1 if kind == "IIb" else 0.
    if kind == "Ic": M[1] = .05
    out = np.zeros((len(LAYERS), len(EL)))
    env = x0.copy(); d = min(.06, env[0]); env[0] -= d; env[1] += d; cn = .35 * env[IDX["C"]]; env[IDX["C"]] -= cn; env[IDX["N"]] += cn * 14 / 12
    out[0] = env * M[0]
    heavy = x0 * METAL; heavy[[IDX[e] for e in "C N O".split()]] = 0
    for i, l in enumerate(LAYERS[1:], 1):
        v = vec(LAYER_X[l]); keep = heavy if i < 4 else heavy * 0; v = v / v.sum() * (1 - keep.sum()) + keep; out[i] = v * M[i]
    return out
def ia_layers(kind="chandra"):
    t = IA[kind]; return np.array([vec(x) / sum(x.values()) * m for x, m in zip(t["X"], t["mass"])])

# Dying stars of 0.9-8 Msun: surface at the end, at solar birth composition. Number ratios; after Karakas & Lugaro 2016
# and Ventura+2018 (PRIOR). Columns: birth mass, He/H, C/O, N/O, [s/Fe] of barium.
AGB = np.array([[.9, .095, .50, .16, 0.], [1., .098, .45, .19, 0.], [1.5, .105, .42, .25, .1], [2., .108, .95, .30, .55], [2.5, .112, 1.7, .33, .95], [3., .114, 2.2, .35, 1.05],
                [3.5, .116, 1.9, .36, .9], [4., .121, 1.2, .40, .6], [4.5, .128, .85, .55, .45], [5., .135, .60, .95, .35], [6., .143, .42, 1.35, .3], [7., .150, .38, 1.5, .25], [8., .152, .35, 1.4, .2]])
def dying(m, feh=0.):
    """Number abundances per H at the surface when the envelope leaves, from birth mass, [Fe/H]. Poorer stars dredge the
    same carbon into less oxygen, so C/O climbs and hot burning starts 0.5-1 Msun lower (Karakas 2014 trend, PRIOR)."""
    me = np.clip(m * (1 - .10 * feh) if m > 3.7 else m, .9, 8); he, co, no, s = (np.interp(me, AGB[:, 0], AGB[:, k]) for k in (1, 2, 3, 4))
    f = 10 ** feh; ab = {e: SOLAR[e] * (f if e not in ("H", "He") else 1) for e in EL}; ab["O"] *= 10 ** (-.3 * min(0, feh))
    ab["He"] = he * (.94 + .06 * f)
    o = ab["O"]; dredge = max(co - .45, 0) * SOLAR["O"]; ab["C"] = min(co, .45) * o + dredge
    ab["N"] = o * no; ab["Ne"] *= 1 + .35 * min(dredge / SOLAR["C"], 1.5); ab["F"] *= 1 + 2 * dredge / SOLAR["C"]
    big = 10 ** (s * (1 - .3 * feh)); [ab.__setitem__(e, ab[e] * (1 + (big - 1) * w)) for e, w in (("Se", .15), ("Kr", .45), ("Sr", .9), ("Ba", 1.))]
    return ab
