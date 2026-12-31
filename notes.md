# Built things: OLD left, NEW right

NEW is always the engine's own page, drawn by a processor (SwiftShader), with the debug panel hidden by a style rule. The size stands with each picture. No light round had finished ("rounds 0"), so every edge is one ray per pixel. 1920x1080 and 1 ray against 16 are not drawn yet.

## pairs/craft-moon.jpg (craft-moon, 960x540, 14 minutes)
Holds: lander, foil with its sunlit pane, ladder, struts, dish, rails, antennas, both people, visor, rover, craters, stones, long shadows. The whites are white again.
Worse: the ground at the left, at the horizon and in the right corner had not come yet and lies in big flat facets with black gaps (195 meshes to come). Earth is brown where the original is blue. The ground is a little lighter and warmer.
Why it stops there: at 907 s the page began to compile the air and clouds of that Earth, and the browser was killed for lack of memory 13 minutes later.
What was yellow: the page sees with the eye's cones, whose blue lies at 0.44 um. The paints of the maker were read on a straight line from 0.47 um down to their value in the ultraviolet, so white paint sent 79 % as much blue as green. Now 98 % (tests/unit/makers/built/made/colours.test.ts).

## pairs/craft-row.jpg (craft-row, 480x270, 5 minutes)
Holds: every craft, markings, shadows, the grey wall of the studio. Nothing is burnt out.
Mended: the lamp had its whole light, 18 times too much, because the page dropped the share of the original's record; the walls were missing. Both are carried now (src/kinds/built/studio). The specks on the black ship came from the two skins of a thin hull lying in one cell of a coarse cut; at 960x540 none is left after the last change.
Worse: the floor is three times as bright as the original's and lighter than the wall; the plates of the steel booster still differ too much; this pair was drawn before the paints were mended, so its whites are still yellow.

## pairs/station-ring.jpg (station-ring)
The three questions, by numbers of the original's own functions:
1. Exposure. The sun over the air is 133 klm/m2 at 14 degrees. Level ground had 32.2 on the page. In the original it has 19.3 from the sun (0.598 comes through the air) and 9.0 from the sky, 28.3 together. The page's ground had 14 % more, not many times more. The page was white because the meter chose its grey among the few lit points of a black sky.
2. Air. There was none in the scene. The sky and the arch are one far thing of the original (`Ring`), which the page dropped. It is now a record of the scene and a volume of the engine (src/kinds/built/ring-world): its height is measured from the ring's own floor, its walls hold it, and the things on the floor get that air's sunlight and sky light.
3. The far side. The same volume: land, sea, clouds, walls with moss, town lights at night. A test holds its light against the original's numbers (0.598 through the air, 9.0 klm/m2 of sky); four directions agree to three digits or more.
See the picture's own lines below for what still differs.

## No picture
- station-wheel: the eye is right (tests/unit/session/worlds/design-seen.test.ts). 1158 parts were still coming at 139 s, and the page was killed for lack of memory at 836 s, 480x270, limit 13.4 GB. The station has 11 million triangles and every worker holds all of them.
- building-cottage: ground only after 7 minutes, house still coming; sky black, ground burnt out. Not run to its end.
- settlement-village, -city, -lane, -ruin, -coast, the streets and the other stations: not drawn yet on the merged base.
- settlement-camp has no original and no address.

## What was wrong and is mended on cloud/look-built
- no town, building, station or craft had an address on the new page, and then none was offered to the picture
- things hung only under landed worlds, and craft in open space had no light
- coarse meshes were loose, enlarged shards; now closed bodies whose runs meet, with struts kept whole
- a ray tracer's tree was built for every scene and never used: the moon opens in 5.7 s instead of 17.9
- plain boxes filled the view until the mesh came
- `look --shot` did not pass on --within and first drew the opening galaxy

## Fails on pr/bones-2 too (seen at 515b1eb1)
- tests/unit/engine/run/things/strewn-ground.test.ts, 2 tests
- tests/unit/engine/render/things/hits.test.ts, naga rejects clear-hits
- `shots check` on the twin asked before the first picture was up; `go` now waits, but the check itself was not run again
