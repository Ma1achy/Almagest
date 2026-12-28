"""Write tests/unit/makers/cosmos/galaxy/physics/dust/gas/grid/parity.json: Python S1, S2, S3, S5, S6, S8 on the shared fixtures."""
import json
import os
import fixtures as F
import ism_stats as S

CASES = [dict(nx=128, ny=64, waves=64, seed=7), dict(nx=64, ny=48, waves=40, seed=11)]
OUT = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'tests', 'unit', 'ism-stats-parity.json')


def expected(case):
    a = F.parity_map(**case)
    d = S.delta_variance(a)
    m = S.minkowski(a)
    o = S.orientation(a, ref_deg=20)
    o.pop('hist')
    return dict(case=case, pdf=S.pdf_stats(a), power=S.power_stats(a),
                dvar=dict(lags=d['lags'], dvar=d['dvar'], slope=d['slope'], peak_lag=d['peak_lag']),
                minkowski={k: m[k] for k in ('v0', 'v1', 'v2', 'lam', 'v2_asym', 'v2_dev')},
                orientation=o, holes=S.holes(a), checksum=float(a.sum()))


if __name__ == '__main__':
    out = dict(source='tools/measure/ism/parity.py', cases=[expected(c) for c in CASES])
    with open(OUT, 'w') as f:
        json.dump(S.to_jsonable_exact(out), f, indent=1)
        f.write('\n')
