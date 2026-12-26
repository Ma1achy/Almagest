# Variety tools

Pictures, counts and checks of remnants, wind bubbles and planetary nebulae, all through the renderer's own shaders.

- `scene.ts` lays out the Milky Way scene's objects one at a time, `lab.js` builds their maps and draws them in a bare WebGPU page, `open.mjs` opens that page.
- `gallery.mjs`: linear frames of single objects with counts of map reads. `develop.py`: frames to pictures (exposure, glare, film curve, stars; true colour through the scene's own dust, or four narrow filters with `--narrow`, both with `--both`). No survey stretch.
- `zoom.mjs`: light over the law's at every distance, and how much a picture changes when the eye moves a little.
- `bench.mjs`, `bench.html`: times on a real graphics card, see `BENCH.md`.
- `flight.ts`, `views.mjs`, `frames.py`: the whole renderer flown up to one object inside the galaxy, frame by frame; `views.mjs` also takes another checkout to compare with, pixel by pixel.
- `steady.py`: light at every distance and the change from one frame to the next, out of such a flight.
- `population.ts`, `score.py`: the scene's remnants and bubbles as numbers beside the published ones. `measure.py`: shapes as numbers.
- Shock lines: `../shocks/shock.py` (needs PyNeb) writes `src/makers/galaxy/physics/data/shock-lines.json`.

```sh
node tools/variety/gallery.mjs OUT/ 400 '{"class":"remnants","count":100}'    # or "wind", "planetary"
python3 tools/variety/develop.py PICTURES $(ls -v OUT/*.f32) --sheet remnants 10 200
node tools/variety/zoom.mjs '{"class":"planetary","only":[3],"n":512}'
npx vite-node tools/variety/flight.ts '{"class":"remnants","frames":24}' > VIEWS.json && node tools/variety/views.mjs OUT/ VIEWS.json && python3 tools/variety/frames.py PICTURES VIEWS.json OUT/ --film flight.gif 120
```
