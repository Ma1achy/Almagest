"""Print a per-instrument comparison table from audit.py JSON (one or two runs)."""
import json
import sys

runs = [json.load(open(p)) for p in sys.argv[1:]]


def fmt(v, f="{:.3g}"):
    return "-" if v is None else f.format(v)


for job in runs[0]:
    print(f"\n## {job}  bands={runs[0][job]['bands']}  t={runs[0][job]['seconds']}x{runs[0][job]['stack']}")
    print("band | ref sigma | ren sigma | ref corr x/y | ren corr x/y | ref FWHM\" | ren FWHM\" (optics) | ref plateau | ren plateau | ref N/deg2 | ren N/deg2 | spikes(16px)")
    for key, ref in runs[0][job]["reference"].items():
        lab = key.split(":")[1]
        cols = []
        for run in runs:
            ren = run[job]["render"].get(lab)
            if not ren or "sigma" not in ref:
                cols.append(None)
                continue
            cols.append(ren)
        if "sigma" not in ref:
            print(key, ref.get("note"))
            continue
        line = [key, fmt(ref["sigma"]), " -> ".join(fmt(c and c["sigma"]) for c in cols),
                "/".join(fmt(c, "{:.2f}") for c in ref["corr"][:2]),
                " -> ".join("/".join(fmt(x, "{:.2f}") for x in (c["corr"][:2] if c else [None, None])) for c in cols),
                fmt(ref.get("psf_fwhm_arcsec")),
                " -> ".join(f"{fmt(c and c.get('psf_fwhm_arcsec'))} ({fmt(c and c.get('psf_optics_fwhm_arcsec'))})" for c in cols),
                fmt(ref.get("plateau_px")), " -> ".join(fmt(c and c.get("plateau_px")) for c in cols),
                fmt(ref.get("n_sources_per_deg2"), "{:.0f}"),
                " -> ".join(fmt(c and c.get("n_sources_per_deg2"), "{:.0f}") for c in cols),
                " -> ".join(str(c and c["spikes"]["16"]["angles_mod180"]) for c in cols)]
        print(" | ".join(line))
    for i, run in enumerate(runs):
        print("colour render", i, run[job]["colour_render"])
    print("colour reference", runs[0][job]["colour_reference"])
