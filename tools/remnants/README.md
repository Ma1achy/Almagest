# Remnants, pulsar nebulae and wind bubbles

- `remnant.cpp`, `sheet.h`, `gas.h`: the CPU model. A front is carried through the galaxy's own gas field, gets wrinkles of the measured slope, and is drawn as a thin sheet.
- `dump.test.ts` writes the field's constants, `show.py` makes pictures.

```sh
GAS_OUT=/tmp/gas.bin npx vitest run tools/remnants/dump.test.ts
g++ -O3 -march=native -ffast-math -fopenmp -o /tmp/remnant tools/remnants/remnant.cpp
/tmp/remnant /tmp/gas.bin /tmp/a.f32 old 1 1000 1024      # class (old ia cc pwn wind), seed, pixels, map size
python3 tools/remnants/show.py /tmp/a.png 1 /tmp/a.f32
```
