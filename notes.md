# Built things: OLD left, NEW right

NEW is always the engine's own page at 480x270, drawn by a processor (SwiftShader), with the debug panel hidden by a style rule. No light round had finished ("rounds 0"), so every edge is one ray per pixel. 960x540, 1920x1080 and 1 ray against 16 are not drawn yet.

## pairs/craft-moon.jpg (craft-moon, 10 minutes)
Near its original: lander, ladder, foil, struts, antennas, both people, rover, Earth, craters, stones, shadows.
Worse: too bright; the foil is flatter and yellower; stair-step edges; Earth shows no blue; the rover's dish and tracks are coarse. 120 meshes were still to come.

## pairs/craft-row.jpg (craft-row, 6 minutes)
Holds: every craft, its place, markings and shadow. The blurred ghost rectangle is gone since the base was merged.
Worse: burnt out and yellowed, no grey wall, the tall booster's steel in dark blocks, a few specks on the black nose and in one band of the tall rocket.
Cause of the first three, not yet mended: the original stands in an evenly glowing studio with a sun of 5.5 % strength. The page's scene carries neither.

## pairs/station-ring.jpg (station-ring, 9 minutes)
Holds: the land, the woods and the path stand where they should.
Worse: burnt out white; no sky and no arch overhead; black cracks and flat facets in the near ground. 222 meshes were still to come.
Cause of the missing sky and arch: the original keeps them as far things (Rust trait Far), which the page's scene drops, as it drops the studio.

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
