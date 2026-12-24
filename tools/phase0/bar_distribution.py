"""Compare dimensionless semi-length with the downloaded S4G decompositions."""
import csv
from pathlib import Path
import sys

import numpy as np


def ferrers_lengths(table):
    # Require unambiguous Ferrers and exponential components. The
    # fourth column of a Sersic fit is Re rather than a truncation.
    for line in table.read_text().splitlines():
        parts = [v.split() for v in line.split("|")]
        if len(parts) != 10 or len(parts[0]) != 5 or not parts[0][0].isdigit():
            continue
        if int(parts[0][-1]) < 3:
            continue
        disc = [v for v in (parts[3], parts[7]) if v[0] == "D"]
        bar = [v for v in (parts[4], parts[8]) if v[0] == "BAR"]
        if len(disc) == len(bar) == 1 and float(disc[0][4]) >= 0.5:
            yield float(bar[0][3]) / float(disc[0][3])


def stats(values):
    return len(values), np.round(np.percentile(values, [10, 50, 90]), 3).tolist()


def describe(table, targets):
    print("S4G rout/h", *stats(list(ferrers_lengths(table))))
    with targets.open() as f:
        rows = [r for r in csv.DictReader(f) if r["gz_bar"] == "1"]
    for lo, hi in [(0.5, 0.75), (0.75, 1.01), (0.5, 1.01)]:
        sample = [r for r in rows if lo <= float(r["bar_vote"]) < hi]
        if not sample:
            continue
        print("vote", lo, hi)
        print(
            "length/h",
            *stats([float(r["bar_kpc"]) / float(r["scale"]) / 0.55 for r in sample])
        )
        for column in ("bar_kpc", "input_bar", "ref_a2", "before_a2", "after_a2"):
            print(column, *stats([float(r[column]) for r in sample]))


if __name__ == "__main__":
    describe(*map(Path, sys.argv[1:]))
