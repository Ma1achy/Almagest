# Water: page pictures beside the originals

ORIGINAL left, NEW right. NEW is always the engine's own page (`--page bare`), drawn by a processor (SwiftShader). Code: `cloud/look-water`.

## The five points on sea-breeze of 11:15

`pr/bones-2` took this branch at 63b9f12df. Four commits after that one change these points; the last merge, 30adcfb82, has `pr/bones-2` ae3f14c93 in it.

1. **Black dashes: mended in ebd811a32.** Tiles counted a hidden parent as their neighbour and hung no hem beside it. An unfinished page picture with that commit had none left in the sea and one at the horizon.
2. **White patches: foam without form at this size.** They are whitecaps, not holes. At 480 pixels one is a few pixels wide. On the test bench at 1440 they have torn edges. Not yet seen so on the page.
3. **Fine chop: in 6d5df06a3 and 0ea7ad834, not yet seen on the page.** A corner drew 48 single waves, none under 0.14 m, and between 3 and 85 m only six lengths. Waves under 3 m now come from the three finest tiles of the original's own sea maker, laid in its turned patches, riding on the long waves. Every longer wave has a length of its own. On the bench it stands close to the original.
4. **Turquoise line: cause found, mended in 6d5df06a3, not yet seen on the page.** Past the horizon a ray meets the water from its far side; the program took the eye for a diver and filled the whole 6 km with lit water.
5. **No clouds: open.** The sea places have no cloud record, and the program with a whole sky does not build on this machine.

Colder and more violet: our deep water, worked out in the three cones, equals the full spectrum. Measured on the page the sea is about 1.6 times brighter than the original's and slightly bluer.

The columns of `column-coast` are left to the ground session. For them: f75aa156b gives near things the height of made sites too, which `placeHeight` alone does not, and 101d032e1 lowers the eye of that view by 2.2 m to where the original has it.

## The four points on column-coast

1. **Columns missing: never asked for. Proven, and mended in f75aa156b.** They are drawn by the kind `kinds/land/hanging-rock`; no kind is missing. The page sends its view to the drawing worker without the heights of the ground (`frame/render.gpu.ts` passes only `scene` and `known`), so near things were judged from sea level. This place is lifted 60 m: the eye counted as 65 m up, and the columns' layer reaches 45 m. It was never asked for; the log showed cells of the layers for far cliffs only.
   - Counts after 1 minute: late 816, of them things 809, kind-column-coast 2, coarse galaxy 1, galaxy regions 1, web tiles 1, spiral galaxy 1, ground 1. After 5 minutes: late 1925, of them ground 853, ground detail 259, things 809. Things drawn: 0 both times. None of the 809 was a column. That run was then stopped to mend the cause.
   - The first run had 28 minutes and never named a column either.
   - This held on every lifted place and for every kind with a short reach, not for this coast alone. Now the worker keeps the ground it makes and reads the height there. A test holds it. Not yet seen in a picture.
   - Slow too: one block of columns takes 0.2, 0.9 and 4.2 s at three sharpnesses beside a drawing page, where the code expects 0.01, 0.06 and 0.3 s, and 169 blocks stand within 12 m.
2. **Camera: it was wrong, but too high, not too low. Sun: right.** Recomputed from the original's code: way of looking (97, -11 degrees), lens (66 degrees across) and Sun (23 degrees high, at 55) equal the original's. The eye did not: the original counts its 2 m from the rock, our tool counted from the water. It stood at 5.3 m where the original stands at 3.1 m. Mended for this coast, the chalk coast (2.2 m), the causeway views (1.8 and 2.2 m), the terraces (0.1 m) and the biome views. It looked low because the columns under the eye were missing.
   The evening look of the light at 23 degrees is not explained yet.
3. **Pale green sheets**: most likely ledges of the foot close under the surface, lit through shallow water. With the columns standing they would be hidden. **Round pale spots**: single bright rays, of glint or foam, spread to discs by the coarse passes of an unfinished picture; the same discs on sea-breeze shrank to small whitecaps when it filled. Both read from the picture and the code, not proven.
4. **Dots in the glare**: half of the pixels had no ray yet, which gives the checkered pattern. Under it the short waves do lie in too regular rows; that part is a true fault and still open.

## Pairs

### [sea-breeze](pairs/sea-breeze.jpg), 480x270 enlarged. **Much nearer. It does not hold beside the original yet.**

Drawn by the page in 60 minutes with the water of 63b9f12df, a ray in every pixel. The page did not call it settled.

Better than the pair before: the white streaks of the far water are gone, the tone is even, long waves carry smaller ones.

Worse, largest first:

1. Black dashes in slanting rows. Gaps between water tiles; this picture still had a hem on one side only. The other side is in the code since, not seen yet.
2. The water is smoother than the original's, which is full of small ripples, and the ripples lie in too regular rows.
3. A bright blue line along the horizon. Cause not known.
4. Colder and more violet than the original; waits for `crossing.ts`.
5. No sparkle of the sun on the left, only a soft patch. No clouds. The sky is paler.

### [column-coast](pairs/column-coast.jpg), 480x270 enlarged. **Failed. Nothing like the original yet.**

Drawn by the page in 28 minutes, stopped by hand with about half of the pixels done, with the water of commit fc96c28f. It stands here for `basalt-shore`, which has no place on its world.

Right: clear shallow water, green over the ledges below, glint of a low star to the right, ground seen bent through the waves.

Worse, largest first:

1. The basalt columns of the foreground are missing. Only the far ones on the skyline stand. Cause found since, see above.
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
