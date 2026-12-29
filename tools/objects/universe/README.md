# Tools of the universe catalogue

The catalogue itself is in `src/universe/`; the document is `docs/universe-catalogue.md`.

TypeScript tools run through esbuild (it comes with vite):

    npx esbuild tools/objects/universe/NAME.ts --bundle --platform=node --format=esm --outfile=NAME.mjs && node NAME.mjs ...

| File | Does |
|---|---|
| `kernels.as.ts`, `build-kernels.mjs` | The hot loops, and how `src/universe/kernels.wasm.ts` is made from them (AssemblyScript, not a dependency of the renderer) |
| `cal.ts` | Measures what the peaks leave to the law of small haloes |
| `bounds.ts` | The brightest galaxy by halo mass and redshift: `src/universe/bounds.json` |
| `stray.ts` | How far haloes stray from the boxes foretold for them |
| `scenes.ts`, `join.py` | Finds the named scenes; puts them in `src/universe/scenes.json` |
| `find.mjs` | Both for all scenes, after a change of the universe: says which moved, and the new `HOME` |
| `slice.ts`, `slices.py` | All galaxies of a slab; draws it |
| `view.ts`, `film.ts`, `paint.ts`, `develop.py`, `label.py` | Stills and flights, with `sprite.ts` as the light profile |
| `counts.ts`, `check_people.py`, `check_clustering.py`, `plots.py` | Checks against published numbers |
| `time.ts` | Time and memory of each question |

Python needs NumPy, SciPy, Matplotlib and Pillow; the films need ffmpeg.
