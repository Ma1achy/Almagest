# Galaxies on the new engine's page

ORIGINAL left, NEW right, drawn by the engine's own page on a processor (SwiftShader). Branch of the code: `cloud/look-galaxies`.

## Pictures

### portrait-barred

480x270, enlarged twice; about 20 minutes on 4 cores, a little under one ray in every pixel; 14 GB of memory free. Drawn at commit 75a56378, before the H alpha filter was mended.

Holds: the bar with its lens, the two dust lanes that curl into the ring round the nucleus, both arms, brightness at every radius from 0.3 to 12 kpc within a tenth of the original's.

Worse than the original:
- Colour. The whole disc is mauve where the original is cool grey blue, and the bulge is slightly pink. Partly the filter (mended since, not yet drawn).
- Pink regions are small coral dots of one size. The original's stand in uneven clumps, nearly white in the middle.
- Dust along the arms is a smooth dull red band. The original has dark brown strands and feathers there.
- Knots of young stars are still soft blobs, and few. The picture has only a quarter of the original's width in pixels, so part of this is size.
- The large star complexes on the arm at the lower left are fewer and fainter.
- Beyond 13 kpc the disc ends too soon.
- A faint grid of dots over the disc: rays still missing in some pixels.

## Changed so far

| Fault | Before | Now | Original |
|---|---|---|---|
| Cells of the star map (every knot a soft ball) | 67 pc | 20 pc | 20 pc |
| Densest 1 % of dust at 1 kpc in the barred galaxy, tau V | 0.7 | 5.23 | 5.22 |
| Mean dust at 0.6 kpc, where the ring round the nucleus belongs | 0.36 | 1.89 | 1.79 |
| Bar | one lozenge, more light | lens inside a thin bar, less light | the same |
| Scattered light in the portraits (it fills the lanes) | all of it | 15 %, as in every census galaxy | none |
| Scatter of finitely many stars | none | the original telescope's numbers | in the picture tool only |

## Drawing on a processor

- Before `pr/bones-2` of 31 December, 03:30: 480x270 was at quarter resolution after 26 minutes, because a frame held only some 40 ms of rays. With larger batches the first ray in every pixel took 18 minutes and each further one 3 to 6, on 4 cores, with about 9.5 GB of memory free. `pr/bones-2` now does the same by itself.
- A picture asked for after N rays was never taken: light that goes on marked every frame as changed. Mended in `src/ui/agent/settled.ts` on `cloud/look-galaxies`, commits 75a56378 and 03d90d2a, with a test. Light still to come was also counted as late ("picture work"), so `look --shot --rays 1` ran its whole hour and failed.
- `go` refused `--rays`, so `look --shot --rays N` failed at once. Mended in `src/session/flight/plug.ts`, 2811d2e4. Every session that draws on a processor needs these two.

## Originals

- No old pictures of the Milky Way views were found in the image branches. They have to be drawn with the old engine first.
- `merger-tails` has only a small one, `cloud/port-galaxies-images` antennae.png.
