# Variety tools

- `population.ts`, `score.py`: the scene's remnants and bubbles as numbers, beside the published ones.
- `scene.ts`, `gallery.mjs`, `probe.wgsl`: draws them with the renderer's own shaders in software WebGPU, each with all its shells.
- `develop.py`: linear frames to pictures (exposure, glare, film curve, stars), true colour through the scene's own dust, or the narrowband palette (`--narrow`, `--both`). No survey stretch.
- `bands.py`: X-ray and radio views of remnants from the same front (needs frames drawn with `"fronts":true`).
- In `scene.ts`: `"reads":true` counts map reads + 512 x places + 65536 x lit pieces per ray into the fourth channel; `MARCH='RM_KNOTS=90u,RM_STRIDE=0.4'` overrides constants of the march, to compare step rules.
- Shock lines: `../shocks/shock.py` (needs PyNeb) writes `src/photometric/physics/data/shock-lines.json`.
- `measure.py`: axis ratio, roundness, lopsidedness, power ratios, filling, rim, threads, and how alike a set looks.

```sh
npx vite-node tools/variety/population.ts pop.json && python3 tools/variety/score.py pop.json
NODE_PATH=$(npm root -g) node tools/variety/gallery.mjs OUT/ 400 '{"class":"remnants","count":100}'    # or "wind"
python3 tools/variety/develop.py PICTURES --sheet remnants 10 200 $(ls -v OUT/*.f32)
python3 tools/variety/measure.py numbers.json OUT/*.f32
```
