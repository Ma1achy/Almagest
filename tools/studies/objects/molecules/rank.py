"""How much of what is seen is due to molecules, where it can be worked out here: writes ranking.json. Run: python rank.py"""
import json
import numpy as np
import matter as m, chem as c, bands as bd, solve as so, scene as S, sheets as s
R = {}
# ---- an edge of a cloud face-on: columns of light with depth, n = 1e4, several fields
def edge(n, G0, dAv=.02, Av1=12.):
    A = np.arange(dAv / 2, Av1, dAv); N = NC = 0.; rows = []; ab = dict(C=S.CAB, O=S.OAB)
    for a in A:
        g = G0 * np.exp(-1.8 * a); p = c.partition(n, g, a, ab, N, NC); T = c.pdr_T(n, g, 2 * p["H2"], p["C+"], p["O"], a); dN = dAv * 1.87e21; N += p["H2"] * dN; NC += p["CO"] * dN; rows.append((g, T, 2 * p["H2"], p["C+"], p["C"], p["CO"], p["O"], p["ice"]["H2O"], p["ice"]["CO2"], p["ice"]["CO"], a, dN))
    return np.array(rows).T
def edge_light(n, G0):
    g, T, x, cp, cn, co, o, i1, i2, i3, a, dN = edge(n, G0); h = c.h2_lines(T, np.full_like(T, n), x, c.PUMP * c.R_H2 * n * (1 - x), S.H2ON).T @ S.WH2.T; B = len(S.LINE_BANDS); ext = lambda b: np.exp(-S.KEXT[b] * .921 * a)
    lu = np.log10(np.maximum(g / 1.14, .1)); out = {}
    for b in range(B):
        d = [np.exp(np.interp(lu, S.DU, np.log(S.DB[k, :, b] + 1e-60))) for k in (0, 1)]; H = (h[:, b] * ext(b) * dN).sum(); P, Q = ((q * ext(b) * dN).sum() for q in d)
        if P + H > 1e-60: out[S.LINE_BANDS[b]] = dict(H2=H / (H + P), PAH=max(P - Q, 0) / (H + P))
    cH = 7.6e-10 * (T / 100) ** .14 * (1 - x) + 3.8e-10 * (T / 100) ** .14 * x / 2; f = so.two_level(n * cH, 2.3e-6, 2 * np.exp(-91.2 / T), 0); C2 = (f * cp * 2.3e-6 * 1.26e-14 * dN).sum()
    q1, q2 = 9.2e-11 * (T / 100) ** .67 * n, 4.3e-11 * (T / 100) ** .8 * n; p1, p2 = so.three_level(None, .6 * np.exp(-227.7 / T), .2 * np.exp(-326.6 / T), q1, q2, q2, 8.9e-5, 1e-10, 1.75e-5); O1 = (p1 * o * 8.9e-5 * 3.14e-14 * dN).sum()
    X = np.maximum(co * n * dN / dN / S.PC / 1.9, 1e3); r = so.rotor_lines(T, np.maximum(n * x / 2, 1), np.maximum(co * n * S.PC / 3.8, 1e11), S.E_, S.NU, S.A_, S.QR)[0].sum(1); CO = (r * co * dN).sum(); H2 = (c.h2_lines(T, np.full_like(T, n), x, c.PUMP * c.R_H2 * n * (1 - x)).sum(0) * dN).sum()
    tot = C2 + O1 + CO + H2; out["cooling"] = {k: v / tot for k, v in (("C+ 158", C2), ("O 63", O1), ("CO rotation", CO), ("H2", H2))}; out["columns"] = dict(CO=(co * dN).sum(), H2O_ice=(i1 * dN).sum(), CO2_ice=(i2 * dN).sum(), CO_ice=(i3 * dN).sum(), H2=(x * dN).sum() / 2)
    out["ice_depth"] = {k: float(N_ * m.ICE[k][1] / m.ICE[k][2]) for k, N_ in (("H2O", (i1 * dN).sum()), ("CO2", (i2 * dN).sum()), ("CO", (i3 * dN).sum()))}; return out
R["edge"] = {f"n{n:g}_G{g:g}": edge_light(n, g) for n, g in ((1e3, 30.), (1e4, 1e3), (1e5, 1e4), (1e3, 1.))}
# ---- cold diffuse gas: line widths taken from starlight at A_V = 1
NH2 = .5 * .5 * 1.87e21; R["diffuse"] = {k: dict(mA=8.85e-13 * (um * 1e-4) ** 2 * f * a * NH2 * 1e11, broad_share=float(8.85e-13 * (um * 1e-4) ** 2 * f * a * NH2 / (.1 * um * 1e-4))) for k, (um, f, a) in m.DIFFUSE.items()}
# ---- H-minus against electron scattering and hydrogen in stars (John 1988 bound-free fit, one electron pressure)
def hminus_bf(um): d = 1 / um - 1 / 1.6419; q = np.maximum(d, 0); return 1e-18 * um ** 3 * q ** 1.5 * sum(a * q ** (i / 2) for i, a in enumerate((152.519, 49.534, -118.858, 92.536, -34.194, 4.982)))
def hminus(um, T, Pe): return hminus_bf(um) * .750 * T ** -2.5 * np.exp(1.4388e4 / 1.6419 / T) * Pe * (1 - np.exp(-1.4388e4 / um / T))          # cm2 per H atom
def paschen(um, T): return sum(7.9e-18 * n * (um / (.09118 * n * n)) ** 3 * n * n * np.exp(-157800 * (1 - 1 / n ** 2) / T) * (um < .09118 * n * n) for n in range(2, 8)) * (1 - np.exp(-1.4388e4 / um / T))
R["hminus"] = {f"{T}": dict(share=float(hminus(.55, T, pe) / (hminus(.55, T, pe) + paschen(.55, T) + 6.65e-25 * pe / (m.K * T) / (1e5 / (m.K * T)))), per_H=float(hminus(.55, T, pe))) for T, pe in ((3500, .1), (4500, 1.), (5800, 15.), (7500, 60.), (9500, 150.))}
# ---- bands of TiO in a cool star, from the star library already in the engine is preferred; here a black body cut by band depths (PRIOR depths of an M4 star)
TIO = ((.476, .02, .45), (.495, .02, .5), (.517, .025, .55), (.545, .025, .5), (.567, .02, .4), (.595, .03, .5), (.625, .035, .55), (.668, .03, .5), (.710, .03, .6), (.767, .03, .45), (.845, .03, .35), (.89, .04, .3))
def cool(um, T): f = um ** -3 / np.expm1(14388 / um / T); w = np.ones_like(um); [w.__imul__(1 - d * ((um > a - .003) & (um < a + b)) * (1 - (um - a) / b * .6)) for a, b, d in TIO]; return f, f * w
R["tio"] = {}
for b in ("sdss.g", "sdss.r", "sdss.i", "sdss.z"): x, t, cc = bd.CURVES[b]; u = np.linspace(x[0], x[-1], 4000); T_ = np.interp(u, x, t) / u; f, w = cool(u, 3200.); R["tio"][b] = float(-2.5 * np.log10((w * T_).sum() / (f * T_).sum()))
json.dump(R, open("ranking.json", "w"), indent=1, default=float)
if __name__ == "__main__":
    for k, v in R.items(): print(k, json.dumps(v, default=lambda q: float(q)).replace('"', "")[:2600])
