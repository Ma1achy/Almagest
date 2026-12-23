# Variety tools

- `population.ts`, `score.py`: the scene's remnants and bubbles as numbers, beside the published ones.
- `scene.ts`, `gallery.mjs`, `probe.wgsl`: draws them with the renderer's own shaders in software WebGPU, each with all its shells.
- `develop.py`: linear frames to pictures (exposure, glare, film curve, stars). No survey stretch.
- `measure.py`: axis ratio, roundness, lopsidedness, power ratios, filling, rim, threads, and how alike a set looks.

```sh
npx vite-node tools/variety/population.ts pop.json && python3 tools/variety/score.py pop.json
NODE_PATH=$(npm root -g) node tools/variety/gallery.mjs OUT/ 400 '{"class":"remnants","count":100}'    # or "wind"
python3 tools/variety/develop.py PICTURES --sheet remnants 10 200 $(ls -v OUT/*.f32)
python3 tools/variety/measure.py numbers.json OUT/*.f32
```
