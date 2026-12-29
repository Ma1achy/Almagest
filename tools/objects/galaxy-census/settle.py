"""Write the fitted constants (fit.json) into LAW in galaxy.ts."""
import json, pathlib, re
here = pathlib.Path(__file__).parent
p = here / "../../../src/photometric/census/galaxy.ts"
s = p.read_text(); a = s.index("export const LAW"); b = s.index("\n};", a); law = s[a:b]
for k, v in json.loads((here / "fit.json").read_text())["law"].items():
    law, n = re.subn(rf"\b{k}: -?[\d.]+", f"{k}: {round(v, 3):g}", law); assert n == 1, k
p.write_text(s[:a] + law + s[b:])
