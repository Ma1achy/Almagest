# Remnants, pulsar nebulae and wind bubbles

- `remnant.cpp`, `sheet.h`, `gas.h`: the CPU model. A front is carried through the galaxy's own gas field, gets wrinkles of the measured slope, and is drawn as a thin sheet.
- `dump.test.ts` writes the field's constants, `show.py` makes pictures.
- `gpu-scene.ts`, `gpu-probe.wgsl`, `gpu-check.mjs`: the renderer's own shaders on one shell at a time, with its light added up.

```sh
GAS_OUT=/tmp/gas.bin npx vitest run tools/remnants/dump.test.ts
g++ -O3 -march=native -ffast-math -fopenmp -o /tmp/remnant tools/remnants/remnant.cpp
/tmp/remnant /tmp/gas.bin /tmp/a.f32 old 1 1000 1024      # class (old ia cc pwn wind), seed, pixels, map size
python3 tools/remnants/show.py /tmp/a.png 1 /tmp/a.f32
node tools/remnants/gpu-check.mjs /tmp/g 512 '[{"kind":0,"seed":1}]' 1,0.2,0.05
```
