"""Bake the Groves, Dopita & Sutherland (2004, Paper I) dusty AGN narrow-line
region optical line ratios (wrt Hbeta) from the paper's TeX tables.

The TeX source is untrusted data: it is only read as text, never run. Run
with python3 -I from outside the refs tree:

  python3 -I tools/build/nebular/bake_agn_nlr.py <Groves2004_paperI.tex> <out.json>

Columns flagged by the physics check (Halpha/Hbeta outside 2.6-3.6, which
Case B at any NLR temperature forbids; the log U0 = -4 column of the printed
tables fails it) are dropped.
"""
import json, re, sys

tex = open(sys.argv[1], 'r', encoding='latin-1').read()
ZS = ['0.25', '0.5', '1', '2', '4']
ALPHAS = [-1.2, -1.4, -1.7, -2.0]
LOGU = [0.0, -1.0, -2.0, -3.0, -4.0]
# Row label pattern -> (name, air wavelength um, share of the row): doublets
# with a fixed atomic ratio are split; density-sensitive ones sit at their mean.
ROWS = [
    (r'\\oii\$\]\$ \$\\lambda\\lambda\$3727', [('OII3727', 0.37275, 1.0)]),
    (r'\\sii\$\]\$ \$\\lambda\\lambda\$4067', [('SII4070', 0.40717, 1.0)]),
    (r'\\oiii\$\]\$ \$\\lambda\$4363', [('OIII4363', 0.43632, 1.0)]),
    (r'\\heii\\ \$\\lambda\$4686', [('HeII4686', 0.46857, 1.0)]),
    (r'\\oiii\$\]\$ \$\\lambda\$4959', [('OIII4959', 0.49589, 1.0)]),
    (r'\\oiii\$\]\$ \$\\lambda\$5007', [('OIII5007', 0.50068, 1.0)]),
    (r'\\ni\$\]\$ \$\\lambda\$5200', [('NI5200', 0.51990, 1.0)]),
    (r'\\fevii\$\]\$ \$\\lambda\$6085', [('FeVII6087', 0.60870, 1.0)]),
    (r'\\oi\$\]\$ \$\\lambda\$6300', [('OI6300', 0.63003, 1.0)]),
    (r'H\$\\alpha\$ \$\\lambda\$6563', [('Ha', 0.65628, 1.0)]),
    # [NII] 6548 = 6583 / 3.05 (transition probabilities): the table lists 6583 only.
    (r'\\nii\$\]\$ \$\\lambda\$6583', [('NII6584', 0.65835, 1.0), ('NII6548', 0.65480, 1 / 3.05)]),
    (r'\\sii\$\]\$ \$\\lambda\\lambda\$6717', [('SII6724', 0.67240, 1.0)]),
    (r'\\oii\$\]\$ \$\\lambda\\lambda\$7318', [('OII7325', 0.73250, 1.0)]),
    # [SIII] 9532 / 9069 = 2.44 (transition probabilities).
    (r'\\siii\$\]\$ \$\\lambda\\lambda\$9069', [('SIII9069', 0.90686, 1 / 3.44), ('SIII9532', 0.95311, 2.44 / 3.44)]),
]

def num(s):
    s = s.replace('$', '').replace('{', '').replace('}', '').strip()
    return float(s)

def table(z):
    m = re.search(r'\\caption\{Dusty visible line ratios wrt H\$\\beta\$, \$' + re.escape(z) + r' \\times Z_\\odot\$', tex)
    end = tex.index('\\end{tabular}', m.end())
    body = tex[m.end():end]
    # Each header line names two alpha blocks; the rows follow the second name.
    blocks = body.split('$\\alpha = ')[2::2]
    out = {}
    for b, alpha in zip(blocks, ALPHAS[0::2]):
        for pat, parts in ROWS:
            r = re.search(pat + r'[^&]*&(.*?)\\\\', b)
            vals = [num(v) for v in r.group(1).split('&')]
            for half, a in ((vals[:5], alpha), (vals[5:10], ALPHAS[ALPHAS.index(alpha) + 1])):
                for name, um, share in parts:
                    out.setdefault(a, {}).setdefault(name, (um, [v * share for v in half]))
    return out

grid = {}
for z in ZS:
    grid[z] = table(z)

keep = []
for k, u in enumerate(LOGU):
    ok = all(2.6 < grid[z][a]['Ha'][1][k] < 3.6 for z in ZS for a in ALPHAS)
    if ok:
        keep.append(k)
names = [n for _, parts in ROWS for n, _, _ in parts]
waves = {n: um for _, parts in ROWS for n, um, _ in parts}
waves['Hb'] = 0.48613
ratio = {n: [[[round(grid[z][a][n][1][k], 6) for k in keep] for a in ALPHAS] for z in ZS] for n in names}
ratio['Hb'] = [[[1.0 for _ in keep] for _ in ALPHAS] for _ in ZS]
json.dump({
    'provenance': 'Groves, Dopita & Sutherland 2004, ApJS 153, 9 (astro-ph/0404175 TeX source), dusty radiation-pressure '
                  'dominated NLR models, n_H = 1000 cm^-3, visible line ratios wrt Hbeta; baked by tools/build/nebular/bake_agn_nlr.py. '
                  '[NII]6548 = 6583/3.05 and [SIII] 9532/9069 = 2.44 added from transition probabilities; columns failing '
                  'Case B Halpha/Hbeta 2.6-3.6 dropped.',
    'zSolar': [float(z) for z in ZS], 'alpha': ALPHAS, 'log10U0': [LOGU[k] for k in keep],
    'airUm': waves, 'ratioToHb': ratio,
}, open(sys.argv[2], 'w'), separators=(',', ':'))
print('kept log U0', [LOGU[k] for k in keep])
