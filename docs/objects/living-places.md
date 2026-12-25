# Places where things grow, in the engine

The finished places of `cloud/plant-kinds` (`living-ground/places.ts`) come over one by one as pieces of land made by hand, like the stony ones (`ground-place.md`): `land.place: { maker, at, heading }`. A place can lie on the dry worlds and on living planets; there the land's rivers and lakes stay out of it.

| Part | File |
|---|---|
| Ground, warmth, wetness, soil; where wood stands | `src/flora/sites/site.ts` |
| Trees and bushes, each with its age, room and years | `src/flora/sites/wood.ts` |
| Small plants, in three bands of distance | `src/flora/sites/floor.ts` |
| The places, one record each; colour of the ground | `src/flora/sites/places.ts` |
| One door to all makers | `src/ground/makers.ts` |

The laws and numbers are the old maker's. `tests/unit/kinds/meadow.test.ts` compares the port with a run of the old code: the same trees at the same spots with the same own numbers, the same ground, the same plants. The plants' and trees' shapes are those the engine already has (`src/flora/herbs`, `src/flora/trees`); the kinds `herb` and `tree` ask the place what stands where, and keep their own sowing out of it. `herb` is off unless its `amount` is set.

## Meadow

Record `meadow` is `p-meadow`, the recipe of `plant-kinds-images/views/meadow.png`. Some 264,000 small plants stand within 60 m of the eye. The bough at the upper left of the old picture is a hazel 3.4 m away.

What differs from the old picture, known without having seen one:

- Light: the engine's sun, sky and shadow, not the path tracer's bounces between blades. No blur of near and far.
- The last band of small plants, from 60 to 80 m, is left out.
- Only a tree close to the first eye grows for its own spot. All others share three grown forms for each age and room, as in the old maker beyond some 18 m.
- Ivy and what else lives on trunks and boughs is not drawn.
- Leaf litter, fallen logs and the few stones are not there yet.
- Beyond the trees drawn (450 m) the wood is a colour of the ground without height.
