# Galaxies on the new engine's page

ORIGINAL left, NEW right, drawn by the engine's own page on a processor (SwiftShader). Branch of the code: `cloud/look-galaxies`.

## Pictures

### portrait-barred

480x270, enlarged twice; two rays in every pixel, at most 65 minutes on 4 cores; 14 GB of memory free. Commit f8c00ea9.

Holds: the bar with its lens, the dust lanes that curl into the ring round the nucleus, both arms, a cream bulge in a blue grey disc.

Brightness. The disc from 2 to 8 kpc looks 10 to 17 levels of 255 brighter than in the original's picture. That is the exposure, not the galaxy: the original's own linear light (barred-linear-1512x945.npz), developed by its own law at 1512 pixels, is within 7 levels of ours at every radius from 0.3 to 14 kpc. Finer pixels catch brighter grains in the nucleus and set the white point higher. To be seen again in a larger picture. (Earlier notes compared 34 kpc of sky with 38 as if they were the same; pairs are cut to the same sky from here on.)

Worse than the original:
- The dust along the arms is smoother: few feathers and broken strands. A pixel here is 77 pc, in the original 11, so a closer view has to tell how much of it is size.
- Pink regions are single dots of one size. The original has a few large clumps, nearly white in the middle. The blue clusters beside them outshine them.

portrait-barred-one-ray-and-two.jpg, the same place after one ray in every pixel (left) and after two (right). The regular dots of the first pair were pixels without a ray of their own and are gone in both. But the left one still holds the light of the coarse maps: the fine ones came after its rays. A picture taken at the first ray makes every galaxy soft.

### portrait-spiral

480x270, enlarged twice; two rays in every pixel, 40 minutes. Commit 551dd670, before the mending below. To be drawn again.

Does not hold yet:
- The disc is cream and too bright between the arms; the original is blue grey. Taken back through the film, ours had 19 % more red against blue than the original's march over the same maps. The cause is found: a galaxy given a design still took its brightness and colour from the catalogue galaxy at that address. Mended in the next commits; the portrait's light is now within 4 % of the original's in all three filters. The elliptical and the irregular portraits had the same fault.
- Some 5 % too much red against blue is left over at a test of 160x90 before the last of those commits. Not explained.
- Dust stands in thick smudges here. The same maps through the original's own march, at a quarter of the width, are as sharp as the original's, so the maps are not the cause at that size.
- Fewer pink regions, and the blue knots outshine them.
- Our sky has many small dim stars; the original has a few bright ones and small far galaxies.

## Changed so far

| Fault | Before | Now | Original |
|---|---|---|---|
| Cells of the star map (every knot a soft ball) | 67 pc | 20 pc | 20 pc |
| Densest 1 % of dust at 1 kpc in the barred galaxy, tau V | 0.7 | 5.23 | 5.22 |
| Mean dust at 0.6 kpc, where the ring round the nucleus belongs | 0.36 | 1.89 | 1.79 |
| Bar | one lozenge, more light | lens inside a thin bar, less light | the same |
| Scattered light in the portraits (it fills the lanes) | all of it | 15 %, as in every census galaxy | none |
| Light of a portrait, F814W, F555W, F435W | that of another galaxy, 119, 117 and 115 % of its own | its own, 103, 100 and 98 % of the original | 100 % |
| Scatter of finitely many stars | none | the original telescope's numbers | in the picture tool only |

## Drawing on a processor

- Before `pr/bones-2` of 31 December, 03:30: 480x270 was at quarter resolution after 26 minutes, because a frame held only some 40 ms of rays. With larger batches the first ray in every pixel took 18 minutes and each further one 3 to 6, on 4 cores, with about 9.5 GB of memory free. `pr/bones-2` now does the same by itself.
- A picture asked for after N rays was never taken: light that goes on marked every frame as changed. Mended in `src/ui/agent/settled.ts` on `cloud/look-galaxies`, commits 75a56378 and 03d90d2a, with a test. Light still to come was also counted as late ("picture work"), so `look --shot --rays 1` ran its whole hour and failed.
- `go` refused `--rays`, so `look --shot --rays N` failed at once. Mended in `src/session/flight/plug.ts`, 2811d2e4. Every session that draws on a processor needs these two.

- Rounds of rays are not counted anew when finer maps of a galaxy arrive, so `--rays 1` can take a picture of the coarse ones. Until `lightRounds` in `src/engine/render/picture` knows that, ask for two rays or more.
- When the look of the picture changes, rays gathered through the filters before it stay until each is replaced. At one ray the edge-on galaxy was magenta, at 480x270 teal, background and all; after four rays cream, and the same ever after. Choose the look before the flight (`shotStart` does so now) and take two rays or more.
- Named views may hang at opening since 7155e248: `shotStart` hands the view to `open`, which waits for it. Seen in my own tool, not tried with `look --shot`.

## Originals

- No old pictures of the Milky Way views were found in the image branches. They have to be drawn with the old engine first.
- `merger-tails` has only a small one, `cloud/port-galaxies-images` antennae.png.
