# Disc volume: handoff

State of the work on `exp/disc-volume`, for whoever renders next. Design: `disc-volume.md`. Sources: `disc-rendering-review.md`.
CPU Python only. Nothing is in the renderer, and no time on a real graphics card has been measured.

## Files (`photoreal/tools/objects/disc-volume/`)

| File | What it does |
|---|---|
| `link.py` | puts the sibling folders `compact-objects`, `disc-elements`, `lensing-system` on the path; they must be present |
| `gas.py` | gas velocity, photon, shift g, clock rate: all that knows the spacetime |
| `swirl.py` | the moving, shearing noise. `F[22], F[23]` pick a range of octaves |
| `model.py` | mass, rate, spin, size, feed to tables by radius; colour table per band; light of the centre |
| `march.py` | density, light grid (`bake`), shadow (`shadow`), stored pattern (`lay`, `stored`), top map (`tops`), the march, `Scene` |
| `feed.py` | companion star, stream, bulge, spray, spiral shocks, wind, torn-star debris |
| `sky.py`, `develop.py` | lensed point stars; glare, exposure, curve, colour lift |
| `shots.py` | the hero record `HERO`, the named views `VIEWS`, `take` and `dev` |
| `job.py`, `clip.py`, `jobs/*.json` | pictures and clips from job files; both go on where they stopped |
| `sheets.py` | labelled comparison sheets and the map of g |
| `sided.py` | left against right on one line through the hole, against g^4 |
| `stats.py`, `cost.py`, `stored.py` | statistics against published ones; samples against error; stored pattern and leaping against the plain march |
| `tests/` | `test_gas.py` (5), `test_disc.py` (10) |

## Commands

From `photoreal/tools/objects/disc-volume`, with `OUT` a folder outside the repo. Needs Python 3 with numpy, scipy, numba, pillow.
`NUMBA_NUM_THREADS` sets the cores. `RUN` below is `uv run --no-project --with numba --with scipy --with pillow python`.

```
RUN tests/test_gas.py ; RUN tests/test_disc.py          # first
RUN job.py OUT jobs/quick.json                          # far and near, 480 px, one ray: check the set-up
RUN job.py OUT jobs/views.json                          # S4-arc, mid, near, hero, edge, face, far at 1600 px, 2x2 rays
RUN clip.py OUT jobs/turn.json                          # disc turning, 120 frames at 960 px
RUN clip.py OUT jobs/orbit.json                         # camera round a frozen disc, 120 frames
RUN job.py OUT jobs/compare.json                        # shift split, masses, bands, spins, rates, tilts, X-ray of the hot discs, 800 px
for k in split mass band spin rate tilt; do RUN sheets.py OUT $k M; done
RUN job.py OUT jobs/feeds.json                          # companion-fed disc and torn star, middle and near
RUN sided.py                                            # one-sided light table
RUN stored.py OUT hero:6,22 ; RUN stored.py OUT near:0,8     # cost tables
ffmpeg -framerate 24 -i OUT/turn/%03d.png -c:v libx264 -crf 16 -pix_fmt yuv420p OUT/turn.mp4
```

To make one view only, copy its line out of `jobs/views.json`. An optional last number for `job.py` and `clip.py` is a time limit in seconds; exit code 7
means "run the same line again". Each picture also leaves `NAME.npz` with the linear light (`im`), so exposure, glare and colour can be changed
without rendering again: `RUN -c "import shots as S; S.dev('OUT', 'S4-mid', '-b', ev=1., a=.01)"`. `sheets.py ... raise` still looks for older
picture names (`S2-*`); rename them before use.

Work per picture: the middle view costs about 500 gas samples a ray without leaping, two to three times fewer with it. The old settings took 40 s for 130,000 rays on two
slow threads; a 1600 px picture with 2x2 rays has 5.8 million, so about 1 thread-hour for the middle view, and 5 to 15 for all seven (an estimate). Views with long curved paths
(arc, edge) cost three to five times the middle one. Each core can take its own strips only by numba threads, not by several processes on one `OUT`.

## Tried and rejected

