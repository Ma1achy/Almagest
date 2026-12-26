# Places where things grow, in the engine

The finished places of `cloud/plant-kinds` (`makers/made/old/living-ground/places.ts`) come over one by one as pieces of land made by hand, like the stony ones (`ground-place.md`): `land.place: { maker, at, heading }`. A place can lie on the dry worlds and on living planets; there the land's rivers and lakes stay out of it.

The makers are the old files themselves, in `src/makers/flora/old`: only where they import from is changed, and what is left out stands in the first line of each. Do not edit them. Everything else asks them:

| Part | Whose |
|---|---|
| Growing, leaves and shoots, flowers, species, bark, small plants, their wants | `old/grow, leaf, species, flora, bark, light`, `herbs/plants, bloom, herbs` |
| Ground of the meadow and the autumn wood; where trees stand, their light, which grown form each has; logs, stones | `old/sites, forest, place` |
| What lives on trees and logs: ivy, moss, ferns, orchids, beards of lichen, shelves of fungus; breathing roots | `old/tree, place, more`, read off the scene that they fill by `makers/flora/sites/borne.ts` |
| Ground, causes, stand and points of the mangrove | `sites/causes/*`, old text |
| Records of the places, colour of the ground, small plants and fallen leaves by box, not by camera | `sites/places, caused, floor.ts`: the old steps and numbers, laid out anew |
| Bunches of shoots, levels, the far wood | `kinds/tree`, `kinds/far-wood`: new, nothing old exists |

`src/makers/ground/makers.ts` is the one door to these and to the stony makers.

## Every old place

77 records are places, each by its own old text: `p-` and `c-` of plant-kinds (`makers/flora/old/places.ts`), `s-` of living-ground (`makers/flora/old/scenes.ts`), `l-` of living-places (`makers/flora/old/more-places.ts`, `more.ts`); `meadow`, `autumn wood` and `mangrove` are three of them by their first names. The old `scene` and `build` drew a record for one camera; here `makers/flora/sites/places.ts` and `caused.ts` ask it by box.

Not carried over yet: two views on solved land (hillside, air) and the hills far behind the living-places, which planet-climate solved (`makers/flora/sites/causes/land.ts` `given` takes its files); what is under water (kelp, reef); sticks, roots, trunks, tracks and other things without a plant's name that a record puts down by its `extra`, `traces` and `underTrees`; snow on boughs; leaves under another star; small life; mist.

## The wood far off

A tree is a thing of its own (`kinds/tree`) to ten times its height. There it goes over, blade by blade, into the far wood (`kinds/far-wood`): one thing for all trees of one species, height and bareness in a patch of 130 m, one piece a tree. The tree there is the same grown form, its leaves gathered into 600 blades of the same area, colour and lie; the smaller it is on the screen, the fewer and wider the blades, about ten pixels each, and in the end a body of eight faces. From 300 m, or 14 heights for the tallest, the tallest tree of each 10 m square bears the leaves of all in it. The far wood ends at 1400 m. Everybody who has stems can show them so: `patchesAt`.

Counted at the old cameras, 1600 x 1000 (a picture takes 4096 things):

| | things wanted before | fell out before | from | widest, median | wanted now | fall out now |
|---|---|---|---|---|---|---|
| meadow | 4,174 | 78 | 503 m | 98 px, 39 px | 1,766 | 0 |
| autumn wood | 10,245 | 6,149 | 301 m | 298 px, 64 px | 2,039 | 0 |
| mangrove | 22,427 | 18,331 | 209 m | 130 px, 54 px | 807 | 0 |

A picture also takes 24 million corners. When there are more, the error allowed goes up for all of the picture, so that the wood gets coarser and no part of it is left out (`surface/draws.ts` `Detail`; the host's state has `errorPx`).

## Meadow

Record `meadow` is `p-meadow`, the recipe of `plant-kinds-images/views/meadow.png`. Some 264,000 small plants stand within 60 m of the eye. The bough at the upper left of the old picture is a hazel 3.4 m away.

What differs from the old picture, known without having seen one:

- Light: the engine's sun, sky and shadow, not the path tracer's bounces between blades. No blur of near and far.
- The last band of small plants, from 60 to 80 m, is left out.
- Only a tree close to the first eye grows for its own spot. All others share three grown forms for each age and room, as in the old maker beyond some 18 m.
- What lives on trunks and boughs is drawn to 60 m, and stones too.
- Beyond the far wood (1400 m) the wood is a colour of the ground without height.

## Autumn wood

Record `autumn wood` is `wood-autumn`, the recipe of `living-ground-images/views/wood-autumn.png`. New for it:

- Leaves that have turned: `tree oak leaf, 3 of 8` and so on for oak, birch, maple, hazel and beech, by the pigments and the year of `core/pigment.ts`. Each tree is a little ahead of or behind its kind, and has lost some leaves. Small plants have their autumn colours too.
- Fallen leaves: patches 1.5 m wide of the leaves of the tree above (`makers/flora/herbs/litter.ts`, plants `litter-oak` and `fallen-oak`).
- Logs: one tree in nine has a trunk beside it. `tree/form.ts` makes them with the bark of their kind and more moss, bent to the ground.

Not there: the haze between the trunks, spots and holes in the leaves.

## Mangrove

Record `mangrove` is that of `makers/made/old/living-places/more.ts`, the recipe of `living-places-images/views/mangrove.png`. Its creek is water in the pages of a living planet, so it mirrors like a lake. On a dry world the bed lies bare. Breathing roots stand in the mud. Not there: shells, birds and dragonflies, the mist, and the hills beyond.
