# Galaxies on the new engine's page

ORIGINAL left, NEW right, drawn by the engine's own page on a processor (SwiftShader). Branch of the code: `cloud/look-galaxies`.

## Pictures

None finished yet.

## Changed so far

| Fault | Before | Now | Original |
|---|---|---|---|
| Cells of the star map (every knot a soft ball) | 67 pc | 20 pc | 20 pc |
| Densest 1 % of dust at 1 kpc in the barred galaxy, tau V | 0.7 | 5.23 | 5.22 |
| Mean dust at 0.6 kpc, where the ring round the nucleus belongs | 0.36 | 1.89 | 1.79 |
| Bar | one lozenge, more light | lens inside a thin bar, less light | the same |
| Scattered light in the portraits (it fills the lanes) | all of it | 15 %, as in every census galaxy | none |
| Scatter of finitely many stars | none | the original telescope's numbers | in the picture tool only |

## Needed in `src/engine/render/picture` (not changed here, it belongs to someone else)

Pictures on a processor are slow because of the batch, not because of the light. `work-bounds.ts` aims at 55 ms of rays a frame, to protect a graphics chip, and the fixed work of a frame costs a processor many times that. At 480x270 the barred galaxy did not get past quarter resolution in 26 minutes.
For the pictures here a private copy had, never committed:
- `BATCH_REACH_MS` 55 to 6000, `BATCH_LATE_MS` 60 to 6000, `FIRST_RAYS` 64 to 8192, `FILL_STEPS_PER_FRAME` 8 to 64;
- `tools/cli/session/hand-page.mjs` without the two waits for the opening galaxy, which `look --shot` never shows.