| What | Why it went |
|---|---|
| Disc read from the baked grid only | saw teeth, 81% of the light lost |
| Stored pattern with straight columns | saw teeth; columns must lie along the arms (azimuth + 5 ln r) |
| Stored pattern at one height | walls and gaps smear into columns, error 1.4 |
| No light delay in the stored pattern | the pattern moves, error 1.6 |
| Leaping with a top map that only covers its own cell | black pits beside tall lanes |
| Flat lid on the gas, or a cut at 2.75 H | plastic facets and slabs |
| Untamed 5 to 6 sigma noise | lone slabs high above the disc |
| Point source for the centre's shadow | hard beads and stair teeth along lit crests |
| Grey scattering at all temperatures | the outer disc looked like storm cloud |
| Smooth heat for warmed gas | the mustard band: no structure left in it |
| Two strong spiral arms, few large cells | looked like a drawn two-armed galaxy |
| Colour lift by scaling channels, 1.6 | mustard; replaced by a hue-constant lift, 1.35 |
| Glare of 3 to 5% | the hole showed 17 to 30 display levels of haze |
| White set on the disc's own light | the gold went grey |
| Skin step 0.3 H | grain at crest lips; 0.12 is close to 0.05 at two thirds of the samples |
| The ring at 80 or 88.6 deg on the full hero disc | its own near rim hides the hole and the image below it |

## Still open

| Item | State | Next cure |
|---|---|---|
| Black hole black | glare now 1%, toe 0.02: 1 to 2 display levels in the middle view by measurement on a 480 px picture | confirm on S4-mid and S4-near; if over 3, `toe=.03` |
| Mustard band in front | two causes found: warmed gas had no pattern, and the lift turned the hue. Both changed; quick looks at 480 px show torn structure | judge S4-mid. If still flat, raise the `.35` on the warmed pattern in `march.py` to 0.5 before touching colour |
| Chroma lift | hue-constant (Oklab), 1.35 | judge beside `sat=1`; take 1.2 if the front looks like one dye |
| Grain at crest lips | finer steps in the skin (`skin=.12`); better, not gone at one ray | with 2x2 rays judge S4-near. If grain is left it is the density edge and not the shadow: cap the first optical-depth step at 0.03 in `disc_march` (`cap`) |
| Low view with photon ring | solved by a smaller disc round a still hole (view `arc`): image above, image below, black hole. The thin ring itself is about one pixel at 480 px | S4-arc at 1600 px; for the ring alone, the same record with `fov=14` and 3x3 rays |
| Left over right against g^4 | done: 40.18 / 14.85 / 6.18 against 40.07 / 14.93 / 6.17 at r = 6, 10, 20, on a smooth disc | none; rerun `sided.py` after changes to `gas.py` |
| Turning clip | only an old 560 px preview | `jobs/turn.json`. Look for flicker where patches change over; exposure is held |
| Under 8 ms | not met by count: a ray per pixel is about 7 times over; a ray for every 8 pixels fits on paper | WGSL version with leaping and the stored pattern, then real timing |
| Light lost with the stored pattern near the hole | -22% in the near view (+4% in a crop farther out). Likely cause: blending two heights lowers contrast, and hot spots carry much light. A cure is in `stored` (contrast given back) | Not yet measured: `RUN stored.py OUT near:0,8 "9 of 4, leaping"` should give a mean near 0 |
| Hot discs, 10 to 1e8 solar masses | blue-white and chalky by eye, true to nature | show the X-ray band (`M-mass-*-xray`), do not force colour |
| Contrast stretched 30 times | not done | develop the linear files at `ev` +5 and look for cells, seams and rings |
| Far view | not redone since the first round before this note | judge S4-far; it should read as one glowing body, not as lines |
| Hand-over to the thin sheet, and to the sibling layer method | not built | blend by height in pixels; check for a pop on a slow zoom |

## Ten target features

The list is section 8 of the review: relief, short arcs at many scales, dark lanes, light from inside, colour change, one-sided brightness, lit outer gas, soft ends, glare, haze and loops. Not judged yet on final pictures: mark each one shown or not shown only from the 1600 px set.
