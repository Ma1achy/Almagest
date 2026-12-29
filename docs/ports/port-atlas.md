# Atlas of worlds

From `cloud/world-atlas` (ed1ea4cff), `photoreal/tools/objects/worlds`, now `src/guide/atlas`.

- `worlds.json`: the 256 records, one line each, unchanged. `chem.json`, `sources.json`, `order.json`: unchanged.
- `record`, `laws`, `num`, `check`, `asks`, `mix`, `short`, `sketch`, `adapt`: the old code. Only the parts that read and wrote files for the command line are gone. All sketches, marks and the first 2,000 mixes are the same bits (tests/unit/atlas/worlds.test.ts).
- `world.ts`: new. Makes a scene of a record: suns, the world, its host and its moons, with the size, weight, light, day, tilt, air, warmth and sea of the record. The ground, clouds and colours are the living planet's own for such numbers.
- `bodies.json`: the numbers that a scene needs, taken from `worlds.json`; a test holds the two together.

237 worlds open as `atlas-<name>` and stand in the one list (`src/ui/listed.ts`), none accepted yet.

The words of a record (idea, what one sees, ground, weather, sky, life, builders, ruins) stand on the page of its world, marked as imagined: Find, tab Near, About this world (`words.ts`).

Not shown in the picture:

- The idea, the life and the builders.
- The colour of the seas. That of the ground is taken: every record names a ground (`look.ground`, also in `bodies.json`), `colours.ts` has the colour that the sketches gave it, and `Planet.ground` holds it.
- 19 worlds without a scene: 12 that are no ball (clouds, rings, built things, a star), 5 without a star, 2 with a black hole in place of a star.
- The sketches. They are drawn by `sketch.ts` and have no place in the interface.
