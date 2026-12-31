# Skies: what has been seen and what has not

Code: `cloud/look-skies`. Pairs hold ORIGINAL left, NEW right, and only pictures of the engine's own page count.

## No pairs yet

The page has not finished a picture of a sky on this machine, so nothing here claims that a view holds beside its original.

| Run | Size | Ended |
|---|---|---|
| untouched `pr/bones-2` (91ff9b6f) | 480x300 | graphics process killed by the system for memory at 9.4 GB, after some 10 minutes, on 16 GB |
| with the new sky, before the merge of 7a18f74e | 480x300 | killed for memory; it held over 7 GB, with checks running beside it |
| after the merge of 7a18f74e | 480x270 | killed after 7.5 minutes. My own fault: a check ran beside it. The page held 5.6 GB, the graphics process 3.4 GB |
| the same, clouds no longer copied on every frame | 480x270 | stopped by hand after 3.5 minutes: ground programs refused by Chrome, see below. The page levelled off near 4.6 GB |

**In 7a18f74e the ground does not compile in Chrome**: `>>` beside `&`, and `||` beside `&&`, without parentheses, in `ground/page.wgsl` and `matter/surface/vertex.wgsl`. Mended on `cloud/look-skies`, and `validate:wgsl` now refuses such lines (`tools/checks/wgsl/mixed.mjs`). Other branches that merged it need the same mend.

## For whoever mends the boxes in the clouds

`cloud/look-skies` replaces the path that draws a cloud record for each box, for worlds with weather and a surface. The weather of the page is read once over a globe, and the original's own core lays pages, grown heaps, grown storms and depth toward the star from it as one record for the march (`src/kinds/land/weather/sky`). Giants, designs and the outlines of cells keep the old path. The per-box code is not touched, so the small mend and this can be compared when both have pictures of the page.

## Known faults of the new sky

- Thin decks are speckled at coarse sharpness.
- Clouds are laid afresh every ten minutes of the world's clock and do not drift between.
- Land under the clouds is read at some 180 km, so cloud bases over mountains are wrong. Valley fog is not in the new path yet.
- The weather's past is held still while air is followed backward.

## Views

- `storm-day` pointed at a world of 265 K and 4,812 km, and its lens was recorded across the picture as if from top to bottom. It now stands on an Earth twin (284 K, 0.74 bar, seas), 33 km south of a storm, Sun 32 degrees up, 42.68 degrees from top to bottom.
- `orbit-sunrise` had no address. It stands on the same world with the original's height, lens and Sun.
- `ridge-fog` still points at the cold world.
