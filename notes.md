# Water: page pictures beside the originals

ORIGINAL left, NEW right. NEW is always the engine's own page (`--page bare`), drawn by a processor (SwiftShader). Code: `cloud/look-water`.

## The four points on sea-breeze

The pair below is older than these changes. A new page picture is being drawn; until it is here, none of them has been seen on the page.

1. **Too much white: changed.** The original lays a pixel on the water as a strip, its width over the cosine and at most forty times as long, takes several samples along it, and mirrors with three slopes for what is finer. Now each wave is filtered by how it crosses that strip and goes into the roughness, the mirror uses the three slopes, and the search for the surface no longer leaps to another wave.
2. **Dark dotted lines: changed.** They were gaps between water tiles of different sizes. Each open edge has a hem now. The dashes at the horizon should have the same cause; that is not proven.
3. **Colder, more violet blue: open.** `src/core/physics/light/colour/crossing.ts` is not on `pr/bones-2` at 7155e2481 nor on any `cloud/look-*` branch. It has to be pushed first.
4. **No clouds: not late, there are none.** The `sea-*` places have no cloud record. With one they need the big program of a whole sky, which this machine cannot build.

Questions: is there an address for `water-column` in today's catalogue? Does the session of the ground know why the near columns of `column-coast` are missing?

## The four points on column-coast

1. **Columns missing: neither proven late nor a missing port.** The kind that draws them exists, `kinds/land/hanging-rock`, and its list names `kind-column-coast`. Tried alone it finds 169 blocks of columns within 12 m of the eye, and makes their shapes.
   - Time the page had: 28 minutes. All ground had come after some 16 minutes. From then on it named one late thing, "picture work", and no `things`. The counts by kind were not kept; that was my omission. The next run logs them.
   - Suspected, not proven: they were never asked for. Things of this layer are asked for when the eye is within 45 m of the ground. This place is lifted 60 m over its ball, so the eye stands 65 m over the ball and 7 m over the ground. If the page does not hand over the height of the ground (`highM` in `engine/simulate/surface/level/near-grounds.ts`), the eye counts as 65 m up and nothing is asked for. The next run logs this number.
   - Slow too: one block takes 0.2, 0.9 and 4.2 s at three sharpnesses, beside a drawing page. The code expects 0.01, 0.06 and 0.3 s.
   - The slopes in the picture are the foot of the columns, which the place lays 3 m under their tops.
2. **Camera and Sun.** Both are the ones recorded for this place: 11 degrees down, Sun 23 degrees high. The eye is 5.3 m over the sea and should stand on the columns; without them it hangs in the air over the foot, which looks lower and nearer to the water. Whether the recorded Sun equals the original's is not checked. The light looked like evening at 23 degrees, which is wrong and not explained.
3. **Pale green sheets**: most likely ledges of the foot close under the surface, lit through shallow water. With the columns standing they would be hidden. **Round pale spots**: single bright rays, of glint or foam, spread to discs by the coarse passes of an unfinished picture; the same discs on sea-breeze shrank to small whitecaps when it filled. Both read from the picture and the code, not proven.
4. **Dots in the glare**: half of the pixels had no ray yet, which gives the checkered pattern. Under it the short waves do lie in too regular rows; that part is a true fault and still open.

## Pairs

### [sea-breeze](pairs/sea-breeze.jpg), 480x270 enlarged. **Not done. It does not hold beside the original yet.**

Drawn by the page in 40 minutes, one whole round: every pixel has a ray of its own. It was taken as the time ran out; the page did not call it settled.

Right: long waves with ripples on them, dark near water, sky mirrored far away, a whitecap, horizon and light in their places.

Worse, largest first:

1. Dark dashed lines run across the water. Tiles of different sizes meet there with a gap between them, and the dark behind shows. **Not mended yet.**
2. Too much contrast: the far water is nearly as bright as the sky, the near water nearly black. The original is an even, deep blue.
3. Hard bright and dark specks on far waves: one ray a pixel.
4. The whitecap is a soft spot without lace at this size.
5. No clouds and no swell from afar; the original has both.
6. No sparkle of the sun on the left, only a pale patch.

### [column-coast](pairs/column-coast.jpg), 480x270 enlarged. **Failed. Nothing like the original yet.**

Drawn by the page in 28 minutes, stopped by hand with about half of the pixels done, with the water of commit fc96c28f. It stands here for `basalt-shore`, which has no place on its world.

Right: clear shallow water, green over the ledges below, glint of a low star to the right, ground seen bent through the waves.

Worse, largest first:

