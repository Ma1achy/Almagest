# engine

Parts shared by every kind of thing, as [`docs/modules.md`](../../docs/modules.md) describes them.

| | |
| --- | --- |
| `dist` | one format for distance along a ray, in TypeScript and WGSL |
| `kind` | what a kind is, in TypeScript and WGSL. How to add one: [`docs/adding-a-kind.md`](../../docs/adding-a-kind.md) |
| `rows` | from one declaration: how a record is written into the shared pool, and read here and in the shader |
| `fields/` | what kinds must agree on (height of the ground, water, climate, air): one owner each, changes in a fixed order |
| `items`, `choose` | what exists near by, where it is from the eye, and which level of it is drawn: no memory, so the way there cannot be seen |
| `place`, `fields/near` | fills the ground round the eye, cell by cell, in the workers; what the ground there is |
| `jobs`, `crew`, `builds` | one queue for work in workers, open to anybody with an id and a list of jobs, one for work on the graphics card; the largest error on the screen first |
| `compose` | joins a kind's shader functions with what the engine gives them |
| `things` | what stands in the world, apart from any device |
| `joints` | how the parts of a thing lie now, from its record and the clock |
| `way` | places that move with the clock: an ellipse by the worlds' own law, a round over the land |
| `stand` | how a thing's right-handed axes lie in the scene's left-handed frames |
| `surface/` | the host: chooses, keeps rows and meshes in one pool, sees with four samples a pixel in eight strips, lights, and joins with the spheres' layer |
| `light/` | the sun view: what things near the eye hide from the strongest sun. `view_share` is the one call every shader that lights ground or things multiplies its direct light by |
| `scene` | scenes of kinds, for tests and tools |
| `matter/` | what surfaces are made of, and the one law for the light that leaves them |

The ground close by is made of the same materials: `matter/ground.ts` and `kinds/planet/land/shaders/ground-matter.wgsl` ([`docs/objects/materials.md`](../../docs/objects/materials.md)).

`matter/`: a **substance** (`substances.ts`) is a set of spectra with a source; a **material** (`row.ts`, 64 bytes) names up to four substances and a **family** (`families/`), the law by which they lie. `table.ts` puts both and the black body into the one buffer that `matter.wgsl` reads. Numbers of families and substances are places in their lists: add at the end. The named materials are in `kinds.ts`, the maker of others from seed and place in `endless.ts`, what years do in `age.ts`. How to add a kind or a family, costs and faults: [`docs/objects/materials.md`](../../docs/objects/materials.md). A film's index and its thickness are read; light through a thin thing (`thick_m`) and the material `below` are carried but not drawn yet.

Check the joined shader texts with `node tools/kinds/naga.mjs` (needs `naga`), and look at materials with `node tools/kinds/matter.mjs <folder> side`.

## The host in one picture

After the spheres are traced (`engine/body/pass.ts`), for each of eight strips of the picture:

1. **See.** The depth of the ground where it covers a pixel whole, then one draw a thing, or one a level where its groups of pieces need several: a corner comes from the kind's `K_pose`. Kept a sample: thing, part, edge, own number, normal, uv, depth. Four samples a pixel, 80 bytes, for one strip only (58 MB at 3024 x 1890).
2. **Light.** One compute shader a kind, over the rectangle its things may touch. Samples of one surface are lit once. Suns, their eclipses and the air come from the spheres' own shaders (`engine/body/shaders/light.wgsl`, `engine/body/shaders/air.wgsl`).
   **Points.** What has become too small for its mesh and has `Kind.point` (`points.ts`): lit once a picture by the same `item_light`, then spread over 4 x 4 pixels in each strip and added up in half floats, with the share of the pixel it covers. Made only when there is one.
3. **Join.** What the things hide is taken out of the spheres' light, their own light put in, into three planes of the same formats. The galaxy's passes read those in place of the spheres'.

With nothing in the picture there are no planes, no shaders, no passes, and the bind groups name the spheres' own planes.

Before the spheres are traced, the **sun view** is brought up to date (`light/`): three squares about the eye, 32 m, 256 m and 2 km wide, 1024 texels each (12 MB). A square lies still on the ground's axes and is drawn again only when the eye has gone a sixteenth of its width, the sun half a thousandth of a radian, or a thing in it is another. The blur is the sun's own width times the way to what stands in it.

On ground without air the join darkens the spheres' light by itself, as for level ground; with air, or in bands where heat is seen, the ground's own shader must call `view_share`, and until it does a thing casts no shadow there.

What is put on the ground while somebody looks comes in over 0.8 s (`there` in the head, `arrived` in `kind.wgsl`); until then only the ground is to be seen. **For the ground's own shader:** it should carry what is not there yet from the same record, the field `land.matter` (`broken`; how much of it each width of stones covers is `share` in `src/kinds/loose-stones/index.ts`). `carried_there(layer, face, uv)` in `light/view.wgsl` says whether a width of stones (layer 0: 4 m, each further one half) stands there as bodies by now. It does not do so yet.

Not there yet: the shadow of a planet's rings on things (`surface/pipes.ts` reads `engine/body/shaders/light.wgsl` as plain text, so its `light_at` knows no rings; it must take the text with the scene's parts, by one function shared with the body trace, and their bindings: no second copy of the law), the ground's own shadow on things (a stone in the shade of a hill is lit), shadows of any but the strongest sun, light that has come through one leaf and falls on the next (the sun view takes every thing for opaque), a light list away from star systems, and the ink and chalk modes, which draw the spheres only.
