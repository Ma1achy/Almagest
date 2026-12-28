"""Where each line shines, against the share s of ionising photons still unused, for a range of stars and ionisation strengths.
Writes ../tables/zones.json. Usage: zones.py [processes]"""
import json, sys, os, numpy as np; from multiprocessing import Pool; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from photo1d import *
SG = [1, .9, .8, .7, .6, .5, .4, .3, .2, .15, .1, .05, .02]; L = ['He2_4686', 'O3_5007', 'O2_3727', 'N2_6584', 'S2_6716', 'S2_6731', 'O1_6300', 'S3_9532']
def one(job):
    kind, T, r0, n, logQ = job; ab, cut = (ORION, 1e-3) if kind == 'hii' else (PN, 1.); s = slab(logQ, T, n, r0, ab, cut); r = ratios(s); w = s['r'] ** 2 * s['dr']; hb = s['Hb']; order = np.argsort(s['left']); f = lambda a: [round(float(x), 4) for x in np.interp(SG, s['left'][order], a[order])]
    O3 = s['O3'] / np.maximum(s['O2'] + s['O3'] + s['O4'], 1e-30); i = np.nonzero(O3 < .5 * O3.max())[0]; i = i[i > np.argmax(O3)]; ug = float((s['U'] * hb * w).sum() / (hb * w).sum())
    return dict(kind=kind, Tstar=T, logU=round(float(np.log10(ug)), 2), n=n, r0=r0, logQ=logQ, R=round(float(s['r'][-1]), 4), Te=round(float((s['T'] * hb * w).sum() / (hb * w).sum())), totals={k: round(float(v), 4) for k, v in r.items()}, s=SG, overHb={k: f(s[k] / hb) for k in L}, T=f(s['T']), s_O3half=round(float(s['left'][i[0]]), 3) if len(i) else None, s_He2half=round(float(s['left'][np.nonzero(s['He2'] < .5)[0][0]]), 3))
if __name__ == '__main__':
    J = [('hii', T, r0, n, 49.5) for T in (32000, 36000, 40000, 45000) for r0, n in ((1., 30), (2., 300), (.3, 5000))] + [('pn', T, r0, n, q) for T in (40000, 60000, 90000, 130000, 180000) for r0, n, q in ((.03, 5000, 47.5), (.1, 1000, 47.3), (.25, 200, 46.6))]
    with Pool(int(sys.argv[1]) if len(sys.argv) > 1 else 4) as p: R = p.map(one, J, 1)
    json.dump(R, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../tables/zones.json'), 'w'), indent=0)
    for a in R: print(a['kind'], a['Tstar'], a['logU'], 'Te', a['Te'], 'R', a['R'], 's(O3=1/2)', a['s_O3half'], 's(He2)', a['s_He2half'], {k: a['totals'][k] for k in ('He2_4686', 'O3_5007', 'O2_3727', 'N2_6584', 'S2_6716', 'S2_6731', 'O1_6300')}, flush=True)
