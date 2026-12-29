# Drawn galaxies against real ones

One rig measures real survey stamps and drawn galaxies with the same code, under the same sky, blur, size and
signal cut. It says how the drawn population differs from the real one, and which general rules (with their
spread) would close the gap. It never fits one galaxy, and never hides a wrong model behind a number: a fit that
pushes a number out of its physical range is a report of a missing process.

## One round

    zsh round.sh NAME [COUNT] [PATCH.json]

Builds the engine of this worktree, draws, measures, reads votes, compares, makes the sheets. Resumable. All
heavy work goes through the shared queues, drawing through `../gpu-safe` as well (`GPU_STOP_FILE` must be set).
Results land in `$G/rounds/NAME`: `gaps_*.csv`, `sheet_*.png` (real left, drawn right, not picked), `near.png`.

| tier | size | what it may judge |
| --- | --- | --- |
| usual | a random survey galaxy's brightness and seeing | votes, concentration, colour, axis ratio, one-sided light as a population |
| bright | radius 35 px or more, signal per pixel 4 or more, not edge-on | arm strength, arm number, pitch |
| near | the few resolved mosaics | form of lanes, clumps and spurs; never how common anything is |

The bright cut favours near, bright, large and open galaxies. Its result is not the whole population.

## Files

* `veto.py` held-out systems, by coordinates, before any pixel is opened
* `render.mjs` plans draws from the engine's own population, and draws them; `same.py` compares two engines draw by draw
* `stamp.py` blur, photon noise, real sky; the same path takes a real galaxy farther away
* `measure.py`, `shape.py` the measures; `sample.py` runs them over a list
* `prove.py`, `prove_report.py` known discs (also `ladder`: size and brightness, `edge`: edge-on) through that path
* `bars.py` why bar strength comes back or not: tilt from the picture against the true one, bulge, arms and knots (not run yet)
* `sizes.py` light and half-light radius of each draw against real ones, as planned and after its distance was moved (not run yet)
* `convergence.py` the same draw near and far
* `embed.py`, `votes.py` votes from a frozen encoder: a whole distribution for each question, fitted on counts
* `targets.py`, `real_table.py`, `compare_round.py`, `sheet.py`, `near.py` tables, gaps and pictures
* `fit.py`, `fit_round.py` reweights a bank of draws to the real joint distribution and says which numbers the data do not hold

`compare.py`, `reference.py`, `survey.py` and `paired.py` are the older asymmetry comparison, kept for its tests.

## What the measures can carry

Known discs decide. At usual survey size, pitch, clumps, smoothness, bar strength and dust lane depth do not come
back (bar strength is under test: `bars.py`) and steer nothing. Bars are counted by votes. One-sided light has a floor of about .2 from noise alone, so it
is compared as a population with the same noise on both sides.

Splits are made from a hash of the galaxy's id: fit, check, and a final third that is not opened before the end.
The votes a readout learned from never judge that readout.

## A new engine under the same tools

`round.sh` first redraws seven earlier galaxies and stops at more than 1 % of the light in other pixels. Write down
beforehand what may move them. With the capped walks and the split march those were: rays that reach the cap of the
tree walk (4096 spans, 16 empty answers) or of the march through one galaxy (256 spans); unsound numbers now refused;
the march cut into short pieces; the probes drawn first. Each draw records capped rays and refused numbers. The first
draws had closure at its default, on; readbacks never use its pages. On another base, add every change to light, dust,
colour response, seeds or the population of draws, and draw the seven again even where nothing should differ.

Draws are moved in distance only, until their light is that of a real galaxy. Size left wrong at equal light is a
fault of the model and is reported, never tuned.

Settings: `LAB`, the folder that holds `tmp/` and `refs/`; `MORPHOMETRY_MODEL`, the checkout of the shape model this compares with.
