# Maps of a world

The info view of a planet or moon has one line, Maps. It opens a list of what is computed for that world and lays the lit one flat: north up, east to the right, with coast, scale, the number under the pointer, and where one is.

A map is a record (`src/photometric/body/maps/record.ts`):

```ts
addMaps(world => world.planet?.giant ? [{
  id: 'bands', name: 'Bands', unit: 'm/s',
  scale: { of: 'signed', most: 150 },
  read: d => eastWind(d),
}] : []);
```

- `read` takes a unit vector in the ground's own axes, north +z, and gives the number the engine draws from. No second calculation. NaN where there is none. What is not computed for a world is not listed.
- `scale`: `amount` (even steps of lightness, with a ramp of `observe/numbers.ts`), `signed` (two-sided, only for numbers with a nought that means something), `shore` (heights about a sea: dark deep water to light shallows, then dark low land to white summits) or `kinds` (names).
- `way` adds arrows, `courses` lines, `says` words in place of the number.
- Units `K`, `m` and `m/s` are written as the visitor has set them.
- The file that calls `addMaps` must be imported where `ui/maps-near.ts` imports `maps/worlds.ts`.

The ground of the whole ball is asked of the living planet's worker once for each world (`maps/ground.ts`: the functions that make its pages, at 128 cells a face), and three worlds are kept. Not mapped: geologies and landforms whose heights take minutes. The soil of an icy body in a star system is not listed, because its ground is drawn with the soils of a dry world.

## Proposal: the same map on the globe

Not built. The views of a galaxy's numbers are an overlay: a pass after the picture sums its rays, colours them by a ramp and draws a legend. A map on the globe can be the same overlay with another way to find the number:

1. The body trace already writes the distance along every ray (`layer_dist`), and the pass of the other senses reads it. From it and the camera follows the place on the ball, and by the ball's ground axes its latitude and longitude. The trace needs no new binding.
2. The number comes from one texture of 1024 by 512 (`r16float`), written once from the record's `read` when a map is chosen. Kinds are read without mixing.
3. The colour comes from the ramp texture of `gpu/numbers.ts`, in the record's steps. `numbersLight` mixes it with the picture under it, as in a galaxy. The coast is where the sign of a second channel, the height, changes.
4. The setting is `numbers: 'world'` with the map's id, so that a link, the camera's graph and the rule against two overlays at once hold for both. The legend is the one of the flat map.

Cost, by estimate: one full-screen pass with three texture reads a pixel, and 2 MB. To settle first: where clouds and air cover the ground the distance is theirs, so the place must be found by the ball's own sphere and not by the distance alone; and which ball it is, when a moon stands before a planet.
