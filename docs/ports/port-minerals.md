# Worlds of minerals, asteroids, and small bodies from their causes

## Old code

From cloud/planet-elements (3ae538810), whole, in `src/land-makers/planet-elements`: seven asteroids by class (S, C, X, V, E, D, A) and seven round worlds (moon, mercury, mars, ice, sulphur, carbon, metal). Only import paths are changed, and what the type check asked for. `ground/paint.ts` holds the lines of its `render.ts` before the skin is asked. Names: `mineral-asteroid-s`, `mineral-moon` and so on; cameras in `views-minerals.json`, film `planet-elements` in `graph/looks.ts`.

Checked against numbers written by the old program itself (`heightAt`, `Scene.ground`): 504 places, heights within 0.011 of a texel, colours to 1e-6 (tests/unit/made-worlds.test.ts).

**Where the old program disagrees with itself.** One of its broad fields is the height up to which lava stood. Its pages (`planet-surfaces/pages.ts`, `bake`) held that height between 0 and 1 together with the shares, on every page finer than about a ten-thousandth of the radius. So its ground close by had lava in hollows where its own law of heights has none. We follow the law. Its pictures of whole globes are not touched by this; its close picture of a crater may be.

Not drawn as in the old pictures: their stars, and the glow of their lens (4.5 % of the light).

## Ground that is no ball's

A body whose ground reaches farther than a tenth of its radius from its ball is uneven (`relief.ts` unevenOf, `land.wgsl` land_uneven). It still has one height for each way from its middle. On it, slopes and widths of texels are counted on the ground, the first meeting of a ray is found by the gap on both sides, and the search for what hides a sun goes round the whole body. Round worlds keep their numbers. An overhang cannot be shown.

`land/pull.ts` has the pull of the true shape: `upAt(body, place)`, `pullAt`. Against two whole balls less their overlap it is off by 0.9 % in the middle and 8.9 % at the worst, in the corner of a neck.

## Ours: shapes from causes

`land/small.ts` makes a shape from size, stuff, turning, age and birthplace; `land-makers/planet-elements/small.ts` puts the old craters, stones and minerals on it, and says which class a body is by how warm its place is. `body/small-bodies.ts` gives them to the belts' small worlds, comets and small moons of every generated system. The scenes `small-belt`, `small-comet` and `small-splinter` show one each; generated systems have no body under about a kilometre, so the splinter stands only there.

Numbers from papers were read in search extracts, not in the papers: the shortest day of a heap (Pravec and Harris), half of the comets seen close having two lobes (Jutzi), one small asteroid in seven (Safrit and others), roundness from 200 and 300 km of radius (Lineweaver and Norman 2010), the form of splinters (Fujiwara 1978). Ours: the speed at which two bodies crush each other (10 m/s), the shares of the classes, the depth of bowls, the filling of necks.

## The head of a comet

Old code's law and numbers from cloud/planet-air (8ad819e8d, `air.py`, `comet`): dust .11 deep over the ground, thinning with the square of the way out, ending 120 km up; what it scatters and takes, and its phase function, are written out by the old program into `body/coma-dust.json`. Drawn by `coma_along` in `body/thrown.wgsl`; the old camera is the scene `comet-head`. Against the old program's own rays: within 3.6 % where a ray does not cross the nucleus' shadow. Through the shadow the old light was up to a third too low at its edge and up to a fifth too high beside it, most likely because it read what is lit from a stored table of 96 heights and 256 angles; there we follow the law itself, checked against a fine sum. Left out: light sent on more than once (up to 7 % near the ground in the old program), and the grain of the old stand-in ground on the nucleus.

Missing: how much gas and dust there is by the distance to the star, fans, jets and tails, cliffs and pits of comets, dust gathered where the pull is lowest, the flicker of a tumbling body too far off to show its shape, horizons for things that stand on such a body.
