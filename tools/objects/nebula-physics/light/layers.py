"""How far apart the coloured layers look on the sky. A round shell of gas from r0 to where the light runs out (or is cut at a
share `cut` of the photons left), seen from outside: light-weighted mean projected radius of each line over that of H-beta. Writes ../tables/layers.json."""
import json, os, sys, numpy as np; from multiprocessing import Pool; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from photo1d import *
def mean_r(s, line, keep): w = (s[line] * s['r'] ** 2 * s['dr'])[keep]; return (w * s['r'][keep]).sum() / w.sum()          # the projected mean is pi/4 of this for every line, so ratios agree
def one(j):
    T, hollow, cut, n = j; Q = 47.3; Rs = (3 * 10 ** Q / (4 * np.pi * 2.6e-13 * n * n)) ** (1 / 3) / PC; r0 = Rs * hollow / (1 - hollow ** 3) ** (1 / 3); s = slab(Q, T, n, r0, PN); k = s['left'] >= cut; hb = mean_r(s, 'Hb', k); tot = lambda l: float((s[l] * s['r'] ** 2 * s['dr'])[k].sum()); b = tot('Hb')
    return {k: float(v) for k, v in dict(Tstar=T, hollow=hollow, cut=cut, He2=round(mean_r(s, 'He2_4686', k) / hb, 3), O3=round(mean_r(s, "O3_5007", k) / hb, 3), N2=round(mean_r(s, 'N2_6584', k) / hb, 3), S2=round(mean_r(s, 'S2_6731', k) / hb, 3), N2_over_O3=round(mean_r(s, 'N2_6584', k) / mean_r(s, 'O3_5007', k), 3), O3_Hb=round(tot('O3_5007') / b, 2), N2_Hb=round(tot('N2_6584') / b, 2), He2_Hb=round(tot("He2_4686") / b, 3)).items()}
if __name__ == '__main__':
    J = [(T, h, c, 800) for T in (50000, 100000, 150000) for h in (.2, .5, .75) for c in (0., .15)]
    with Pool(int(sys.argv[1]) if len(sys.argv) > 1 else 3) as p: R = p.map(one, J, 1)
    json.dump(R, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../tables/layers.json'), 'w'), indent=0); [print(a) for a in R]
