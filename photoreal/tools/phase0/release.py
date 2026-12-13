"""Fail closed on unresolved observations, uncertainty or frame budgets."""

import json
from pathlib import Path
import sys


def review(folder):
    def load(name):
        return json.loads((folder / f"{name}.json").read_text())

    issues = []
    calibration = load("gates")
    issues.extend(calibration["misses"])
    limits = calibration["limits"]
    for telescope in ("hst", "jwst"):
        split = calibration[telescope]
        for key in ("lag", "tail", "power"):
            if split["masked"][key] > limits[key]:
                issues.append(f"{telescope} masked {key}")
        for kind in ("recovery", "extended"):
            if split[kind]["completeness"] > limits["completeness"]:
                issues.append(f"{telescope} {kind} completeness")
    controls = load("controls")
    for mode in ("off", "on"):
        for feature, key in [("lag1", "lag"), ("tail_5sigma", "tail")]:
            ci = controls[mode]["brick_ci95"]["camera/noise." + feature]
            if max(map(abs, ci)) > limits[key]:
                issues.append(f"{mode} {key} interval outside tolerance")
    perf = load("perf")
    budgets = json.loads(
        (Path(__file__).parent.parent / "perf/budgets.json").read_text()
    )
    if (
        perf["measureFrames"] != budgets["run"]["measureFrames"]
        or perf["settleFrames"] != budgets["run"]["settleFrames"]
    ):
        issues.append("incomplete camera path")
    for name in budgets["scenarios"]:
        for t in ("desktop", "mobile"):
            target = budgets["tiers"][t]
            measured = perf["scenarios"][name][t]
            if perf["host"]["canvas"][t] != {
                **target["viewport"],
                "dpr": target["deviceScaleFactor"],
            }:
                issues.append(f"{name}/{t} incorrect viewport")
            if (
                not measured["gpuSamples"]
                or measured["coalescedFrames"]
                or measured["projectedP95Ms"] > target["budgetMs"]
            ):
                issues.append(f"{name}/{t} unsupported")
    return issues


if __name__ == "__main__":
    issues = review(Path(sys.argv[1]))
    print("\n".join(issues))
    raise SystemExit(int(bool(issues)))
