"""Who lives where: masses, light, types, groups, neighbours, pairs, from slice.ts dumps.
usage: check_people.py VOLUME_MPC3 REDSHIFT FILES.f64...   prints lines and returns a dict when imported"""
import sys
import json
from pathlib import Path
import subprocess
import numpy as np
from scipy.spatial import cKDTree

H = json.loads(subprocess.check_output(["node", Path(__file__).with_name("history.mjs")]))["hubbleOver100"]
COL = "id x y z M halo inside ms sfr kind dist tnext fuv nuv u g r i zb k".split()


def load(files):
    parts, n = [], 0
    for f in files:
        a = np.fromfile(f).reshape(-1, 20)
        a[:, 0] += n
        n = a[:, 0].max() + 1
        parts.append(a)
    A = np.concatenate(parts)
    return {c: A[:, i] for i, c in enumerate(COL)}


def schechter(m, M, *pairs):
    x = 10 ** (m - M)
    return np.log(10) * np.exp(-x) * sum(p * x ** (a + 1) for p, a in pairs)


def people(d, V, z=0.0):
    o = {}
    Mr = 4.65 - 2.5 * np.log10(d["r"])
    quiet = d["sfr"] - d["ms"] < -11
    big, sat, cen = d["ms"] > 10, d["inside"] > 0, d["inside"] == 0
    e = np.arange(9, 12.01, 0.25)
    mid = (e[1:] + e[:-1]) / 2
    n = np.histogram(d["ms"], e)[0] / V / 0.25
    o["mass function: log M*, ours, over Wright+ 2017"] = [(m, float(f"{a:.2e}"), round(a / b, 2)) for m, a, b in zip(mid, n, schechter(mid, 10.78, (2.93e-3, -0.62), (0.63e-3, -1.5)))]
    e = np.arange(-24.5, -16.9, 1.0)
    mid = (e[1:] + e[:-1]) / 2
    o["r light function: M_r, all, quiet, active"] = [(m, *(float(f"{np.histogram(Mr[s], e)[0][i] / V:.2e}") for s in (Mr < 9, quiet, ~quiet))) for i, m in enumerate(mid)]
    w = 10 ** d["ms"] * (d["ms"] > 9)
    k = d["kind"].astype(int)
    o["mass share E, S0, spiral and disc, rest"] = [round(w[np.isin(k, s)].sum() / w.sum(), 3) for s in ((3,), (2,), (0, 1, 8), (4, 5, 6, 7))]
    o["satellite share by log M* 9.25, 10.25, 11"] = [round(sat[abs(d["ms"] - m) < 0.25].mean(), 2) for m in (9.25, 10.25, 11)]
    o["quiet share by log M* 9.5 10 10.5 11"] = [round(quiet[abs(d["ms"] - m) < 0.2].mean(), 2) for m in (9.5, 10, 10.5, 11)]
    o["quiet share of satellites, same"] = [round(quiet[sat & (abs(d["ms"] - m) < 0.2)].mean(), 2) for m in (9.5, 10, 10.5, 11)]
    u, inv = np.unique(d["id"], return_inverse=True)
    M = np.zeros(len(u))
    M[inv] = d["M"]
    ns = np.bincount(inv, weights=(sat & big).astype(float), minlength=len(u))
    logM = (12, 12.5, 13, 13.5, 14, 14.5)
    o["satellites over 10^10 Suns by log halo 12 to 14.5"] = [round(ns[abs(M - a) < 0.2].mean(), 2) for a in logM]
    o["E + S0 share over 10^10 by log halo"] = [round(np.isin(k[big & (abs(d["M"] - a) < 0.2)], (2, 3)).mean(), 2) for a in logM]
    X = np.stack([d["x"], d["y"], d["z"]], 1)
    p = X[big]
    t = cKDTree(p)
    d5 = t.query(p, k=6)[0][:, 5]
    rho = 5 / (4 / 3 * np.pi * d5**3) / (big.sum() / V)
    q = np.quantile(rho, [0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.97, 1])
    o["type by density: over the mean, E, S0, spiral"] = [(round(float(np.sqrt(max(a, 1e-3) * b)), 2), *(round(np.isin(k[big][(rho >= a) & (rho <= b)], s).mean(), 2) for s in ((3,), (2,), (0, 1, 8)))) for a, b in zip(q[:-1], q[1:])]
    mw = cen & (d["M"] > 11.9) & (d["M"] < 12.4)
    L = cKDTree(X[d["ms"] > 10.4])
    r = L.query(X[mw], k=2)[0]
    nn = np.where(r[:, 0] < 1e-6, r[:, 1], r[:, 0])
    o["nearest galaxy over 10^10.4 to a Milky Way halo, Mpc: 5, 25, 50, 75 %"] = np.percentile(nn, [5, 25, 50, 75]).round(2).tolist()
    o["share with it at 0.5 to 1 Mpc"] = round(((nn > 0.5) & (nn < 1)).mean(), 3)
    ms, best = d["ms"][big], 0
    pr = cKDTree(p[:, :2]).query_pairs(20e-3 / H * (1 + z), output_type="ndarray")
    ok = (abs(ms[pr[:, 0]] - ms[pr[:, 1]]) < 0.48) & (abs(p[pr[:, 0], 2] - p[pr[:, 1], 2]) < 7)
    o["share over 10^10 in a pair (1:3, 20 kpc/h on the sky)"] = round(len(np.unique(pr[ok])) / big.sum(), 4)
    o["share over 10^10 disturbed; joining 1:4 within 1 Gyr"] = [round((d["dist"][big] > 0.5).mean(), 3), round((d["tnext"][big] < 1).mean(), 3)]
    # Hickson-like: four within 3 mag, all inside a circle of 100 kpc/h, none as bright within three times that
    bright = np.flatnonzero(Mr < -19.5)
    T, P = cKDTree(X[bright]), X[bright]
    near = T.query_ball_point(P, 0.1 / H * (1 + z))
    groups = {tuple(sorted(g)) for g in near if len(g) >= 4}
    lone = [g for g in groups if len(T.query_ball_point(P[list(g)].mean(0), 0.25 / H * (1 + z))) <= len(g)]
    o["compact groups per Mpc^3; share of galaxies over M_r -19.5 in them"] = [float(f"{len(lone) / V:.1e}"), round(len({i for g in lone for i in g}) / len(bright), 4)]
    o["star formation, log Msun/yr/Mpc^3"] = round(float(np.log10((10 ** d["sfr"]).sum() / V)), 2)
    return o


if __name__ == "__main__":
    for k, v in people(load(sys.argv[3:]), float(sys.argv[1]), float(sys.argv[2])).items():
        print(k + ":", v)
