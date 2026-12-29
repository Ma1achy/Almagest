# Live jets: stored flows in the engine

| File | What it does |
|---|---|
| `bake.py` | two solved lobes (`../jets-2/run.py`) to one library piece, `src/photometric/physics/data/flow-young-star.flow` |
| `shoot.mjs` | linear shots of the real engine, on software WebGPU by default, `--gpu` for a real one |
| `picture.py` | a linear shot to a picture, developed as a camera would |
| `film.py` | the approach film: total light and largest change between frames |
| `time.mjs` | GPU time of the march with and without jets, on a real graphics card |

## Timing on a real GPU

Needs Node 20 or newer, a graphics card, and Google Chrome or Playwright's Chromium.

```sh
cd photoreal
npm ci
npx playwright install chromium       # skip if you have it
node tools/objects/live-jets/time.mjs                       # 3024x1890, a minute or two
node tools/objects/live-jets/time.mjs --size 1600x1000 --frames 30
```

A window opens; leave it in front, and close other things that draw. For each view the script switches between the
scene without its jets and with them, three times, moving the camera a hair each frame so that every frame marches. It
prints the median GPU time of the march, of the point passes and of the whole frame, before and after, and the difference.

| View | Target |
|---|---|
| jet filling the view | +2 ms |
| jet 300 px long | +0.1 ms |
| thirty jets of 100 px | none set |
| no jet in view | 0 |

If it says the adapter has no timestamp queries, turn on `chrome://flags/#enable-webgpu-developer-features`. Do not use
`--software` for timing: it runs on the processor and only shows that the script works.

## Making the piece again

```sh
cd photoreal/tools/objects/jets-2
P="loose=.6 v=2.7 rj=1.3 amp=.26 turn=.09 wide=.333"
python3 run.py YoungStar 4 192 a refine=.6 amb=.17 $P                                # prints the time it ended at
python3 run.py YoungStar 4 192 b refine=.42 amb=.27 clump=1.05 cav=.8 side=1 tmax=<that time> $P
python3 ../live-jets/bake.py ../../../src/photometric/physics/data/flow-young-star.flow a.npz b.npz
```

About 5 and 10 minutes on four server cores. Needs a C++ compiler, NumPy and Pillow.
