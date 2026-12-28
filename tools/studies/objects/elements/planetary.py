"""Composition of planetary nebulae from the star that made them (yields.dying), and the population's distribution."""
import numpy as np
from table import SOLAR, EL, MASS, IDX
from yields import dying
def initial_final(m): return np.where(m < 2.85, .08 * m + .489, np.where(m < 3.6, .187 * m + .184, .107 * m + .471))    # Cummings+2018 PRIOR
def life(m): return 10. * np.asarray(m, float) ** -2.7                                                                    # Gyr
def seen(m):
    """Relative time a nebula stays visible: heavy cores fade in centuries, light ones leave the giant branch too slowly (PRIOR)."""
    mf = initial_final(np.asarray(m, float)); return np.exp(-(mf - .57) / .09) * (1 / (1 + np.exp(-(m - 1.05) / .06)))
def population(n=4000, seed=1, bright=True, feh_mean=0., feh_sig=.15, age_max=11., sfr_tau=1e9, scatter=.08):
    """bright=True picks nebulae as surveys of bright ones do; False gives every nebula alive."""
    g = np.random.default_rng(seed); m = np.exp(g.uniform(np.log(.95), np.log(8), n * 6)); w = m ** -1.3 * seen(m) * (np.exp((initial_final(m) - .57) / .09) if bright else 1) * np.exp(np.minimum(life(m), 99) / sfr_tau) * (life(m) < age_max); m = g.choice(m, n, p=w / w.sum())
    fe = feh_mean + feh_sig * g.standard_normal(n) - .02 * life(m); hot = g.random(n) < .12                 # the hot share: mergers and companions, nitrogen-rich without a heavy star
    out = {k: np.zeros(n) for k in ("He", "NO", "CO", "O", "Ar", "Ne", "Ba")}
    for i in range(n):
        a = dying(5.2 if hot[i] and m[i] > 1.3 else m[i], fe[i]); d = 10 ** (scatter * g.standard_normal(6))
        out["He"][i], out["NO"][i], out["CO"][i] = a["He"] * d[0] ** .4, a["N"] / a["O"] * d[1] ** 1.6, a["C"] / a["O"] * d[2] ** 1.6
        out["O"][i], out["Ar"][i], out["Ne"][i], out["Ba"][i] = a["O"] * d[3], a["Ar"] * d[4], a["Ne"] * d[5], a["Ba"]
    return dict(m=m, feh=fe, hot=hot, **out)
def shells(m, feh=0.):
    """(inner, halo) composition: the halo keeps what the surface was before the last, richest pulses."""
    a, b = dying(m, feh), dying(max(.95, min(m, 1.3)), feh); return a, {e: .35 * a[e] + .65 * b[e] for e in EL}
def born_again(ab):
    """Hydrogen-poor knots of a late flash (Abell 30 kind): per helium atom. PRIOR."""
    return {"He": 1., "C": .12, "N": .02, "O": .08, "Ne": .04, "Mg": 4e-4, "S": 1.5e-4, "Ar": 3e-5, "Fe": 2e-4, "H": .02, "Si": 4e-4}
def bipolar_odds(NO, HeH): return np.where((NO > .8) | (HeH > .125), .60, .18)       # chance only, never forced (Manchado+2000, Phillips 2001 trend, PRIOR)
if __name__ == "__main__":
    [(lambda p, t1: print("bright" if b else "all", "mean He/H %.3f N/O %.2f C/O %.2f O/H %.2e" % tuple(p[k].mean() for k in ("He", "NO", "CO", "O")), "type I %.2f" % t1.mean(), "C-rich %.2f" % (p["CO"] > 1).mean(), "median N/O %.2f" % np.median(p["NO"]), "m", np.median(p["m"])))(p, p["NO"] > .8) for b in (True, False) for p in [population(bright=b)]]
    for m in (1, 1.5, 2, 3, 4, 5, 6): a = dying(m); print(m, "He %.3f C/O %.2f N/O %.2f Ne %.1e Kr %.1e" % (a["He"], a["C"] / a["O"], a["N"] / a["O"], a["Ne"], a["Kr"]))
