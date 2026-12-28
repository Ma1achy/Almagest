"""Light tables the pictures read: by layer coordinate for debris, by share of photons spent for nebulae."""
import numpy as np
from table import *
from plasma import *
import importance as im
from remnant import Remnant, MIXING
XR = {"O": (.0011, .0024), "Ne": (.0010, .00137), "Mg": (.0008, .00095), "Si": (.0006, .00069), "S": (.00045, .00053), "Ca": (.0003, .0004), "Fe": (.00015, .002)}
def debris(q, clump=2.5, rows=48):
    """[m, 14]: X-ray light of O Ne Mg Si S Ar+Ca Fe-L Fe-K(7 used), then O III, S II + Ar III, dust, 44Ti, Fe forbidden, all mass."""
    m = (np.arange(rows)) / (rows - 1); X = q.composition(m); tau, Te, rho = q.state(m, clump); out = np.zeros((rows, 14)); R = im.rates(1.); lk = im.rates(1e2, 3e3, 1e5, 1e7)
    for i in range(rows):
        ab = {e: v for e, v in im.by_number(X[i]).items() if e in NET and v > 1e-9}; mean = sum(v * MASS[e] for e, v in ab.items()); t = np.clip(tau[i] if np.isfinite(tau[i]) and tau[i] > 0 else 3e10, 3e9, 3e12)
        F = flow(R, ab, Te[i], 1., tmax=t, fixT=True, isobaric=False, steps=260); z = dict(F["zones"][-1]); z["vol"] = 1.; E = emit(R, F["a"], [z]); el = np.array([IONS[k][0] for k in E["ion"]]); g = lambda e, a, b: E["erg"][(el == e) & (E["um"] > a) & (E["um"] < b)].sum() / mean ** 2
        out[i, :7] = [g("O", .0010, .0030), g("Ne", .0008, .0015), g("Mg", .0006, .0010), g("Si", .0005, .0007), g("S", .0003, .0006), g("Ar", .0002, .0005) + g("Ca", .0002, .0004), g("Fe", .0009, .002) * 1. + 0]
        out[i, 7] = X[i, IDX["O"]] / MASS["O"]; out[i, 8] = (X[i, IDX["S"]] + X[i, IDX["Ar"]]) / 32; out[i, 9] = X[i, IDX["Mg"]] + X[i, IDX["Si"]] + .3 * X[i, IDX["C"]]
        out[i, 10] = X[i, IDX["Ti"]]; out[i, 11] = X[i, IDX["Fe"]]; out[i, 12] = X[i, IDX["Si"]]; out[i, 13] = g("Fe", .00015, .0003)
    return out, X
LINES = [("He II 4686", .4686, "He"), ("O III 5007", (.4959, .5007), "O"), ("H beta", .4861, "H"), ("H alpha", .6563, "H"), ("N II 6584", (.6549, .6585), "N"), ("S II 6716", (.6716, .6731), "S"), ("Ne III 3869", (.3869, .3968), "Ne"), ("He I 5876", .5876, "He"), ("O II 3727", (.3727, .37295), "O"),
         ("O IV 25.9", 25.9, "O"), ("Ne II+III", (12.81, 15.55), "Ne"), ("S III+IV", (10.51, 18.7), "S"), ("Ar II+III", (6.985, 8.99), "Ar"), ("C III] C IV", (.1908, .1549), "C")]
def shells(ab, Tstar, rows=64):
    """[share of photons spent, line]: light per n^2, from the photoionised solver; the rest of the row follows its zones."""
    R = im.rates(1e3, 3e3, 1e4); q = nebula(R, ab, blackbody(Tstar, 3e47), 3000, 1.2e17, 9e17, zones=220); u, L = [], []
    for z in q["zones"]:
        w = dict(z); w["vol"] = 1. / z["n"] ** 2; E = emit(R, q["a"], [w]); u.append(1 - z["left"]); L.append([pick(E, l[1], l[2]) for l in LINES])
    u, L = np.array(u), np.array(L); g = np.linspace(0, 1, rows); return np.stack([np.interp(g, u, L[:, k]) for k in range(L.shape[1])], 1), q
def write(path, head, tab):
    h = np.zeros(24, np.float32); h[:len(head)] = head; h[3], h[4] = tab.shape[1], tab.shape[0]
    with open(path, "wb") as f: f.write(h.tobytes()); f.write(np.ascontiguousarray(tab, np.float32).tobytes())
