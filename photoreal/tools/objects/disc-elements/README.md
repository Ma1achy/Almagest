Reference code for `photoreal/docs/objects/disc-elements.md`. Needs numpy, scipy, numba, matplotlib.

    for n in solar poor nucleus he_wd he_star co_wd tde rock fallback; do python3 grid.py $n; done   # 5 min on 4 cores, writes out/
    python3 engine.py            # small engine table and its error
    python3 discs.py             # ranking of effects
    python3 stability.py         # critical temperatures
    cd tests && python3 -m unittest test_surface test_lines
