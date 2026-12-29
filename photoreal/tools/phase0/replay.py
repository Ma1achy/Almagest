"""Frozen paired gallery, independent background intervention, no fitting to scores."""

from pathlib import Path
import gzip
import json
import sys
import numpy as np
from PIL import Image
from detector import observe
from freeze import HERE
from fixtures import digest
from metrics import classify, measure, regions, stretch, subtract
from match import match
from sky import background

MODES = ("off", "on")
# The original restricted endpoint deliberately includes colour. Keep it
# and add disjoint camera / spatial / display / counts endpoints.
PANELS = {
    "all": None,
    "camera": ("camera/noise.",),
    "structure": (
        "gas.arm_interarm",
        "dust.lane_depth",
        "gas.power_16",
        "gas.power_32",
        "gas.power_64",
    ),
    "display": ("display.",),
    "counts": ("stars.",),
}


def frozen(name):
    return json.loads(gzip.decompress((HERE / f"{name}.json.gz").read_bytes()))


def scores(pairs, folds=None):
    out = {}
    for mode in MODES:
        rows = [p for p in pairs if p["mode"] == mode and p["part"] == "whole"]
        if len(set(p["target"] for p in rows)) != len(rows):
            raise ValueError("Repeated host")
        models = {
            k: classify(rows, subset=subset, folds=folds)
            for k, subset in PANELS.items()
        }
        models["restricted"] = classify(rows, structure=True, folds=folds)
        out[mode] = {k: v["correct"] for k, v in models.items()}
        out[mode]["samples"] = 2 * len(rows)
        out[mode]["medians"] = {
            r["feature"]: [r["real"], r["render"]] for r in models["all"]["drivers"]
        }
    return out


def source(folder, i, j, mode):
    meta = json.loads((folder / f"{i}-{mode}.json").read_text())
    if meta != j["captures"][mode]:
        raise ValueError(f"Capture drift {i}")
    a = (
        np.fromfile(folder / f"{i}-{mode}.bin", "<f4")
        .reshape(3, j["size"], j["size"])
        .astype(float)
    )
    if not np.isfinite(a).all() or a.std() == 0:
        raise ValueError("Invalid optics")
    return a


def picture(a, j):
    rgb = stretch(a, j["scale"], j["survey"], j.get("limits"))
    return Image.fromarray(np.rint(rgb.transpose(1, 2, 0) * 255).astype("uint8"))


def evaluate(folder, i, j, visits):
    real = np.load(folder / f"ref{i}.npy")
    if digest(real) != j["sha256"]:
        raise ValueError(f"Changed reference {i}")
    bg = background(folder, j)
    images = [real]
    for mode in range(2):
        a = source(folder, i, j, mode)
        meta = j["captures"][mode]
        images.append(
            np.array(
                [
                    observe(
                        b,
                        visits[k],
                        meta["seconds"][k],
                        meta["stack"],
                        [meta["seed"], k],
                        j["scale"],
                    )
                    for k, b in enumerate(a)
                ]
            )
        )
    frames = match(images, j, bg)
    result = []
    for samples in zip(*(regions(f, j) for f in frames), strict=True):
        features = []
        for part, f, xy in samples:
            m = measure(f, part, j["scale"], True)
            if part == "whole":
                rgb = subtract(f)
                lum = rgb.mean(0)
                bright = lum >= np.percentile(lum, 99)
                m["linear.z-g"] = float(
                    np.median(((rgb[0] - rgb[2]) / (3 * lum.clip(1e-10)))[bright])
                )
            features.append(m)
        for mode, m in zip(MODES, features[1:]):
            result.append(
                dict(
                    id=j["id"],
                    target=j["target"],
                    mode=mode,
                    part=part,
                    real=features[0],
                    render=m,
                )
            )
    if i in (10, 11, 12, 13, 14, 15):
        sheet = Image.new("RGB", (1200, 240))
        for k, f in enumerate([frames[0], images[1], bg, frames[1], frames[2]]):
            sheet.paste(
                picture(f, j).resize((240, 240), Image.Resampling.LANCZOS), (240 * k, 0)
            )
        sheet.save(folder / f"example{i}.png")
    return result


def report(folder, jobs):
    base = frozen("baseline")["pairs"]
    after = []
    for i, j in enumerate(jobs):
        if j["survey"] == "ps1_gri":
            after.extend(p for p in base if p["id"] == j["id"])
        else:
            after.extend(json.loads((folder / f"pair{i}.json").read_text()))
    assert len(after) == 2 * (112 + 45)
    (folder / "after.json.gz").write_bytes(
        gzip.compress(
            json.dumps(after, separators=(",", ":"), allow_nan=False).encode(), mtime=0
        )
    )
    out = {}
    for name, rows in [("before", base), ("after", after)]:
        out[name] = scores(rows, {j["target"]: j["fold"] for j in jobs})
        legacy = [p for p in rows if not p["id"].startswith("PS1_")]
        out[name + "_legacy"] = scores(legacy, {j["target"]: j["fold"] for j in jobs})
    (folder / "scores.json").write_text(json.dumps(out, indent=2, allow_nan=False))
    for mode in MODES:
        for key in ("before", "after"):
            row = out[key][mode]
            print(
                mode,
                key,
                {k: v for k, v in row.items() if k != "medians"},
                {k: v for k, v in row["medians"].items() if k.startswith("camera")},
            )


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    jobs = frozen("gallery")
    visits = [dict(np.load(folder / f"{b}.npz")) for b in "zrg"]
    for i, j in enumerate(jobs):
        if j["survey"] == "legacy_grz":
            print(i, flush=True)
            rows = evaluate(folder, i, j, visits)
            (folder / f"pair{i}.json").write_text(
                json.dumps(rows, allow_nan=False, default=lambda x: x.item())
            )
    report(folder, jobs)
