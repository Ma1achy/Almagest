# Endless zoom: CPU reference

Design, audit, numbers and faults: `../../docs/endless-zoom.md`. Pictures: branch `cloud/endless-zoom-images`.

It uses the galaxy, star ladder, nebulae and CPU march of `cloud/one-world-2`, its planet and coast, and the star of `cloud/stars-look-3`, each as it is. Check both branches out beside this one and copy this folder into the first one's `photoreal/tools/`. Needs Node 22, clang++, cargo, and Python with NumPy, SciPy, OpenCV, mpmath, Pillow; ffmpeg for the films.

| File | What | Exact or approximate |
|---|---|---|
| `precision.py` | five ways to hold a ray against 60-digit arithmetic | exact |
| `cpu/patch.py`, `cpu/build.sh` | one-world's march with the target's origin, a coarse foreground and steps that follow the target | the shaders' own text; steps approximate |
| `cone.ts` | stars in a cone from the ladder's cells, with a budget | exact below the budget |
| `shots.ts` | pages of one sight line: views, stars, maps, aim | - |
| `aim.ts`, `scout.ts`, `star-near.ts` | finding targets | - |
| `foreground.py` | how many foreground rays a view needs | measured |
| `near_far.py` | the same filament from 456 pc and 100 pc | measured |
| `star_pages.py`, `planet_pages.sh`, `shots/planet.rec` | the target's own pages | as their models |
| `frames.py` | pages to frames: exact resampling, live stars, hand-over, meter, real telescope, readout | see `test_zoom.py` |
| `zoom.py` | the three zooms, stills and films | - |
| `jumps.py` | largest change between zoom steps | measured |
| `optics.py` | aperture and photons for each showcase | textbook |

```sh
OW=<one-world checkout>/photoreal; ST=<stars-look checkout>/photoreal/tools/objects/stars-look; export ONE_WORLD=$OW/tools/objects/one-world STARS_LOOK=$ST
python3 precision.py; python3 optics.py; python3 -m unittest test_zoom
sh cpu/build.sh $OW out/zoom; cd $OW; V="npx vite-node tools/endless-zoom/shots.ts"
npx vite-node tools/objects/one-world/run.ts export out/galaxy 4711
$V out/galaxy out/p1 a star=15.446.-238.-1.11 1.2 15 2560 1440 2 1           # night sky to a star; then out/zoom out/galaxy a_00 ... in out/p1
$V out/galaxy out/p2 b star=14.468.-227.-9.8 1.2 10 2560 1440 2 1
$V out/galaxy out/p3 g nebula=8:0.95:-0.25 0.012 14 2560 1440 2 1 out:3.1:48:200; $V out/galaxy out/p3 h dir=70:42:300 1.2 9 2560 1440 2 1
python3 star_pages.py out/s 1920 1080 0 8; sh planet_pages.sh $OW out/world out/planet
python3 zoom.py nebula out/p1 out/s out/stills still 1.2,0.1,0.003; python3 zoom.py nebula out/p1 out/s out/film film 480 0/1
```
