"""Count the comparison population in the original Hart et al. GZ2 release."""
import csv
import gzip
import json
import sys
from collections import Counter


def frequencies(path):
    bars, arms, winding = Counter(), Counter(), Counter()
    with gzip.open(path, "rt") as f:
        rows = csv.reader(f)
        names = next(rows)

        def columns(q, suffix):
            return [
                i
                for i, k in enumerate(names)
                if k.startswith(q + "_")
                and k.endswith(suffix)
                and "_weighted_" not in k
            ]

        feat = names.index("t01_smooth_or_features_a02_features_or_disk_fraction")
        inclined = names.index("t02_edgeon_a05_no_fraction")
        spiral = names.index("t04_spiral_a08_spiral_fraction")
        bar = names.index("t03_bar_a06_bar_fraction")
        bc = columns("t03", "_count")
        ac = columns("t11", "_count")
        wc = columns("t10", "_count")
        aa = columns("t11", "_fraction")
        wa = columns("t10", "_fraction")
        for row in rows:
            if float(row[feat]) < 0.5 or float(row[inclined]) < 0.5:
                continue
            if sum(float(row[i]) for i in bc) >= 10:
                bars["yes" if float(row[bar]) >= 0.5 else "no"] += 1
            if float(row[spiral]) < 0.5:
                continue
            if sum(float(row[i]) for i in ac) >= 10:
                a = [float(row[i]) for i in aa]
                arms[["1", "2", "3", "4", "5+", "uncertain"][a.index(max(a))]] += 1
            if sum(float(row[i]) for i in wc) >= 10:
                p = sum(float(row[i]) * x for i, x in zip(wa, [11, 20, 32]))
                winding["tight" if p < 16 else "medium" if p < 26 else "loose"] += 1
    return dict(bar=bars, arms=arms, pitch=winding)


if __name__ == "__main__":
    print(json.dumps(frequencies(sys.argv[1]), indent=2))
