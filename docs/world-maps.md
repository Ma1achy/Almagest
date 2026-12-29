# Maps of a world

The info view of a planet, moon or star has one line, Maps. It opens a list of what is computed for that body, in groups of which one is open, and lays the lit one flat: north up, east to the right, with coast, scale, the number under the pointer, and where one is.

A map is a record (`src/kinds/planet/maps/record.ts`):

```ts
addMaps(world => world.planet?.giant ? [{
  id: 'bands', name: 'Bands', group: 'Air', unit: 'm/s',
  scale: { of: 'signed', most: 150 },
  read: d => eastWind(d),
}] : []);
```

- `read` takes a unit vector in the ground's own axes, north +z, and gives the number the engine draws from, or one that follows from such numbers by a law (`kinds/planet/maps/derived.ts`). It is asked by direction from the middle of the body, whatever its shape. NaN where there is none. What is not computed for a world is not listed.
- `scale`: `amount` (even steps of lightness, with a ramp of `engine/camera/observe/numbers.ts`), `signed` (two-sided, only for numbers with a nought that means something), `shore` (heights about a sea: dark deep water to light shallows, then dark low land to white summits) or `kinds` (names).
- `scale` may also be `regions`: which of many, such as basins or plates, each its own colour and without a list of names.
- `group` is one of `GROUPS`.
- `edges` are lines by kind, `spots` single places by kind (with `wide`, a radius as an angle, drawn as rings), `along` the same map at several depths, months or ages: `read`, `way` and `says` get which.
- `way` adds arrows (with `fastest` where the scale is not an amount), `courses` lines, `says` words in place of the number.
- Units `K`, `m` and `m/s` are written as the visitor has set them.
- The file that calls `addMaps` must be imported where `ui/maps-near.ts` imports `kinds/planet/maps/worlds.ts`.

The ground of the whole ball is asked of the living planet's worker once for each world (`kinds/planet/maps/ground.ts`: the functions that make its pages, at 128 cells a face), and three worlds are kept. Not mapped: geologies and landforms whose heights take minutes. The soil of an icy body in a star system is not listed, because its ground is drawn with the soils of a dry world.

The last group, Show, lays the lit map on the globe, turns to both poles, and lays the lines, arrows and places of any map over the lit one; of rivers only the greater ones.

## Maps by a law

| Map | From | Law |
|---|---|---|
| Slope | heights, over one cell of 128 a face | rise over run |
| River basins | reaches of the rivers | the nearest reach, followed to its mouth |
| Dryness | rain, warmth | what the air could take back over the rain: 58.93 mm a year for each degree between 0 and 30 °C (Holdridge 1967) |
| Climate zones | the same | Holdridge's life zones, put together to ten. The engine has no months yet, so the mean of the year stands for theirs |
| Sea temperature | warmth at sea level with its currents | never under 271.35 K, where sea water freezes |
| Sunlight | light of the suns, tilt | mean of the year over the air, for a circular orbit |
| Length of day | the sun's height over the equator now | sunrise to sunset, without air |

Of a star: warmth with its spots now. Of a ball of gas: wind by latitude, cloud and stain from the weather map it is drawn with.

Not there, because nothing computes it: sea ice (no frozen sea is drawn), months and seasons, a star's magnetic field, any number of a black hole, and bodies that are not round (small bodies are balls for now; `Known.shape` is ready for them).

## The same map on the globe

`obs.worldMap` holds the map's id, the maps whose lines lie over it and the step, so links, photographs and the camera's graph keep it (stage Map of a world). The page's last group, Show, turns it on; the globe then follows the lit map, also when the page is shut.

1. `Engine.keepMap` lays the flat map at 1024 by 512, already in its colours, between frames, and only again when its numbers change. It goes to the graphics card once.
2. `engine/gpu/world-map.ts` draws over the finished picture. The body trace has written the distance along every ray: from it, the ball's middle and its axes follows the place, and from the place a dot of the flat map. The map covers seven tenths of the picture under it.
3. What lies more than 2 % of the radius off the round is left alone: the sky, a moon before the world. For a flattened ball of gas its flattening is added.

Clouds take the map at the place under them on the ray, up to some kilometres beside the ground's own. Not drawn on a ring.

## Both poles

A plain map stretches the poles. Show, Both poles lays each half as a disc of true areas (Lambert), north at the left. Lines from one half into the other end at the rim.
