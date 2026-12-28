"""Write the engine's table (src/makers/cosmos/galaxy/physics/data/light/elements.json) from this folder, so both read one truth."""
import json, os
import numpy as np
from table import *
from yields import *
R = lambda x: float("%.4g" % x)
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, "../../../../src/makers/cosmos/galaxy/physics/data/light/elements.json")
E = [e for e in EL if e not in ("Li", "Be", "B")]
def rows(L): return [[R(v[IDX[e]] / v.sum()) for e in E] for v in L]
def main():
    d = {"provenance": "tools/studies/objects/elements/export.py; yields and solar mix typed from memory of the papers named in docs/objects/elements.md (PRIOR), tested there",
      "elements": E, "mass": [MASS[e] for e in E], "solarPerH": [R(SOLAR[e]) for e in E], "sources": SOURCES, "share": [[SHARE.get(e, (0,) * 4)[k] for e in E] for k in range(4)],
      "coreCollapse": {"layers": LAYERS, "massAt": {str(m): CC[m]["mass"] for m in CC}, "massFraction": rows(cc_layers(15))},
      "typeIa": {k: {"layers": v["layers"], "mass": v["mass"], "massFraction": rows(ia_layers(k)), "nickel56": v["ni56"]} for k, v in IA.items()},
      "dying": {"birthMass": AGB[:, 0].tolist(), "feh": [-1., -.5, 0., .3], "elements": ["He", "C", "N", "O", "Ne", "Kr", "Ba"], "perH": [[[R(dying(m, z)[e]) for e in ("He", "C", "N", "O", "Ne", "Kr", "Ba")] for z in (-1., -.5, 0., .3)] for m in AGB[:, 0]]},
      "isotopes": {k: {"meanLifeDays": R(v["tau"]), "daughter": v["to"], "gammaMeV": v["egam"], "particleMeV": v["epos"], "lines": v["lines"], "yield": {s: RADIO[s].get(k, 0) for s in RADIO}} for k, v in ISO.items()}}
    json.dump(d, open(out, "w"), separators=(",", ":")); print(os.path.getsize(out), "bytes")
if __name__ == "__main__": main()
