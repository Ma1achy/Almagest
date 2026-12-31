# Built things: OLD left, NEW right

NEW is always the engine's own page, drawn by a processor (SwiftShader), with the debug panel hidden by a style rule. The size stands with each picture. No light round had finished ("rounds 0"), so every edge is one ray per pixel. 1920x1080 and 1 ray against 16 are not drawn yet.

## pairs/craft-moon.jpg (craft-moon, 960x540, 8 minutes, 5 things still late)
Holds: lander, foil with its sunlit pane, ladder, struts, dish, rails, both people, visor, rover, hills, craters, stones, long shadows. No flat facets are left at the edges.
Worse: no Earth yet (its air and clouds take more memory to compile than this machine has; it was brown in an earlier run); the ground is a little redder; the ring on the roof is broken by one ray per pixel.

## pairs/craft-row.jpg (craft-row, 480x270) and pairs/craft-row-960.jpg (960x540)
Holds: every craft, their markings, legs, fins and shadows; the whites are white; no specks on the black ship; the grey wall of the studio at 480x270.
Worse: the floor is still about a stop lighter than the original's; the plates of the steel booster differ too much from each other; the orange tank is too strong; a pale glow stands round the dark ship (glare of the picture's own camera).
OPEN, for src/engine/render/picture: at 960x540 the wall never comes, though the body pass is compiled at 169 s and the run went on to 1099 s. At 480x270 the same code shows it. No error is told. The same may keep the ring's sky away at that size (not tried).

## pairs/station-ring.jpg (station-ring, 480x270, 9 minutes, 2 things still late)
The three questions, by numbers of the original's own functions:
1. Exposure. The sun over the air is 133 klm/m2 at 14 degrees. Level ground had 32.2 on the page. In the original it has 19.3 from the sun (0.598 comes through the air) and 9.0 from the sky, 28.3 together. The page's ground had 14 % more, not many times more. The page was white because the meter chose its grey among the few lit points of a black sky.
2. Air. There was none in the scene. The sky and the arch are one far thing of the original (`Ring`), which the page dropped. It is now a record of the scene and a volume of the engine (src/kinds/built/ring-world): its height is measured from the ring's own floor, its walls hold it, and the things on the floor get that air's sunlight and sky light.
3. The far side. The same volume: land, sea, clouds, walls with moss, town lights at night. A test holds its light against the original's numbers (0.598 through the air, 9.0 klm/m2 of sky); four directions agree to three digits or more.
Colours: the ring is worked out at the original's three wavelengths and only its finished light crosses into the eye's cones (src/kinds/built/ring-world/crossing.ts). The file src/core/physics/light/colour/crossing.ts that you named is on no branch that can be seen from here.
Holds: ring overhead with clouds, the lines of the wall across the sky, land, path, fence, blades of grass, crowns, shadows, the low light at the right.
Worse: the sky is darker and more saturated and the shade nearly black (contrast of the page's film, 1.4 for each colour alone); the arch still refines in blocks; crowns are lumps at this size (cuts err by about 9 pixels, for a million triangles is all that a picture of 480x270 is allowed).

## Why the ground lay in huge flat triangles
1. The parts of a made scene share one place, and each was cut by its distance from that place: all 314 parts of the ring counted as at the eye and asked for the finest cut, 208 MB of meshes against a store of 144. The largest, the ground, found no room. Each part is now cut by where it stands (tests/unit/engine/render/things/gather.test.ts).
2. A group of copies was priced as if all of it stood at its near edge: 5.0 million triangles counted where 0.9 are drawn, so everything went to the coarsest cut.
3. Meshes were taken 8 MB a frame, in the order of their names. They now come most needed first and by the time that passed; a cut that errs by more than 24 pixels is not shown.
4. Work for far things was asked with so low a priority that it never began. It is now asked by the error it mends.

## Faults of mine on the way
- From "A layer of a hull gives way" to "Crowns seen from afar" the Rust source of the maker did not compile, and made.wasm was an older build with an empty version. Mended; tests/unit/makers/built/made/version.test.ts now holds the two together.
- For some commits things had ten levels where the crowds hold eight, and the ground was missing. Mended, with a test.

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
