"""Markdown before/after summary per instrument from two audit.py runs and kernel stats."""
import json
import re
import sys

before, after = (json.load(open(p)) for p in sys.argv[1:3])
kb, ka = (json.load(open(p)) for p in sys.argv[3:5])
reg = {m.group(1): float(m.group(2)) for m in re.finditer(
    r'\{"id":"([^"]+)"[^\n]*?"psfFwhmArcsec":([\d.]+)', open(sys.argv[5]).read())}


def f(v, p=3):
    return "-" if v is None else f"{v:.{p}g}"


print("| instrument | band | kernel FWHM\" before -> after (registered) | sky sigma render/real before -> after | lag-1 corr real / render before -> after | sources/deg2 render/real before -> after |")
print("|---|---|---|---|---|---|")
for job in after:
    bands = after[job]["bands"]
    seen = set()
    for key, ref in after[job]["reference"].items():
        lab = key.split(":")[1]
        if "sigma" not in ref or lab in seen:
            continue
        seen.add(lab)
        rb, ra = before[job]["render"].get(lab), after[job]["render"].get(lab)
        ch = ra["channel"]
        kb_f, ka_f = kb[job][ch]["fwhm_arcsec"], ka[job][ch]["fwhm_arcsec"]
        r = reg.get(ka[job][ch]["band"])
        print(f"| {job} | {key} | {f(kb_f)} -> {f(ka_f)} ({f(r)}) | "
              f"{f(rb and rb['sigma'] / ref['sigma'], 2)} -> {f(ra and ra['sigma'] / ref['sigma'], 2)} | "
              f"{f(ref['corr'][0], 2)} / {f(rb and rb['corr'][0], 2)} -> {f(ra and ra['corr'][0], 2)} | "
              f"{f(rb and rb['n_sources_per_deg2'] / max(ref['n_sources_per_deg2'], 1), 2)} -> {f(ra and ra['n_sources_per_deg2'] / max(ref['n_sources_per_deg2'], 1), 2)} |")
