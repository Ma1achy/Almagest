"""Bake Draine & Li (2007) single-intensity dust emission spectra for the
brick volume's dust IR field function (S4).

Reads Uumin/Uumin_umin_MW3.1_{00..60}.txt (dust heated by one MMP83
intensity U; untrusted data, parsed as numbers only) and writes, per
(log U, q_PAH), the emitted spectrum per unit emitted power,
log10(L_nu / P) in Hz^-1, on a log-lambda grid from 1 to 1000 um, plus the
power per H at each node. Run with python3 -I from outside the refs tree:

  python3 -I tools/build/nebular/bake_dust_ir.py <DL07spec dir> <out.json>
"""
import json, math, os, sys

src, out = sys.argv[1], sys.argv[2]
MODELS = ['00', '10', '20', '30', '40', '50', '60']
Q_PAH = [0.47, 1.12, 1.77, 2.50, 3.19, 3.90, 4.58]  # per cent (DL07 README)
N = 160
LAM = [10 ** (0 + 3 * i / (N - 1)) for i in range(N)]
C = 2.99792458e14  # um/s

def parse(path):
    power = None
    spec = []
    started = False
    with open(path, 'r', encoding='ascii', errors='replace') as f:
        for line in f:
            if '= power/H' in line:
                power = float(line.split()[0])
            if line.strip().startswith('lambda') and 'nu*dP/dnu' in line:
                started = True
                continue
            if started:
                parts = line.split()
                if len(parts) >= 2:
                    try:
                        spec.append((float(parts[0]), float(parts[1])))
                    except ValueError:
                        pass
    spec.sort()
    return power, spec

us = []
for d in sorted(os.listdir(src)):
    if not d.startswith('U'):
        continue
    tag = d[1:]
    if all(os.path.exists(os.path.join(src, d, f'U{tag}_{tag}_MW3.1_{m}.txt')) for m in MODELS):
        us.append((float(tag), tag))
us.sort()

shape, power = [], []
for u, tag in us:
    srow, prow = [], []
    for m in MODELS:
        p, spec = parse(os.path.join(src, f'U{tag}', f'U{tag}_{tag}_MW3.1_{m}.txt'))
        lam = [s[0] for s in spec]
        lognu_pnu = [math.log(max(s[1], 1e-300)) for s in spec]
        # Total emitted power from the spectrum itself: int nu P_nu dln(nu).
        tot = sum(0.5 * (math.exp(lognu_pnu[i]) + math.exp(lognu_pnu[i - 1])) * math.log(lam[i] / lam[i - 1]) for i in range(1, len(lam)))
        row = []
        for l in LAM:
            j = 1
            while j < len(lam) - 1 and lam[j] < l:
                j += 1
            f = (math.log(l) - math.log(lam[j - 1])) / (math.log(lam[j]) - math.log(lam[j - 1]))
            nupnu = math.exp((1 - f) * lognu_pnu[j - 1] + f * lognu_pnu[j])
            # L_nu / P = (nu P_nu / P) / nu.
            row.append(round(math.log10(max(nupnu / tot / (C / l), 1e-300)), 5))
        srow.append(row)
        prow.append(tot)
    shape.append(srow)
    power.append(prow)

json.dump({
    'provenance': 'Draine & Li 2007, ApJ 657, 810: single-U (umin = umax) MW3.1 spectra from Draine\'s irem4 DL07spec, '
                  'resampled by tools/build/nebular/bake_dust_ir.py. Spectrum per unit emitted power; power from the spectrum.',
    'log10U': [round(math.log10(u), 6) for u, _ in us],
    'qPAH': [q / 100 for q in Q_PAH],
    'lambdaUm': [round(l, 6) for l in LAM],
    'powerPerH': [[float(f'{p:.5e}') for p in row] for row in power],
    'log10LnuPerP': shape,
}, open(out, 'w'), separators=(',', ':'))
print(len(us), 'U nodes', [u for u, _ in us])
