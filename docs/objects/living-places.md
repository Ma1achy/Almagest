# Places where things grow, in the engine

The finished places of `cloud/plant-kinds` (`living-ground/places.ts`) come over one by one as pieces of land made by hand, like the stony ones (`ground-place.md`): `land.place: { maker, at, heading }`. A place can lie on the dry worlds and on living planets; there the land's rivers and lakes stay out of it.

Two makers, behind the one interface `Living` (`src/flora/sites/places.ts`):

| Part | living-ground | living-places |
|---|---|---|
| Places | `sites/places.ts`: meadow, autumn wood | `sites/caused.ts`: mangrove |
| Ground, warmth, wetness, soil | `sites/site.ts` | `sites/causes/land.ts` |
| Trees and bushes | `sites/wood.ts` | `sites/causes/stand.ts`, `points.ts`, `cause.ts` |
| Small plants | `sites/floor.ts` | `sites/caused.ts` |

`src/ground/makers.ts` is the one door to these and to the stony makers.

The laws and numbers are the old makers'. `tests/unit/kinds/living-places.test.ts` compares the port with runs of the old code: the same trees at the same spots with the same own numbers, the same ground, the same plants. The shapes of plants and trees are those the engine already has (`src/flora/herbs`, `src/flora/trees`). The kinds `herb` and `tree` ask the place what stands where, and keep their own sowing out of it. `herb` is off unless its `amount` is set.

## Meadow

Record `meadow` is `p-meadow`, the recipe of `plant-kinds-images/views/meadow.png`. Some 264,000 small plants stand within 60 m of the eye. The bough at the upper left of the old picture is a hazel 3.4 m away.

What differs from the old picture, known without having seen one:

- Light: the engine's sun, sky and shadow, not the path tracer's bounces between blades. No blur of near and far.
- The last band of small plants, from 60 to 80 m, is left out.
- Only a tree close to the first eye grows for its own spot. All others share three grown forms for each age and room, as in the old maker beyond some 18 m.
- Ivy and what else lives on trunks and boughs is not drawn.
- The few stones are not there yet.
- Beyond the trees drawn (450 m) the wood is a colour of the ground without height.

## Autumn wood

Record `autumn wood` is `wood-autumn`, the recipe of `living-ground-images/views/wood-autumn.png`. New for it:

- Leaves that have turned: `tree oak leaf, 3 of 8` and so on for oak, birch, maple, hazel and beech, by the pigments and the year of `matter/pigment.ts`. Each tree is a little ahead of or behind its kind, and has lost some leaves. Small plants have their autumn colours too.
- Fallen leaves: patches 1.5 m wide of the leaves of the tree above (`flora/herbs/litter.ts`, plants `litter-oak` and `fallen-oak`).
- Logs: one tree in nine has a trunk beside it. `tree/form.ts` makes them with the bark of their kind and more moss, bent to the ground.

Not there: the haze between the trunks, spots and holes in the leaves, mushrooms on the logs.

## Mangrove

Record `mangrove` is that of `living-places/more.ts`, the recipe of `living-places-images/views/mangrove.png`. Its creek is water in the pages of a living planet, so it mirrors like a lake. On a dry world the bed lies bare. Not there: breathing roots that stand in the mud (`pegs`), shells, birds and dragonflies, the mist, and the hills beyond.
