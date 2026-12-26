"""Elements, isotopes and the solar mix. Every number typed by hand from memory of the named source (PRIOR)."""
import numpy as np

# Every element to zinc, then the few heavier ones that show. Mass (u); 12 + log(X/H) of the present solar surface
# after Asplund, Amarsi & Grevesse 2021 (K, Cl, Ar, Ne, Kr: their recommended indirect values). PRIOR.
_T = """H 1.008 12.00|He 4.003 10.914|Li 6.94 3.26|Be 9.012 1.38|B 10.81 2.70|C 12.011 8.46|N 14.007 7.83|O 15.999 8.69
F 18.998 4.40|Ne 20.180 8.06|Na 22.990 6.22|Mg 24.305 7.55|Al 26.982 6.43|Si 28.085 7.51|P 30.974 5.41|S 32.06 7.12
Cl 35.45 5.31|Ar 39.948 6.38|K 39.098 5.07|Ca 40.078 6.30|Sc 44.956 3.14|Ti 47.867 4.97|V 50.942 3.90|Cr 51.996 5.62
Mn 54.938 5.42|Fe 55.845 7.46|Co 58.933 4.94|Ni 58.693 6.20|Cu 63.546 4.18|Zn 65.38 4.56|Se 78.97 3.35|Kr 83.798 3.12
Sr 87.62 2.83|Ba 137.33 2.27|Eu 151.96 0.52"""
ROWS = [r.split() for r in _T.replace("\n", "|").split("|")]
EL = [r[0] for r in ROWS]
Z = {e: z for e, z in zip(EL, list(range(1, 31)) + [34, 36, 38, 56, 63])}
MASS = {r[0]: float(r[1]) for r in ROWS}
SOLAR = {r[0]: 10 ** (float(r[2]) - 12) for r in ROWS}          # number per H
IDX = {e: i for i, e in enumerate(EL)}
TEN = ["He", "C", "N", "O", "Ne", "Mg", "Si", "S", "Ar", "Fe"]  # what abundances.ts carries

def mass_fractions(per_h):
    m = np.array([per_h.get(e, 0.0) * MASS[e] for e in EL])
    return m / m.sum()

# Radioactive isotopes: mean lives (days), lines (keV, photons per decay), energy per decay in gamma rays and in
# positrons and electrons (MeV), daughter. Half-lives 6.075 d, 77.24 d, 271.7 d, 59.1 yr, 7.17e5 yr, 2.62e6 yr. PRIOR.
LN2, YR = np.log(2), 365.25
ISO = {
    "Ni56": dict(tau=6.075 / LN2, a=56, to="Co56", egam=1.72, epos=0.0,
                 lines=[(158, .988), (270, .365), (480, .365), (750, .495), (812, .86), (1562, .14)]),
    "Co56": dict(tau=77.24 / LN2, a=56, to="Fe", egam=3.61, epos=0.12,
                 lines=[(511, .38), (847, .999), (1238, .665), (1771, .154), (2598, .170)]),
    "Ni57": dict(tau=1.48 / LN2, a=57, to="Co57", egam=1.9, epos=0.15, lines=[(127, .167), (1378, .817), (1920, .123)]),
    "Co57": dict(tau=271.7 / LN2, a=57, to="Fe", egam=0.122, epos=0.018, lines=[(14, .092), (122, .856), (136, .107)]),
    "Ti44": dict(tau=59.1 * YR / LN2, a=44, to="Ca", egam=2.29, epos=0.60,
                 lines=[(68, .93), (78, .964), (511, 1.89), (1157, .999)]),
    "Al26": dict(tau=7.17e5 * YR / LN2, a=26, to="Mg", egam=2.67, epos=0.45, lines=[(511, 1.63), (1130, .025), (1809, .998)]),
    "Fe60": dict(tau=2.62e6 * YR / LN2, a=60, to="Ni", egam=2.60, epos=0.18, lines=[(59, .02), (1173, .998), (1332, .9998)]),
}
MSUN, PC, MEV, KB, HC, LSUN = 1.989e33, 3.0857e18, 1.602e-6, 1.381e-16, 1.986e-16, 3.828e33

def decay_rate(iso, m0, t_days, parent=None, mp=0.0):
    """Decays per second at time t from m0 solar masses (plus mp of a parent) at t = 0 (Bateman)."""
    d = ISO[iso]; n0 = m0 * MSUN / (d["a"] * 1.6605e-24); t = np.asarray(t_days, float)
    n = n0 * np.exp(-t / d["tau"])
    if parent:
        p = ISO[parent]; np0 = mp * MSUN / (p["a"] * 1.6605e-24); lp, ld = 1 / p["tau"], 1 / d["tau"]
        n = n + np0 * lp / (ld - lp) * (np.exp(-t * lp) - np.exp(-t * ld))
    return n / (d["tau"] * 86400)
