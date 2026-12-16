"""Refresh measurements and tag SOURCES.tsv. Pass the scan directory,
the frozen control directory, and a directory of halo.py render JSONs.
"""
import csv
import json
from pathlib import Path
import sys

root, frozen, renders = map(Path, sys.argv[1:])
here = Path(__file__).parent
file = here / "measurements.json"
data = json.loads(file.read_text())
halo = data["_halation"]
halo.pop("ref-vision3-remjet-removed", None)
controls = {}
for group in ("vision3-remjet-on", "vision3-norem", "cinestill-800t", "portra-800"):
    listed = [Path(p) for p in (frozen / (group + ".list")).read_text().splitlines()]
    assert all(p.parent.name == group and (root / group / p.name).is_file() for p in listed)
    paths = {p.name for p in listed}
    sample = json.loads((frozen / (group + ".json")).read_text())
    assert all(s["file"] in paths for s in sample["sources"])
    controls[group] = paths
    halo["ref-135-" + group] = sample["summary"]
# Preserve the historical 35-source and non-control subsets separately.
for key in list(halo):
    if key.startswith("render-"):
        halo[key] = json.loads((renders / (key[7:] + "-m.json")).read_text())["summary"]

# A Flickr identifier gives an approximate upload cohort only. Recent
# uploads can be old negatives. Keep both possibilities in the manifest.
with (here / "halation-support.tsv").open("w") as stream:
    write = csv.writer(stream, delimiter="\t", lineterminator="\n").writerow
    write(["filename", "support_prior", "alternative", "control_list"])
    for row in csv.DictReader((root / "SOURCES.tsv").open(), delimiter="\t"):
        name = Path(row["filename"])
        group = name.parent.name
        alt = "unknown"
        if group.startswith(("portra-", "ektar-")):
            recent = int(name.stem.split("-")[1]) >= 53_000_000_000
            prior, alt = ("PET100", "TAC127") if recent else ("TAC127", "PET100")
        elif "2254" in row["scene"]:
            prior = "PET120?"
        elif group.startswith(("vision3-", "cinestill-")):
            prior = "TAC127"
        elif group == "hp5":
            prior = "TAC125"
        elif group == "tri-x":
            prior = "TAC127"
        else:
            prior = "unknown"
        write([name, prior, alt, int(name.name in controls.get(group, set()))])
        controls.get(group, set()).discard(name.name)
assert not any(controls.values())
file.write_text(json.dumps(data, indent=1))