1. The basalt columns of the foreground are missing. Only the far ones on the skyline stand. Cause not yet known.
2. A dark green sheet lies over the land on the left: water where the original has dry rock. It may come from the first fault.
3. Low, warm, dim light where the original has a clear blue day.
4. The glint is a woven pattern; the waves lie in too regular rows.

No other water view has given a picture on this machine. `water-column`, `reef-garden-2m` and `basalt-shore` were asked for first: the first has no address that is found, the last no place on its world, and the reef has not been drawn yet.

## Runs that failed

Machine: 4 cores, 16 GB, nothing else running unless said.

| View | Size | Minutes | Memory of the graphics process | What it was doing |
|---|---|---|---|---|
| spring-pool, untouched `pr/bones-2` (91ff9b6f) | 960x540 | 9 | 7.7 GB, killed by the system | checks ran beside it; my own fault |
| spring-pool | 480x270 | 9 | 8.4 GB, crashed | building `Compose body space` with the clouds in it |
| spring-pool | 240x135 | 7 | 10.4 GB, crashed | the same |
| spring-pool, steam with a program of its own | 480x270 | 13, stopped by hand | 1.6 GB while building, then 0.6 GB | every program built. Then some 200 s a frame, and each frame brought only a few hundred of 2,729 pages of ground |
| tidal-flat | 480x270 | 13 | 12.5 GB, killed | building the ground's drawing programs |
| tidal-flat | 480x270 | 12 | 12.1 GB, stopped by hand | the same, at their first use |
| tidal-flat, painted ground | 480x270 | 25, my limit | 0.8 GB | every program built after 7 minutes, then waiting for late pages |
| water-column | 480x270 | 3, stopped by hand | 0.1 GB | nothing: its address `10/263/248/270/0>0/0/0/0/24222>C5` finds no galaxy in the catalogue of today |
| sea-breeze, four runs | 480x270 | 9 to 14 | 1.3 GB | each showed a fault, see below |

The air, clouds and water in one program, built by themselves in the same browser: 13.4 GB after 220 s and dead. Air, steam and water: 222 s, 1.6 GB.

**Pace on a processor.** The page asks for 256 pages of ground and sends 3 MB of light a frame. That is right at 60 frames a second and means half an hour here, where a frame takes one to four minutes. For the sea pictures both limits were raised in the copy that drew them (`MOST_ASKED`, `LENT_AT_ONCE` in `session/things/ground.ts`, `STAGE_BYTES` in `picture/matter-stage.gpu.ts`). It changes how fast a picture fills and nothing in it.

## Found by looking, and mended

| Fault | Before | Now |
|---|---|---|
| The sea near the eye was missing | the marks on the water were drawn from the newest corners and named triangles that the light picture had not received yet. On a real chip this is a gap in the water for some frames at each change of detail | marks are drawn from the corners that stand in the light picture |
| Black ragged lines along crests | a mirrored ray under the horizon met nothing | it meets the next wave, as in the original |
| Blue specks in deep water seen from above | single grains and knots of the net of light | their mean |
| Deep water too dark | divided twice by the index squared, 1.8 times | once, as the original |
| Bubbles under breaking waves | carried over, drawn nowhere | light the water and hide the bed, by the original's sixteen steps |
| Whitecaps | a grey mean between the corners of a tile | break along the crests, tear, open behind them for six seconds, and are drawn out along a gale; cover against the share asked for: 1.04, 1.00, 0.80 times at 8, 16 and 28 m/s |
| Light through the tops of waves | missing | the original's law |
| The eye looks through water as through glass | bed drawn straight under the ray | the ray bends at each wave and meets the bed where it goes |
| Banks and tidal flat | dry | wear a film of water |
| Sea before the basalt columns | a light air of 1 m/s | the wind that its recorded waves mean, some 3.5 m/s |
| Steam of a spring needed the program of a whole sky | cannot be built here | a program of its own, 15,253 lines unrolled beside 22,251, with the same depths to the last digit on 60 rays |
| Ground under a deep sea stayed coarse, and the sea on it | level 12 under four kilometres | as fine as the sea over it needs |

## Still short

- Short ripples lie in too regular rows. In the original they ride on the long waves; the shader keeps the 48 steepest waves and does not move them sideways.
- No swell from afar in the open seas (the original has 0.8 m at 120 m, and 2 m at 190 m in the gale), and no clouds over them.
- The light of steam has been checked by reading only; its depths are checked by numbers.
- Rapids of rivers have no foam of their own yet.

## Views without all they need

- `water-column` has no original and no address that is found.
- `basalt-shore` gives a body and a direction, but no place on it and no height. `column-coast` shows the same rock beside the sea and has its original.
- `river-dusk`, `storm-lake`, `river-bank-*` and `alpine-lake` have no place or address yet.
