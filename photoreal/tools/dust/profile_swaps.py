"""Separate abundance and gas effects via interpolated annular profile swaps."""

from pathlib import Path
import json
import sys
import numpy as np

d = Path(sys.argv[1])


def field(root, s):
    a = json.loads((root / "offon" / "metrics.json").read_text())["catalogues"][s][
        "gas"
    ]
    r, hi, h2, dg = np.array(
        [[i[k] for k in ["r", "hi", "h2", "dg"]] for i in a["profile"]]
    ).T
    return r / a["rd"], hi + h2, dg


for s in ["628", "891", "1300"]:
    f = [field(root, s) for root in [d.parent, d]]
    x = np.linspace(1, 3, 201)
    for g, c in [(0, 0), (0, 1), (1, 0), (1, 1)]:
        r, t, _ = f[g]
        z, _, dg = f[c]
        assert min(r[-1], z[-1]) >= 3
        y = np.interp(x, r, t) * np.interp(x, z, dg)
        slope, b = np.polyfit(x, np.log(y), 1)
        print(
            s,
            f"gas R{g + 1}",
            f"D/G R{c + 1}",
            "central dust",
            round(np.exp(b), 4),
            "scale/Rd",
            round(-1 / slope, 3),
        )
    a = f[1][1]
    u = np.linspace(0, 2, len(a))
    print(
        s,
        "scale",
        *[
            round(-1 / np.polyfit(u[10 : N + 1], np.log(a[10 : N + 1]), 1)[0], 3)
            for N in (50, 75, 100)
        ],
    )
