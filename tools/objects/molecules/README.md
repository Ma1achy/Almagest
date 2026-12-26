# Molecules and gas light: reference implementation

Design: `photoreal/docs/objects/molecules.md` and `gas-light-tables.md`. Needs NumPy; numba makes the solvers fast; SciPy for the band fits and matplotlib for charts.

| File | What | Exact? |
|---|---|---|
| `matter.py` | atomic and molecular data, typed in by hand | data PRIOR |
| `solve.py` | ion balance, temperature, five-level ions, rotors with escape probability, closed forms | exact for its data; escape probability approximate |
| `slab.py` | exact line transfer in a slab, to judge escape probability | exact to about 1 % to depth 1000 |
| `chem.py` | where molecules live, atoms conserved, gas temperature, H2 light | approximate; atom sums exact |
| `bands.py` | filter weights, the engine's rule | exact |
| `sheets.py` | the table system: library, spread axis, reader, low-rank test | the design |
| `measure.py` | every table form against the solver; `python measure.py` writes `measured.json`; steps can be named and run side by side, then `join` | |
| `gaslight.wgsl`, `wgsl_case.py`, `wgsl_check.mjs` | shader outline and its check on software WebGPU | |
| `scene.py`, `develop.py`, `sheets_img.py` | the lit cloud edge and its pictures | approximate geometry |
| `clumps.py`, `charts.py`, `rank.py` | clump test, charts, share of light due to molecules | |

`python -m pytest tests -q` (about 10 s). The `hot` step of `measure.py` needs the solver of `cloud/elements`:
`git archive origin/cloud/elements photoreal/tools/objects/elements | tar x -C out`, run from this folder's root with `out/` made.
