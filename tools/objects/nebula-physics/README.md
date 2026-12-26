# Nebula physics tools

Reference for `docs/objects/nebula-physics.md`. Python needs numpy, scipy, numba, scikit-image, matplotlib, pillow; `light/` also pyneb.

| File | What |
|---|---|
| `check_object.py`, `tables/ranges.json` | pass or fail for one object's pictures; `tables/make_ranges.py` writes the ranges |
| `measure.py` | the measures: thread direction, network, power spectrum, lopsidedness, profile |
| `ref/laws.py`, `ref/net.py`, `ref/test_ref.py` | replacement formulas and their tests |
| `sim/gas.hpp`, `sim/tests.cpp`, `sim/runs.cpp` | gas code, standard problems, the runs |
| `sim/*_stats.py`, `sim/pn_shape.py`, `sim/view.py`, `sim/fields.py` | numbers and pictures from the runs, random starting gas |
| `light/photo1d.py`, `zones.py`, `layers.py`, `shock.py` | ionisation balance and cooling shocks; results in `tables/` |
| `sheets.py` | the picture sheets |

```sh
g++ -O3 -march=native -ffast-math -fopenmp -o tests sim/tests.cpp && ./tests       # about 45 s on 4 cores
g++ -O3 -march=native -ffast-math -fopenmp -o runs sim/runs.cpp
python sim/fields.py f.bin 128 128 128 3 0.2 1                                      # power k^-3, rms ln density 0.2, seed 1
./runs pwn p128 field=f.bin n=128 r0=.2                                             # pulsar nebula, 2-4 min
./runs wind wA field=f.bin n=128 cold=.14 rw=.55 thin=.08 r0=.12 rend=.95           # wind bubble (field rms 0.15)
./runs pn e field=g.bin n=160 nz=320 gq=.05 gb=.5 cold=.35 r0=.08 rend=.95          # bipolar, 2D (field 160 320 1, slope 2.5, rms 0.05)
./runs snr s field=h.bin n=144 n0=1 box=1.6 end=2                                   # remnant (field 144^3, slope 3.67, rms 1)
./runs shell s n=1200 n0=1 box=1.6 end=4                                            # one direction; OMP_NUM_THREADS=1
./runs pillar k field=k.bin n=384 ny=192 box=4 n0=3000 F=1e11 end=.6                # field 384 192 1, slope 2.67, rms 1.2, kmin 2
python ref/test_ref.py
```
