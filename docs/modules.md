# One module shape for everything in Almagest

Status: 24 December 2026, design, no code changed. It fits `universe-architecture.md` (one scene, addresses, one error knob, steps U0 to U12) and `planet-architecture.md`. COUNTED = from code; TARGET and ESTIMATE are not measured.

**One correction to the starting fact.** A first piece of planet already runs in the engine, on `scratch/planet` dc2dfb59e: a turning globe with craters, ground made from its history, heat through the day, thin dusty air, two suns and eclipses (`src/photometric/body/`). Water, clouds, plants, animals and buildings do not. So planets are ported **onto that body pass**, not onto a new one.

**Corrections from building it (24 December).** The code in `src/engine/` is right where this page differs.

- An item may be a patch with `pieces`. `K_pose(it, piece, v) -> Vertex` and `K_matter(it, h, fp) -> Matter` take the item's head, not a row number; `Hit` has the point, `part`, `edge` and `own`.
- `Matter` is the longer one of `engine/matter/matter.wgsl`. Kinds reach materials only through `mat_at`. `K_matter` may not read shared fields: what an item needs of the ground goes into its row when it is placed.
- `row`, `fixed`, `time` and `band` of a kind take the place of `record`, `rows`, `timeRows` and `bandRows`. `shines`, `veils`, `weighs`, `sounds`, `modes` and `nature` are not in the type until a host reads them.
- 2.2: `seen_what.y` is part 16 bits, edge 8, own 8. A new plane `seen_form` (rg32uint) holds the normal and uv, each 2 x 16.
- 2.1: See for the ground stays in the body pass until H7 splits it; until then the join carries the weight.
- 2.4: every ground shader must multiply its direct light by `view_share`, or nothing that stands on it casts a shadow there.
- 2.3: `cover` is `{ share, heightM, light }`, owned by `tree`; not by layer yet.
- Items live in a flat map until the one tree can hold things on a turning ground.

**Where the pieces went (24 December, evening).** For every port that still changes the old big files:

- **The sampler**, `engine/volume/shaders/vt-sample.wgsl`, is only a list now. Its text is in `src/engine/volume/shaders/sample/`: types, system, gas, bricks, halo, cursor, glow, dense, sample, columns, bounds. TypeScript and tests take the joined text from `engine/volume/sample-wgsl.ts` (`SAMPLE_WGSL`), never from the list.
- **The march**, `dust-volume-march.wgsl`, is only a list too. Its text is in `src/engine/volume/shaders/march/`: bindings, ray, light, regions, stars, segments, state, whole, tiles, subspans, classify, tail, starlit, dense, prim. Joined text: `engine/volume/march-wgsl.ts` (`MARCH_WGSL`). Moving a change over: find the function's name in the new files; no function was renamed.
- **From a pixel to its ray** there is one function, `pixel_ray` in `engine/volume/shaders/march/ray.wgsl`.
- **Optional parts** of the march, the sampler and the star map (carried gas, uneven discs) stand at places with names: comment lines `#wraps`, `#place`, `#instead`, listed in `engine/volume/marks.ts`. No part may look for its place by other text. Parts of the body trace (rings, stars, holes, living worlds) do the same through `engine/body/parts.ts`.
- **Rows of tables** are declared once, in TypeScript (`engine/table.ts`; `HiiRows` in `engine/volume/layout.ts`, the frame's, a galaxy's, the bands' and the eye's rows there too, the gas's in `makers/galaxy/physics/dust/gas-rows.ts`). Write them by name, read them in shaders by the constants (`HII_MAP`) that `node tools/rows/write.mjs` puts there. A bare row number is refused in review; `tests/unit/shader-rows.test.ts` fails when a block is out of date.
- **The black-body law** is `radiance` in `core/planck.ts`, no longer in `engine/body/scene.ts`.
- **Lensing** has one folder, `src/photometric/lens/` with `src/engine/light/lens/shaders/`. `physics/lensing` and the hole's path files moved in.
- **Settings** have no Engine tab: what is for developers is behind F3 (`app/instruments.ts`, `ui/overlay.ts`).
- **Every new dispatch** goes into `docs/gpu-work.json` with its bound. **Moves are proved** by `node tools/moves/check.mjs`: it compares the finished shaders of two commits.
- **The volume's host**, `engine/volume/host.ts`, keeps the life of the scene. Its types are in `scene.ts`, building it in `scene-build.ts`, the bind group in `group.ts`, the rows of a frame in `frame-rows.ts`, uploads in `scene-upload.ts`, tree view and counters in `scene-look.ts`, all in `src/photometric/volume/`.
- Next to be split: `dust-volume.ts` (H5). A port that changes it does well to hand that part over soon.

**When a port is done (24 December).** Not when its tests pass, but when the engine's own picture stands beside the best old one of this project, at the same view, seed, light and time, and holds; for what moves, a clip beside the clip.

- **From 25 December: the old code itself comes in, and must give the old numbers at the old camera.** A maker in Rust runs unchanged as wasm in a worker (`src/core/wasm.ts` is the one way to load, hold and version it); TypeScript and WGSL come over whole; what was Python or C++ is ported line by line. A test holds points, sizes, counts, colours or light along rays against the old program's output, with the tolerance said. Without that proof a port is not done, and is not joined as done.
- Makers that several things share (matter, stone, plants, bodies) are in the engine once.
- A port may be joined when its code is sound and, switched off, it costs nothing and changes no pixel. It is switched on for visitors only when its verdict is "holds".
- Each file in `docs/ports` has a line `Reference: name; verdict; missing: ...`. It names the reference by its file name, never by a path on somebody's machine. Verdicts: holds, falls short, not drawn by the engine.
- Where a picture differs because the physics was mended (no tint, no film trick), the sheet says so. Where the engine once drew something better than now, that is a regression, and it is mended before new content.
- What is matched are this project's own pictures. Names and designs stay our own.

## 1. The module shape

**In one paragraph.** A *kind* (nebula, ocean, herd) is one folder and one line in a list. It turns causes into plain *records*, says how big its error is at each level, and gives a few shader functions with fixed names. It never owns a loop over pixels and **never adds a binding to one**. Four *hosts* own the loops: **surface, volume, points, light**. The engine writes the glue between hosts and kinds, so nobody edits a hot file to add a kind.

### 1.1 The type

```ts
// src/engine/kind.ts
export interface Kind<R extends object, S extends object = {}> {
  id: string;                                   // 'ocean': folder name, shader prefix, settings branch
  under: FrameKind[];                           // frames it may hang from: universe, galaxy, system, body
  record: RowSpec<R>;                           // fields, units, packing; TypeScript and WGSL readers are both generated from it. Always three
                                                // blocks in this order, by how long they hold: `fixed` (record, settings), `time` (T), `band` (bands)
  unit?(r: R): { lengthM: number; timeS: number };                       // of its frame, for every length and time its shader sees; default m and s
  settings: SettingsSpec<S>;                    // section 5: default, range, unit, help, and what a change makes again
  imagined?: true;                              // off by default; its own lane of chance; may not write a shared field while off

  // Causes in, records out. Pure: same seed, place and settings give the same records, in any order, on any machine.
  place(ctx: PlaceContext<S>, cell: Address): Iterable<Item<R>>;
  region?: { cellM: number; solve: Job<R> };    // things that cross pages (roads, rivers): solved once for a large cell, joined at points drawn on its border
  bounds(r: R, t: Time): Bounds;                // ball or slab in the parent frame; never too small. The engine widens it by the lens's reach

  // Detail. Level 0 is always there, from the record alone in closed form or by a small table shipped with the kind: no job, no build.
  levels: readonly Level<R>[];                  // coarse to fine

  // What it gives to others.
  shines?(r: R, t: Time, band: Bands): LightSource | null;   // enters the one light list; one number a band, or a table by angle and band. Works without any job
  veils?(r: R): Veil | null;                    // dims its parent's own light by direction, for every reader, and gives the heat back
  sounds?(r: R, t: Time): SoundSource | null;   // for the sound view: place, loudness by pitch, when each pulse left
  weighs?(r: R): MassTerm[];                    // lensing and the dark matter view
  fields?: { reads: FieldId[]; writes: FieldWrite[] };                  // section 2.3

  work?: Record<string, Job<R>>;                // worker or WASM: input rows -> typed arrays, with an estimate in ms. The results are `made`, by name
  rows?(r: R, s: S, made: Made): Float32Array;  // the fixed block, where packing the record is not enough
  timeRows?(r: R, t: Time, made: Made): Float32Array;                    // the time block: a function of T, written whole each frame it is drawn
  gpu: GpuPart<R>;
  bandRows?(r: R, band: Bands, made: Made): Float32Array;                // only this is made again when the band changes
  nature?: Nature<R>;                           // volumes and moving things: store, path, keeps, lives (VOLUMES.md 2)
  modes?: Partial<Record<ViewMode, 'same' | 'hidden' | ShaderText>>;    // default 'same'; a missing band says so on screen
  proof: { twin?: CpuTwin<R>; scenes: SceneName[]; laws: LawTest<R>[] };                 // section 1.5
}

export interface Item<R> { at: Address; frame: Frame; seed: Name; data: R }
export interface Level<R> {
  error(r: R): { lengthM: number; light: number };   // what this level gets wrong: size, and share of its light
  bytes(r: R): number;                               // graphics memory
  needs?: { job?: string; build?: string };          // made before it may be shown; until then the level below draws
}
export interface GpuPart<R> {
  surface?: { trace: ShaderText } | { mesh: MeshSpec<R>; pose: ShaderText };   // both end in the same Matter
  volume?: { text: ShaderText; cost: 'shared' | 'own' };    // 'own': its own pass, joined by distance (black hole disc, jets)
  points?: { text: ShaderText };
  builds?: Record<string, BuildPass<R>>;                    // fills pages or bricks; a cap in ms a frame is shared by all kinds
  pages?: PageUse[];                                        // tiles it wants from the shared atlases
}
```

**The engine, not the kind, chooses the level:** the coarsest whose `lengthM` is under `e` pixels and whose light error is under `1 % x e`, and which is ready. That is the ladder of the universe plan, for all kinds at once.

### 1.2 The shader side

A kind writes functions with its own id in front. **Hard rule: a kind binds nothing in a host's loop.** The portable limit is 8 storage buffers, 16 textures and 4 storage textures a stage; the body trace has one buffer and one storage texture left (COUNTED), and the march is about as full. So a kind reads **shared heaps**: `rows` (records), page atlases by format, one brick atlas. In the march `rows` *is* today's `vt_tables`: nine storage buffers are declared there and an entry may use eight, so a new one does not fit. If it needs more, it gets its own pass. In its own build passes it may bind what it likes. The check at start-up refuses a kind that breaks this.

**Texture budget of the march.** The portable limit is 16 sampled textures for everything a pipeline's layout names, used or not. Group 0 names 5: two star maps, the frame before (one array of three), the eye's starlight, the regions' light. Group 1 names 8: halo bricks, the noise table, gas maps, front maps of regions, shell maps, small 3d tiles, and two of the stored flows (bricks, their index). That is 13, which leaves three for the hosts to come.

| Kind | Textures | What it shares |
|---|---|---|
| Disc and halo | 3 | gas maps, halo bricks, noise table |
| H II regions | 1 | front maps; stirring and the stored sum are among the tiles |
| Remnants, wind shells | 1 | shapes and light in one atlas |
| Planetary nebulae | 0 | their maps are among the tiles (`engine/volume/tiles.ts`) |
| Stored flows | 2 | the index holds whole numbers, so it cannot share with half floats |
| Dark matter, crafted gas, clouds, clusters | 0 | rows, or a layer of the front maps |

**Texture budget of the body trace.** 13 with all its parts, held by `tests/unit/body-budget.test.ts`; three stay free; the views from the suns have the thirteenth. A part's small tables go into the shared ones (`engine/body/tables.ts`).

A new kind gets **no texture of its own**: it asks for room among the tiles (3d, rgba16float), adds a layer to the front maps (2d array, rgba16float) or keeps to rows. An atlas that grows is made only for a scene that needs it. What a volume stores ([volumes.md](volumes.md), `K_fill`) goes among the tiles too, so that volumes that overlap can share one loop without a binding each.

```wgsl
// Given to every kind (engine/kind.wgsl). Lengths in the kind's frame; Light is one value a channel.
struct Ray    { o: vec3f, d: vec3f, width: f32, spread: f32 }          // footprint = width + spread * t
struct Way    { p: vec3f, energy: f32, d: vec3f, spin: f32, delay: f32, rate: f32 }   // a point on a path; see "Paths" below
struct Seg    { t0: f32, t1: f32, fp: f32 }
struct Medium { ext: Light, sca: Light, glow: Light, g: f32 }          // per unit of s; glow is light as the eye will get it, all shifts made
struct Part   { through: Light, add: Light, sca: Light, lit_at: f32, dust_at: f32 }   // a whole segment, and where its light and its dust sit:
                                                                        // kept tiles move by these, so every kind that shines must give them
struct Hit    { t: f32, n: vec3f, item: u32, uv: vec2f }
struct Matter { sub: vec4u, share: vec4f, rough: f32, kelvin: f32, shade: f32, below: u32 }  // below: medium under the surface, 0 none

// Volume kinds
fn K_at(row: u32, w: Way, fp: f32) -> Medium;            // what is at a point
fn K_most(row: u32, mid: vec3f, half: vec3f) -> vec2f;   // extinction and glow are never more than this in the box; 0: nothing there
// optional
fn K_stride(row: u32, w: Way, fp: f32) -> f32;           // s in which the medium changes about e-fold along this way; never past the next thing it can meet
fn K_over(row: u32, r: Ray, s: Seg) -> Part;             // it knows a whole straight stretch exactly
fn K_fill(row: u32, uvw: vec3f, half: vec3f) -> vec4f;   // its field, to be stored; half: half a cell, so it can fade what a cell cannot hold
fn K_was(row: u32, p: vec3f, dt: f32) -> vec3f;          // where what is here now was dt ago
// Surface kinds
fn K_hit(row: u32, r: Ray, s: Seg) -> Hit;               // trace, or
fn K_pose(row: u32, v: u32, t: f32) -> Vertex;           // mesh
fn K_matter(row: u32, h: Hit, fp: f32) -> Matter;
// Point kinds
fn K_point(row: u32, i: u32) -> Point;                   // place, light, size

// Given by the engine; no kind may write its own
fn light_at(p: vec3f, n: vec3f, fp: f32) -> Lit;         // every source, shadow and sky included
fn matter_light(m: Matter, l: Lit, out: vec3f) -> Light; // one law for all substances, reflected and warm
fn field_height(d: vec3f, fp: f32) -> f32;  fn field_medium(p: vec3f, t: f32) -> Flow;   // ... one per shared field
fn planck(ln_kelvin: f32) -> Light;                      // one table for every kind, 2 K to 3e8 K; a shift g is read as ln(g T)
fn store_read(row: u32, uvw: vec3f, cells: f32) -> vec4f;  fn store_cells(row: u32) -> vec3f;  fn store_age(row: u32, uvw: vec3f) -> f32;   // VOLUMES.md 2
fn noise3(cell: vec3i, f: vec3f, seed: u32) -> f32;
```

**Paths.** One length `s` is used along every path, straight or bent: the affine length, scaled so that light has energy 1 far away. In flat space it is plain length. All of `Medium`, `K_stride` and every step are per `s` or in `s`.

- `d` is dx/ds. Its length is 1 only in flat space, so no kind may assume it. `energy`: energy far away of light that this eye sees at energy 1. `spin`: its angular momentum about the frame's axis, over that energy. `delay`: how much earlier than the item's own shown moment this place is seen.
- `rate` is for hosts only: `s` for each unit of the lens's own parameter. So the lens may tabulate by angle, and no kind knows.
- Straight hosts have energy 1, spin 0, rate 1, and a delay only for kinds that move fast. What a kind does not read is meant to cost nothing; H4 checks that.
- **Frames of kinds are right-handed.** The scene's axes are left-handed. The one mirror sits in `frames.ts`, between the scene and its child frames; no row and no shader ever sees it.

**Glue.** The march is already split into queues of blocks (`ks_classify`, `ks_dense1`, `ks_prim` ...). Each volume kind gets its own queue and kernel there, so a costly kind does not swell the others' registers. `engine/compose-wgsl.ts` joins a host with the kinds present in the scene and writes the `switch`. Each host shader exists once per *set* of kinds. A new set is compiled in the background while the old picture's set goes on drawing with the new kind at level 0. So a galaxy view does not pay for the ocean's code.

### 1.3 Rules that keep it one system

1. **Properties, never colours.** `Matter` holds substances and kelvin, `Medium` holds coefficients from `bandRows`. The host makes light. Heat always comes from the engine's `planck`; no kind carries its own colour table, and none fits colours to a screen. Every band and view mode then comes free, or is stated as missing.
2. **Causes only from `PlaceContext`:** parent record, shared fields, seed, settings, time. A kind may not import another kind.
3. **Time is an input.** State is a function of seed and time. Rows that move are the `time` block, worked out from T alone (CLOCK.md): waiting and jumping give the same rows, and there is nothing to refill but stores. If something must be stored (foam, wetness), it is a page with an age and a rule for starting cold.
4. **Never a hole, never a visible settling.** Level 0 needs no job and no build. What is drawn until a finer level is ready:
   - *Coming near:* jobs are asked for as early as they say they take, not a fixed 4 s ahead. The finer level then waits for its size on screen. It never comes in because a job has just finished.
   - *Its light* is always level 0's. A finer level is scaled to it where it takes over (about 3 px) and the scale fades out by about 24 px, as for galaxies.
   - *A jump to beside it:* the picture before stays until every item over 8 px has a level that is right for its size. At 10 s the best there is appears, marked as loading. (3, 24 and 8 px and 10 s are starting values.)
   - A kind whose level 0 cannot be told from its record is not finished.
5. **Budgets are shared.** Jobs and builds say what they cost; one queue spends a fixed amount a frame, largest error on screen first.
6. **Off means absent.** A switched-off kind places nothing, writes nothing, and every other pixel stays identical.

**One octree.** Every item enters the one octree by its bounds and address. Page makers ask it "what touches this page?", so a road reaches every page it crosses. Level choice, budget and eviction are the tree's; a kind has no tree or cache of its own.

**Does the shape hold for everything asked?**

| Thing | Hangs from | Host | Level 0 | Also gives |
|---|---|---|---|---|
| Dust and gas of a galaxy | galaxy | volume: it is a kind, the march is the host | its share of the sprite | - |
| Nebula | galaxy | volume | part of the mean gas | - |
| Star system | galaxy | none: it makes frames and bodies (4.3) | its stars' summed light | places, light, mass |
| Star | system | points, then surface | a point | light, mass |
| Black hole disc | system, galaxy | own volume on bent rays | a point, from a shipped table | light by angle and band, mass |
| Ocean | body | surface with a medium below | slope spread and colour of the globe | `water.level` |
| Forest | body | surface (mesh); leaves also thin the sun view | share of cover | `cover`; slows `medium` |
| Animals | body | surface (mesh) | nothing, or a tint | `land.tracks` |

**Imagined things and people** (all off by default):

| Thing | Fits by | Changed in the interface for it |
|---|---|---|
| Spores, plasma life on a star | Hangs from the star as from a planet: share of the surface, then streams (volume), then single cells (points, mesh). Black shells are matter at 370 K; the 26 µm drive is a line in `bandRows` with a direction, which `Way` gives | `veils`; and the field `medium` holds for a star's gas too, so light push and drag have one source |
| Rock life in thick CO2 | Animals with other substances and a slow gait | The **sound view**: same See stage, sound sources in place of lights, `matter_sound` in place of `matter_light`. Substances therefore also carry density and stiffness. The echo is late by path over speed, worked out from when the pulse left, so nothing is stored |
| Roads, railways, canals, cities | A network is solved for a large cell; its pieces are items. Cities are blocks along it | `region`; pieces change `land.height` and `land.matter` as operators in every page they touch |
| Swarm round a star | Level 0 is **the star itself**, dimmer, with warm light added; then a thin shell (volume), then bodies (mesh). Heat given back is Planck light at its own temperature | `veils` gives the share let through **by direction**, and `light_at` asks it like any other blocker. So planets cool and shadows fall without knowing about swarms |

### 1.4 Four worked cases

**Nebulae (exists; `exp/nebulae-freeze`).** The march already calls it in this pattern under other names, so this is a move, not a rewrite.

```ts
export const nebula: Kind<Region, NebulaSettings> = {
  id: 'nebula', under: ['galaxy'], record: regionRows,        // the 12 rows of hii-march.wgsl, named instead of numbered
  settings: { regions: toggle(true), stirring: range(1, [0, 3]) },
  place: (ctx, cell) => regionsOf(ctx.parent.youngClusters(cell), ctx.fields),        // hii-clusters.ts, birthplace.ts
  bounds: r => ball(r.star, r.reachPc),
  levels: [ { error: r => ({ lengthM: r.reachPc * PC, light: .02 }), bytes: () => 0 },                       // in the galaxy's mean gas
            { error: r => ({ lengthM: .3 * r.frontPc * PC, light: .05 }), bytes: () => 192 },                // closed form
            { error: r => ({ lengthM: r.frontPc / 32 * PC, light: .02 }), bytes: () => 6 * 64 ** 2 * 8, needs: { build: 'front' } } ],
  shines: () => null,                                          // its stars are already in the list
  gpu: { volume: { text: nebulaWgsl, cost: 'shared' }, builds: { front: hiiBuild, crafted: craftedBuild } },
  bandRows: lineAndDustRows,                                   // frame rows 8 to 11 today
  proof: { twin: hiiMap, scenes: ['region-near', 'region-from-disc', 'galaxy-face-halpha'], laws: [linesAddUp, photonsKept] },
};
```
`hii_begin` becomes `nebula_most`, `hii_limit` with `hii_ahead` `nebula_stride`, `hii_step` `nebula_over`. Remnants, planetary nebulae and crafted gas become three more kinds. The level errors above are placeholders to be fitted.

**Ocean (port; `ocean-2`, `planet-speed`).** It is a surface *and* the medium below it. `Matter.below` tells the host to split the ray: mirror part to the sky, the rest through the ocean's own `ocean_at` down to the ground.

```ts
export const ocean: Kind<Sea, OceanSettings> = {
  id: 'ocean', under: ['body'], record: seaRows,               // liquid, level m, wind sea and swell bands, salt, pigment, silt
  settings: { waves: range(1, [0, 2]), foam: toggle(true), maxBands: choice(4, [2, 3, 4]) },
  place: ctx => ctx.parent.liquid ? [seaOf(ctx.parent, ctx.fields.climate)] : [],
  bounds: r => shell(r.levelM, 40),
  levels: [ { error: r => ({ lengthM: r.longestWaveM, light: .02 }), bytes: () => 0 },                       // slope spread from the spectrum
            { error: r => ({ lengthM: r.longestWaveM / 256, light: .01 }), bytes: () => 30 * MB, needs: { build: 'waves' } } ],
  fields: { reads: ['land.height', 'medium', 'climate'], writes: [{ field: 'water.level', order: 10 }] },
  gpu: { surface: { mesh: seaGrid, pose: seaPose }, volume: { text: seaBody, cost: 'shared' }, builds: { waves: seaFft, foam: seaFoam } },
  bandRows: liquidOptics,                                      // planet-water lib.rs through WASM: absorption, scattering, index by channel
  proof: { twin: planetOcean, scenes: ['shore-stand', 'sea-10km', 'sea-orbit-glint'], laws: [slopeSpreadKept, mirrorPlusBodyIsOne, sameShoreLine] },
};
```

**Herds (port; `earth-animals`, `life-core`).** Many small moving bodies. A herd is the record; an animal is an instance found from the herd's seed and the time.

```ts
export const herd: Kind<Herd, HerdSettings> = {
  id: 'herd', under: ['body'], record: herdRows,               // genome row, count, home, path seed, gait numbers
  settings: { density: range(1, [0, 4]), kinds: choice('earth', ['earth', 'drifted']) },
  place: (ctx, cell) => feedingHerds(ctx.genomes, ctx.fields.cover(cell), ctx.fields.water(cell), ctx.time.season),
  bounds: (r, t) => disc(r.centreAt(t), r.spreadM),
  levels: [ { error: r => ({ lengthM: r.bodyM, light: .3 }), bytes: () => 0 },                               // a tint in the ground's cover
            { error: r => ({ lengthM: r.bodyM / 6, light: .1 }), bytes: () => 32 },                          // a few ellipsoids
            { error: r => ({ lengthM: r.bodyM / 60, light: .03 }), bytes: () => 60e3, needs: { job: 'grow' } },
            { error: r => ({ lengthM: r.bodyM / 600, light: .01 }), bytes: () => 1.5e6, needs: { job: 'grow' } } ],
  fields: { reads: ['land.height', 'land.matter', 'water.level', 'cover', 'medium'], writes: [{ field: 'land.tracks', order: 60 }] },
  work: { grow: wasmJob('animals', 'grow', { ms: 40 }) },      // body and skin from the genome, once a kind (time an ESTIMATE)
  gpu: { surface: { mesh: skinnedBody, pose: gaitWgsl } },     // legs solved on the card from field_height, so feet stay planted
  proof: { twin: animalsGait, scenes: ['herd-20m', 'herd-2km'], laws: [feetDoNotSlide, noneStandsInWater] },
};
```

**Black hole disc (port; `exp/disc-volume` b5cf8fb3e: offline tool and a WGSL bench).** It needs curved rays, so its volume is `own`.

```ts
export const holeDisc: Kind<HoleDisc, DiscSettings> = {                   // as built on exp/hole-disc, with the rulings of section 9
  id: 'hole-disc', under: ['system', 'galaxy'], record: discRows,         // mass, spin, feeding rate, outer radius, depth, height, inner stress, pattern, axis
  settings: { contrast: range(1, [0, 2]), strands: choice('few', ['few', 'fine']) },   // the inner edge is not stored: it follows from the spin
  unit: r => ({ lengthM: gravityM(r), timeS: gravityM(r) / C }),
  place: ctx => ctx.parent.hole?.fed ? [discOf(ctx.parent.hole)] : [],    // `fed` (rate, outer radius, axis): the galaxy says it for its centre, the system for a companion
  bounds: r => ball(r.at, 1.5 * r.outerM),                    // where the gas ends; the lens adds what its bent image needs
  levels: [ { error: r => ({ lengthM: 3 * r.outerM, light: .15 }), bytes: () => 0 },
            { error: r => ({ lengthM: r.gravityM / 10, light: .05 }), bytes: () => 21 * MB, needs: { job: 'tables', build: 'store' } } ],
  shines: farLight, weighs: r => [r.metric],                  // farLight: shipped table by angle and T x wavelength
  work: { tables: wasmJob('hole-disc', 'make', { ms: 2800 }) }, timeRows: patchClocks,
  nature: { path: 'lens', keeps: (r, m) => m / (C / 2), lives: patchLife, step: { share: .7, depth: .3 },
            store: { chart: 'polar', cells: [512, 512, 32], slices: 16, format: 'r16float', levels: 2 } },
  gpu: { volume: { text: discWgsl, cost: 'own' } },
  proof: { twin: discCore, scenes: ['disc-5deg', 'disc-60deg', 'disc-edge-on', 'disc-mid-ir'], laws: [heatOutIsHeatMade, shiftKeepsIOverNu3] },
};
```
The **portrait** (a small tile seen from one direction) is not a level of the kind: the engine makes it for any volume by its own march. The **lens system owns the path**, not the disc: `fn ray_at(path: u32, x: f32) -> Way`, x being the lens's own parameter. Without spin that is one read of a 512 x 512 table; nothing is stepped outside the gas. Straight pieces were my first idea and are wrong here: the gas is so thin that they would have to be very short. The disc works out **its own shift at each point**, from the gas's speed and the ray's direction, and reads both its colour (at g x T) and its opacity with it. One factor on finished light would give wrong colours. The host hands the leaving ray on for the background. Kept tiles are never read where a ray bends. The light errors above are still to be measured.

**Its brightness depends on angle and band, so no cosine will do.** Run on its processor twin, one disc (peak 12,000 K), one moment, light arriving over that from straight above; good to some 15 %:

| Wavelength | 60 degrees above the plane | 30 | 7 | in the plane |
|---|---|---|---|---|
| 0.25 um | 3.3 | 21 | 55 | 59 |
| 0.55 um | 1.3 | 2.3 | 2.5 | 1.9 |
| 2.2 um | .95 | .87 | .66 | .45 |

**Its far light needs no job.** At equal T x wavelength the light over the cube of the frequency is the same for any mass (tested to 4 digits over a factor 10,000). So a table by angle, T x wavelength, spin and a few feeding rates, some 20 kB, ships with the kind and answers for every band. The feeding rate enters by itself only through the gas inside the last stable orbit: for a factor 100, up to 20 % at 0.55 um and 7 times at 0.25 um. Seeds and moments scatter by some 5 to 20 % in the visible: the table holds their mean.

### 1.5 Tests every kind gets for free, from its record

Same records from any order and thread count · bounds contain everything drawn · light within its stated error across each level change · frame N equals frame N reached by another path · a band change makes only `bandRows` again · off leaves the picture identical · WGSL against the CPU twin on 4096 random points · one picture sheet a scene in visible, near and thermal infrared. A kind adds its own laws and scenes.

## 2. How modules join

### 2.1 Who owns the frame

`engine/frame.ts` owns it: a fixed list of stages on today's `PassGraph` (`engine/gpu/pass-graph.ts`), which already checks who reads and writes what. Kinds hand in passes for a stage; they cannot add a stage or change the order.

| # | Stage | Does |
|---|---|---|
| 1 | Clock, frames, origin | Where the eye is, the time of every place, speed and shutter time |
| 2 | Choose | Predicted eyes, level for every item, jobs and builds asked for |
| 3 | Take in | Finished worker results, a capped amount |
| 4 | Build | Pages, bricks, waves, portraits, kept tiles, within one budget in ms with a measured cost each |
| 5 | Fields and light tables | Wind, water, air tables, sun views, light cells |
| 6 | **See** | Trace ground, raster instances, both into one distance |
| 7 | **Matter, then light** | Surfaces lit once a pixel |
| 8 | Near volumes | Cloud, air, water, rain, joined by distance |
| 9 | Far volumes | Host galaxy (live near part, kept tiles), other galaxies' pages, bent passes, first light |
| 10 | Points, compose, telescope, look, display | As today |

**The march becomes a service.** The live view, depth shells, galaxy pages, portraits and the sky behind a planet are callers of it. My first form, `march(tiles, eye, near, far)`, did not cover the lanes' lists; this does:

```ts
interface MarchJob { eye: FramePosition; plane: { rotation: Mat3; scale: number };   // own direction, not the camera's
  tiles: Tile[];                       // or runs of rows; each short enough for one submission
  near: SphereRef[]; far: SphereRef[]; // per tile: spheres round any eye, so a join may belong to the farther copy
  cuts: number[];                      // up to 4 between near and far: one stored layer each
  footprint: [number, number];         // per axis, for detail along the motion
  take: 'all' | 'steady'; steps: 'live' | 'reference'; into: LayerSet }
```

- **Out:** per layer light, column, and where light and dust sit, dust apart from stars and nebulae. Per tile, a few frames later: wear, nearest and farthest, empty, rays cut.
- **One of each:** the starlight sum, the rule for how often dust is read, the plane formats, the light table (made for the job's own eye).
- **Kept tiles:** one store, one memory total for pages and shells, read only where rays are straight and start at one eye.
- **Notices owed by the engine:** the tree became finer here; the origin moved by exactly this; this key of the light changed; what the camera stands in, with its layer heights.
- One guard round every submission, about 100 ms at most. The shader check covers every composed set.

**Motion is a service too, not a kind.** `src/engine/motion/` gives gait (a table by body plan, speed and gravity, made in a worker), sway in the `medium`, a trailing spring for ears, tails and twigs, and flocking. All are functions of seed and time; a late follower is worked out from the known past of what it follows, so any moment can be drawn first. Kinds call `motion_limb`, `motion_sway`, `motion_trail`, `flock_at` in `K_pose`. The motion job's code moves in there when it exists; I found no `cloud/motion` branch on the remote yet.

### 2.2 Distance: one format, settled first

| Use | Format | Rule |
|---|---|---|
| **First hard thing in a pixel** | `seen_dist` r32float: metres along the ray from the eye, 0 = nothing | One f32 holds 1 cm to 14 Gpc at 6e-8 relative. **Never square it** (4e26 m squared overflows): turn to the kind's unit first |
| What was hit | `seen_what` rg32uint: item 24 bits, cover 8, uv 2 x 16 | Matter is worked out later, once |
| Raster of instances | depth32float, reversed, no far plane, started from `seen_dist` | Copied back into `seen_dist` |
| **Soft things and kept tiles** | the lanes' 32-bit word: light place 11, dust middle 10, nebula 1, reach before 5, past 5 bits. Places are even in 1/distance, but made from **x, the distance past the scale's near end**: `u = x / (p + c x)`, with near, p and c held per tile, copy or layer; a reach is a share of u. (`(1/distance - a) * b` was the first form: in 32 bits it leaves a galaxy 30 kpc deep at 1 Gpc only a few hundred of its 2047 places.) The caller measures x in the thing's own frame, never as a difference of two f32 distances from the eye | One file, `src/engine/dist.wgsl` (twin `dist.ts`, branch `scratch/dist`), packs, reads and moves both. Discs, pages and shells use it. Words of two scales are compared by `dist_ahead`, words of one by `dist_rank`, never whole |

**Near a mass** the distance is the length along the bent path, and a path may go round more than once. The far end of the scale is then the ball's own depth and 20 GM/c^2 more. The lens adds that, not the kind.

**Light in memory: one rule for every store.** In flight, light is f32 in nMgy per steradian. In memory it is always light **over a unit, one number a channel**, kept beside the store's distance scale. (A black body of 4000 K is 1e23; a half float ends at 65504.)

| Store | Format | Its unit |
|---|---|---|
| Soft layers, pages, shells, portraits, light cells | rgba16float or rgb9e5 | Of the item: the brightest any ray through it can bring, over 2^15, rounded to a power of two. Known **before** the store is filled, from its hottest `planck`, its `K_most` glow over extinction, or the light that falls on it |
| Joined planes of the picture | the packed 32-bit word, a pixel | Of the band set: the planet plan's `scale`, one for each channel |
| Tables over many decades | f32, natural logarithm | none |

- `light_put(L, unit)` and `light_get(x, unit)` are the only way in and out. Today's `LIGHT = 1e-3` in pages and shells becomes such a unit.
- It holds about 5e8 to 1 inside one item. Things that differ more lie in different layers, each with its own unit, and meet only in the join, in f32.
- The unit changes with record or band, never with exposure or the frame. A power of two changes no digit, so a kept copy with another unit can be converted.

Splitting the body trace also frees storage textures: See writes 2, Matter with Light writes 2, where one shader writes 3 today.

**Order along a ray** is by distance, near to far, each layer giving light, share let through and the word above. Stars read the share at their own distance. **A join pass** merges writers by distance; no pass writes another's planes. Hard bodies keep 8 bits for the share let through; soft layers use rgba16float, since deep gas needs more. **The lens system owns `leave_dir`** (rg32float), the direction in which each ray leaves; stars, galaxies and other holes read it.

### 2.3 Shared fields

One owner writes a field; the others read it by the same function on the processor and in the shader.

| Field | Owner | May be changed by (in this order) | Holds |
|---|---|---|---|
| `land.height` | land | rivers 20, ice 30, settlements 40, tracks 60 | m above the zero of the body |
| `land.matter` | land | weather 30, fire 35, settlements 40, life 50 | the 16-byte ground state (GROUND-STATE.md); substance shares for light are worked out from it. Wetness belongs to water and weather, since it changes with time |
| `water.level`, `water.flow` | water | ocean 10, rivers 20, tide 30 | the one shore line for ground, water, plants |
| `climate` | climate | - | twelve months of warmth, rain, wind, light |
| `medium` | weather, ocean or star | terrain 10, crowns 20, buildings 30 | what one moves through: density, speed, gusts, warmth. Air, water, thick CO2 or a star's gas |
| `cover` | plants | grazing 40, settlements 45, fire 50 | share and height by layer |
| `air`, `sky.light` | air | cloud 20 | tables and light cells |

- A change is an operator with a number, run in order when a page is made. Nobody writes another's page.
- Loops (plants need climate, climate needs plants) are cut by a fixed number of rounds when the world is made, never while flying.
- The engine sorts the kinds by reads and writes at start-up and stops with a clear message on a cycle.
- Anything placed (tree, rock, deer, house) tests the field at its own point, at the finest level there.

### 2.4 One light list, one shadow rule

- **List.** Every shining thing gives `{ place, radius, spectrum row, darkening to the edge }`, or a table by angle and band where it is brighter from one side: suns, discs, lava, lightning, ships. Strong ones at the place being lit (up to 8) are handled exactly. The rest go into light cells round the eye; what is left is the mean sky.
- **`light_at` is the only function that knows a source's direction.** It multiplies four answers:

| Blocker | Answer |
|---|---|
| Spheres | Exact share of the disc (built, `engine/body/shaders/light.wgsl`) |
| Ground | Horizon from the pages, march for a half-set sun (built for one land) |
| Instances: leaves, animals, walls | A **sun view** for each strong source: distance and cover, a few squares round the eye |
| Volumes: cloud, water, dust, rain | The same sun view: depth in light by distance |
| Swarms and other veils | Share let through by direction, from `veils` |

- Softness comes from the source's width and the distance word. Nobody bakes a shadow into a page.

### 2.5 Adding a kind

1. Folder `src/kinds/<id>/`: `index.ts`, `rows.ts`, `*.wgsl`, `*.test.ts`, perhaps a WASM job. 2. One line in `src/kinds/index.ts`. 3. Scenes in its own file. Galaxies themselves are the kind `galaxy`, whose `place` is the universe catalogue. The settings panel, saving, level choice, bands, free tests and glue follow from the record. **If a new kind needs an edit in `src/engine/`, the interface is wrong: change the interface for all.**

### 2.6 Many agents porting at once

Starts when H1 and H4 stand. One agent, one kind, one branch.

| | |
|---|---|
| **May touch** | `src/kinds/<id>/` and its tests, `tools/kinds/<id>/`. Its one line in `src/kinds/index.ts` is added by the integrator |
| **May not touch** | `src/engine/`, any host, another kind, shared fields' owners. If the interface is too small: write the smallest change wanted in `NEEDS.md` in the folder, work round it, go on. One person decides and changes it for all |
| **Gets** | A template folder that already draws a grey ball at three levels; the free tests of 1.5; `kind-scene <id>`: ground, one sun, sky and the kind, drawn at 480 px in software WebGPU, still, as a short clip and in three bands; a stub for every shared field, with fixed values; the old tool's pictures and CPU code as twin |
| **Delivers** | One picture OLD left, NEW right for each scene; numbers against the twin; bytes and reads counted; what is simpler than the old tool, in plain words |
| **Accepted when** | The free tests pass; it draws at level 0 with nothing ready; no binding added to a host; every pass has an end and a cap; off leaves the frame identical; three bands shown or marked missing; the picture is not worse than the old one, or each shortfall is listed and agreed; then one timed run on the chip, by the integrator |

Order in the queue: kinds that write fields first (land, ocean, rivers, climate, plants' cover), then those that only read them.

## 3. Splitting the hot files

Only after the engine merges of the checkpoint, and before any port except the planet lane's own. One integrator, one step a commit, each step leaves a working engine. Pictures are compared with the saved set after every step.

| Step | Move | Proof |
|---|---|---|
| **H1 Named rows** | `engine/volume/layout.ts`, `vt_tables`, regions' rows and band rows are declared once (`RowSpec`, blocks `fixed`, `time`, `band`); names, offsets and the shader's row constants are generated; shaders read `table[row + NAME].x`, and a reader function comes only where a row is packed. First, because hand-numbered rows are where merges break silently | Same bytes in the buffers |
| **H2 Pure moves** | `vt-sample.wgsl` (1457 lines) into traverse, bricks, gas maps, prims, columns, bounds; `dust-volume-march.wgsl` (2323) into light cells, segments, classify, dense, tail, regions | Function by function the joined text is unchanged (small script to write); every entry compiles (`tools/compile-wgsl.mjs`) |
| **H3 Slots** | `engine/volume/host.ts` (660) into slot builder, frame uniforms, pool client. Bands and unit per system. **This is U1, and `scratch/universe-u1` 289c51b0a already gives each galaxy its own slot:** bring that over | Pictures within one 8-bit step |
| **H4 Glue, first kind** | `compose-wgsl.ts` with nebula as the only plugged kind, through `K_at`, `K_most`, `K_stride`, `K_over`; then remnants, planetary nebulae, crafted gas, jets | Same pictures; compile time and frame time not worse than 5 % |
| **H5 March as a service** | `dust-volume.ts` (1368) into kernels, planes and history, kept-tile store, light cells. `march(tiles ...)` | Whole frame as tiles equals the frame |
| **H6 Renderer** | `renderer.ts` (3585) into frame, catalogue and stars (kind `stars`), metering, read-back, benchmark. `FrameBindings` goes: a pass holds its own | Same pictures and pass names |
| **H7 See, matter, light** | Body trace in three; distance formats of 2.2; ground becomes kind `land` | Planet's own tests and pictures |
| **H8 Sweep** | Old entry points and unused branches out; a test fails if `src/engine` names a kind | - |

**H2 in detail.** It starts when `port-galaxies` has joined. Two commits of moves first, then two small changes:

1. *Named hooks.* Today some optional parts find their place in the march by its exact text: carried gas (`engine/volume/carried-wgsl.ts`, six functions renamed and three lines) and uneven discs (`engine/volume/uneven-gpu.ts`, one line of `stellar-source.wgsl`). Stored flows and light layers have marked places already. Those places become marked lines, as `engine/body/parts.ts` has them for the body trace, and a test fails if a mark is missing or stands twice. Without optional parts the text stays byte for byte the same.
2. *One function from pixel to ray*, used by every kernel (`ks_ray_geom_basic`, `dv_cell_ray`, `cl_ray_march`), so that rays bent by a mass can reach the gas later.

**Passes that nothing cuts.** The raster, the tile spill and the scene pass each go to the graphics card as one job, however much is in the picture. That is a likely cause of the lost device in a scene of three galaxies, not a proven one; the bench times them first. They are then cut into strips with `between`, as the body trace and the march are. This belongs to the renderer (H6), but does not wait for it if the times show that it is the cause.

Kept as they are for the far sky: `closurePipes().buildPipe`, `cl_build`, `ClosureU`, `DvAcc.at` and the march's bind group layout.

H7 also changes the layer's readers: `renderer.ts`, `frame-graph.ts`, `scene-tiles.wgsl`, `engine/light/sky/bindings.wgsl`, `telescope-bright.wgsl`, `tile-radiative-raster.wgsl`. It can run beside H2 to H5, **not beside H6**. `dist.wgsl` comes first of all: three lanes wait for it. Check `volume/layers.ts` and `tile-move.wgsl` on `exp/galaxy-pages` before writing it. `spectra.ts` is not split now: `exp/full-spectrum-near` already rebuilds it.

## 4. One planet in the engine

### 4.1 What wins

I opened one sheet each for land, plants, animals, water and clouds. Where a picture changed the choice, it says so.

| Part | Winner | Runs in | From the others |
|---|---|---|---|
| **Where bodies are** | One orbit tree from `discs-systems` and `many-suns` (4.3) | TS | The hand-placed scene becomes a saved scene |
| Body, light, frames | `src/photometric/body/` on `scratch/planet` | WGSL, TS | `planet-speed`'s `solid-*` ideas already there; its `planet.ts` is not a second host |
| Shape of the whole globe | **Changed: `planet-land`'s globe, as `planet-climate` already uses it** | TS and Rust workers; about 40 s a world (MEASURED there) | Judged from `niches`' orbit view, which uses that world and has clouds and plants on it: coasts, lakes and ranges look right; `planet-geology`'s have rounded coasts and hard-edged ice, and it was never joined to climate |
| Ranges, beds and valleys, 100 km to 100 m | **`planet-geology`**, second pass | Rust to WASM | Its mountains from 10 km are good. Standing in its canyon the ground is soft and blurred. Its finer squares are nested round one place, 9 to 11 s each, so they are not a function of a page. `planet-land-2`'s glaciers and islands are as good: compare from one camera |
| Fine relief and pages | The engine's own page maker (`relief.ts`) | TS worker, then WGSL | `terrain`: replaced |
| Beaches, dunes, volcanoes | `landforms-water`, `landforms-dry`, `faults-and-fire` | Rust or TS operators in the land job | `landforms-fire` for what the last lacks |
| Ground's surface state | **`ground-history`** (already in the engine) | TS worker, then WGSL | `land-kinds` as its test cases |
| Rock faces and light on ground | **`rock-look`** for the law: its granite wall is convincing, its chalk cliff looks like stacked bricks. **`crags`** for jointed blocks: newer, no picture on disk to judge | WGSL; blocks as `mesh` near the eye | `photo-real` for bark and stone detail |
| Reflectance of dry ground | `planet-surfaces`' spectra | Data | Its page and sky code: replaced |
| Loose stones | `ground-close` | Shapes once in WASM; instances | Its sky and scenes: dropped |
| Water | **`ocean-2`** for open sea, waves and light. **Not its shore or its view from orbit:** the cove's breakers look like ridges, the rocks are streaked, the orbit view is marbled. Surf must be redone, and orbit takes the globe's glint. `rivers-lakes` for banks and still water, which look good; `underwater` for below | Optics in WASM; waves and light in WGSL from `planet-speed`'s `sea-*` | `planet-ocean`'s own sky: dropped |
| Climate | **`planet-climate`** | WASM worker | The 192 x 96 weather model: dropped, minutes a world |
| Air | **`planet-air-2`** tables; the engine's thin air as the first case | WASM, WGSL | - |
| Light in cloud, fog, haze | **`sky-light`**: soft and true; its own cloud shapes are smooth balls, so light only | WGSL cells | Closed laws of `planet-clouds` as the coarse level |
| Clouds | **`planet-clouds-4`** shapes (globe, plane and ground views are strong; combed streaks from low orbit, storm towers lumpy), `planet-speed`'s `cloud-*` passes | WGSL | Earlier passes: replaced |
| Weather | `planet-weather-2` | WGSL, small worker | - |
| Which plant where | **`niches`** (228 kinds as rows, one rule, already a shader) | WGSL and worker | `living-places` for banks and corners |
| Plants' bodies | **`plant-kinds`**' version of `living-ground`: the strongest pictures of all | TS worker | `living-ground`'s ground and sky: dropped |
| Animals | **`life-core`** record; `earth-animals` for grazers (its deer is good, 5.5 of 10 by its own judge). **Not its birds** (3 of 10) **or fish** (see-through): take `birds` and `reef-life`, whose newest pictures I have not seen | TS and WASM workers, WGSL pose | Two skeleton makers exist; `life-core` must become the record both read |
| Imagined life, people, buildings | `alien-lands`, `alien-seas-2`; settlements on the same fields | Same | Off by default |
| Giants, rings, lava, aurora, lightning | `giant-descent`, `rings-ice-2`, `planet-lava`, `planet-aurora`, `planet-effects`: kinds of their own, **after the first pass** | - | - |
| `one-world`, `one-world-2` | **Not ported:** scenes and checks for how parts fit | - | Its pictures are references |

**Languages.** Per pixel: WGSL. Making maps, spectra and bodies: keep the language it is written in, Rust as WASM or TypeScript, behind `Job`. No rewriting for its own sake; Python stays as a reference only. Every job uses the same exact maths so that seeds agree.

### 4.2 Port order

I agree with the planet lane: **sparse pages and shared distance, then ocean and clouds, then instances.** Two things go in between: the star system's record, and land that has a coast.

| # | Port | Shows |
|---|---|---|
| P1 | H7: distance formats, See / Matter / Light | Same planet as today |
| P2 | Sparse page table: a hash with parents always present (`planet-speed`), filled by the tree, for any number of spheres. Dense would need 8.6 GB at level 12 | Fly from orbit to 1 cm anywhere, on world and moon |
| **P2b** | **The star system record** (4.3), beside P2 and by another hand: they share no file | Any star's planets and moons where physics puts them, on rails, at any time speed |
| P3 | `water.level` with tides, wet and dry substances with a list per page, a coast on **today's** relief. From here on starlight, spin, tilt, tides and age are read from the record | A coast from orbit to beach, no water light yet |
| P4 | Ocean. Brings the raster half of See with it, for one mesh; P8 adds instances to the same pass | Sea from orbit glint to a wave at the feet |
| P5 | Full air | Blue day, red evening |
| P6 | Clouds, one deck, coarse light | A sky with weather in it |
| P7 | The climate world: globe height, warmth, rain, cover as shares of the ground | Green, sand and snow in the right places |
| | **Film: space to standing on a shore, and back.** First-pass goal | |
| P8 | Instances: stones first, then plants, then herds and birds, on one pass | |
| P9 | Rivers, weather, underwater and reef | |
| P10 | Crags, buildings, imagined life | |

Each is a first pass; no second pass before P9. P4 and P5 can run side by side after P3. Public pages may not be able to share memory between WASM threads without extra headers, so count on one thread a worker (from memory; check).

### 4.3 The star system record: on rails

`discs-systems` generates systems (Python); `many-suns` `orbit.rs` nests stars (Rust). One TypeScript kind, `src/kinds/system/`, replaces both, because the main thread needs places every frame and the sums are small. The old codes stay as references for its tests.

```ts
type Node = { body: BodyRow } | { inner: Node; outer: Node; orbit: Orbit };      // stars, planets and moons: the same tree
interface Orbit { aM: number; e: number; inc: number; node: number; peri: number; phase: bigint; perTick: bigint }   // fixed for ever
function pose(tree: Node, at: Address, tick: bigint, part: number): Pose;        // place, speed, spin. No memory, no steps
```

- **Time in code that exists:** `BodyScene.time` is a moment of the universe's clock (`src/universe/clock.ts`, 2^-32 s in a bigint), not seconds. What repeats asks `phase(time, rate(periodS))`, what lives and dies `window(time, length, offset)`; a difference of two moments may become `seconds()`. No moment goes to a double, into JSON (use `written`) or to a shader: shaders get phases.
- **Rails.** Every star, planet and moon runs on a fixed ellipse in its parent's frame. Place, speed and spin are pure functions of time. Nothing is integrated, nothing drifts, nothing can become unstable. Slow changes of orbits (the generator's Laplace-Lagrange sums) stay out of the engine.
- **Nesting.** A planet goes round the middle of everything inside its orbit; a moon and its planet form a pair first; double and triple stars likewise. Rings and belts hang from a node.
- **Rules act once, when the system is made:** spacing of 8 mutual Hill radii, the check with the largest eccentricity, Holman and Wiegert for planets round one star or both (both codes carry it: compare the numbers, keep one), Mardling and Aarseth for triples, a share of the Hill radius for moons. Stars are drawn first, planets inside what they allow. Outside the range of a fit, the place is refused.
- **Age is an input at creation.** It chooses which system this is: young disc, loose chain, moon pushed out by tides. It is not motion.
- **Precision.** Phase and rate are 64-bit whole numbers of a turn x 2^64; a tick is 1/16 s; the part of a tick is a double. The phase wraps exactly, so the same moment gives the same bits after any length of time, at any time speed, forwards or backwards. The rest is done in doubles: about 0.1 mm at 1 AU (DERIVED). The rate is rounded once, when made. Kepler's equation is solved with a fixed number of steps.
- **One chance:** `pcg4d` streams, never renumbered; star streams get new numbers and `orbit.rs`'s own generator goes.
- **Frames.** Each body's frame is its pose, on the system's plane, with one turn to the galaxy. The engine's scene axes are left-handed: turn once, in the frame, nowhere else. The black hole disc needs the same.
- **Read by:** light list, day and season, tides, air, climate, heat. The record's own mean temperature is a check on these, not a source.
- **Tests kept:** published rates, the known-answer test (`test_hash_known_words`), the budget of solids; `nbody.py` stays an outside check of the rules. **New:** same bits after 10^9 years and back; a full turn returns to its start; places equal the Python and Rust ones; no system in 10,000 breaks a rule.
- An edit may still place a body by hand; the panel says so if such an orbit would not last in nature.

### 4.4 Room for steering by a small network (owner asked, 24 December). Not built, not planned yet

Content is made by rules; that stays. But one place is kept where a small network (an MLP of a few thousand weights) may later nudge the rules: between the causes and the records, inside `place`.

- **What it may do:** take the causes (mass, age, surroundings, climate, seed) and give back a few numbers with names and ranges that the rules already read, such as arm winding, clumping or the shares of a body plan. It never makes pixels, geometry or textures.
- **Where:** a function `steer(causes) -> partial causes`, default "change nothing". It runs once a record, on the processor, never per pixel or per step.
- **Same everywhere:** fixed weights with a version in the saved scene, whole-number arithmetic, so that a seed gives the same world on every machine.
- **Visible:** its output is an ordinary change on the record, so the inspector shows it and a person can overrule it or turn it off.
- **Learns offline** from measured data or from a person's choices on sheets, under the rules on held-out galaxies.
- **Candidates:** taste in the creature generator, the joint spread of galaxy shapes, joint climate and life. Only where a plain table or fitted law has been tried and is worse.

## 5. Settings

**One tree,** built from the kinds' own specs: `universe`, `galaxy`, `system`, `planet`, `life`, `imagined`, `people`, `camera`, `look`, `quality`, `debug`.

```ts
interface Setting<T> { default: T; range?: T[]; unit?: string; help: string; nature: 'physical' | 'artistic' | 'diagnostic';
                       remakes: 'light' | 'pages' | 'records' | 'shaders'; perItem?: boolean }
interface SavedScene { format: number; seed: Name; clock: Clock; edits: Edit[]; settings: Changes; view: View }   // plain JSON
```

- **Layers, later wins:** defaults, quality preset, look preset, scene, user. Only differences are saved, so a scene is short and readable.
- **Imagined things:** `imagined.on = false` over everything, then a switch and a rarity for each kind. They draw chance from their own lane and write no field while off, so an untouched world is the same bytes.
- `perItem` settings may also sit in an edit on one galaxy, star or planet.
- `quality.error` is the one knob `e`; the rest of `quality` is memory ceilings.
- `remakes` tells the engine what to throw away, and the panel how long a change takes.
- A wrong or unknown value is dropped with a note, never a crash. Old formats are refused by number.

## 6. What must not be lost

`U0` is the reference set in `tools/universe/reference.mjs`: 12 poses, sky on and off, four band sets, two noise seeds. **Without** in the last column means I found no saved picture on the foundation: take one from the lane's best tip **before** its merge.

| Feature or look | Proof |
|---|---|
| Milky Way from the Sun and in an arm; face-on, close, edge-on | U0 `inside-*`, `outside-*`, `edge-on`; `tests/milky-way.spec.ts` |
| Elliptical; major and minor mergers; M31, M33, LMC | U0 |
| M51, NGC 4565, M106; the other presets; "surprise" | **Without:** one contact sheet of every preset |
| Dust lanes, GAMER texture, brown band edge-on | U0 `edge-on`, `inside-sun`; `dust-gamer.spec.ts`, `dust.spec.ts` |
| Dust glow, near to far infrared | U0 `infrared`, `farinfrared` |
| H-alpha, nebular lines, regions shaped by their past | U0 `halpha`; `ism.spec.ts`; **without** for the new regions (`exp/nebulae-freeze`) |
| Remnants, planetary nebulae, pillars | `live-variety-images`; **without** on the foundation |
| Jets; black hole disc, black-body colour, ring | `live-jets-images`, `disc-volume-4-images`, `compact-look-4-images` |
| Bent light, fall into a hole, moving observer | `live-observer-images`, `lensing-system-images`; four lens modes: **without** |
| Dark matter view | `dark-matter-view-images` |
| X-ray to radio, custom wavelengths, sources by band | `exp/full-spectrum-near`: **without**, one sheet a band group |
| Star field, clusters, near stars' own colours, star discs | `stellar.spec.ts`; `stars-look-3-images` |
| Deep field, near neighbours, foreground stars (until U5) | `field.spec.ts`; U0 with sky on |
| Telescopes and surveys, their point spread, spikes, detector faults | `psf-validate.spec.ts`, `observe.spec.ts` |
| Films, instant prints, IMAX, halation, leaks, ageing | `film-bag.spec.ts`, unit tests; **without:** one print of each stock |
| Looks: Signature, Eye without limits, and the rest of `LOOKS`; press looks; Ideal | `looks.test.ts`; **without:** each look on three U0 views |
| Metering and exposure, night side dark, bright sun in view | `look-meter.test.ts`, planet lane's film |
| Two suns, eclipse, turning ground, craters, heat, dusty air, 1 cm to 1,000,000 km | Planet lane's pictures (`planet-step1.md`) |
| Zoom to other stars' planets, nested frames | `noise-origin.spec.ts`, `endless-zoom-images` |
| Fly, orbit, go-to, links, capture, history, export, read-back | `viewer-inspector.spec.ts`, `viewer-history.test.ts`; links may change format |
| Held picture costs nothing; no freeze; recovery from a lost device | `device-loss.spec.ts`, the shared guard, `safari.spec.ts` |
| Offline work not yet ported | Each tool's image branch is the **target**: 99 `cloud/*-images` branches today. The port may be simpler at first; every shortfall is written beside the picture |

**This table was put together by hand and will have holes** (add: god rays and scattered light; trails, ghosts, cosmic rays, bleed, spikes, cirrus; presets from votes, TNG50, layered and creative families; "Isolate galaxy"; benchmark and shader views). The real list must be generated from every control of `src/ui/schema.ts`, every entry of `ALL_SCENARIOS` and `LOOKS`, the telescopes, films and bands.

**Order for the pictures marked "without",** by risk. U0 stores linear light before the telescope, so whatever happens after that point can be redrawn from the files in software.

| # | Picture | Why now | Drawn |
|---|---|---|---|
| 1 | New nebula regions, near and in the disc, H-alpha and visible | Most files in conflict of all merges (45) | Chip |
| 2 | One view in each band group, X-ray to radio, and one custom wavelength | First merge; every later picture depends on it | Chip; 480 px in software if turns are short |
| 3 | Remnants, planetary nebulae, jets | 35 files in conflict | Chip |
| 4 | Black hole disc at 5 and 60 degrees | Python is the reference | Software |
| 5 | God rays and scattered light, on and off | Lives in the files to be split | Chip |
| 6 | Contact sheet of every preset, 384 px | Broad net for silent losses | Software, over a night; chip if that fails |
| 7 | The four lens modes, cirrus, foreground stars | Will be deleted later; must be equalled | Software |
| 8 | Each look on three U0 views; spikes, trails, bleed | After the telescope | Software, from U0 |
| 9 | One print of each film | Same, least touched | Software, from U0 |
| 10 | Shader and octree views | Tools only | Software |

"Software" is my judgement from the pass each picture needs; under load the software start alone took 337 to 460 s (transport lane).

**The check.** A script makes the set on old and new, puts OLD left and NEW right with the name on the picture, and lists the largest differences by view and band. Anything beyond the difference of two noise seeds needs a person's yes. One list, `FEATURES.md`, one line each, and a test that fails if a line has no picture.

## 7. Decided against

| Idea | Why not |
|---|---|
| Classes with a `render()` each, as game engines have | Every module would bring its own light, shadow and order, which is what we are leaving |
| A general node graph for shaders | Slow to compile, hard to read, and hides cost; named functions give the same freedom |
| Bindings per kind | The limit is reached already |
| Shadow maps for whole planets | Still refused, as in the planet plan. The sun view covers only near instances and volumes |
| Orbits that change with time | Owner's decision: rails |
| Straight pieces for bent rays | Too many at the photon orbit; a path table is one read |
| One giant shader with every kind | Registers and compile time; the kernel split exists for that reason |
| Everything as triangles, or everything as volumes | Ground and cloud are better traced, waves and animals better meshed; both meet in one distance |
| Rewriting all tools in one language first | Months with nothing on screen. `Job` hides the language |
| Porting `one-world` as the planet | It is a painter's assembly of others' older parts |
| Splitting hot files during the merges | Every remaining merge would then conflict in moved text |
| Plugging kinds in at run time from outside | Not needed; a list in code is checked by the compiler |

**Settled from `DISC-PORT.md`, as advised there:** radius tables in the Rust core; a join pass by distance for the layer planes; a curve that keeps hue as a display setting, needed so that black-body colours are not repainted; the lens system owns the plane that says where a ray leaves, and the path table too.

## 8. Risks and what I did not check

- **Glue may cost speed** in the march. H4 measures it with one kind before others move.
- **WASM size and start time** for five Rust tools are unknown. Load each only when a world needs it.
- **Two animal skeletons** (`life-core`, `animals`) may not merge cleanly. Settle on paper before P8.
- **A world takes about 40 s to make.** Show the coarse one at once; let the finer map wait until it is out of view.
- The levels' errors, job times and byte counts in section 1.4 are placeholders or estimates.
- I read code and documents and ran nothing in the engine. I looked at one sheet of nine pictures or fewer each for land, plants, animals, water and clouds, small. **No sheet was opened** for air, weather, rivers beyond three views, rock blocks (`crags`), `birds`, `reef-life` or alien life. Their rows rest on documents, dates and tests.
- Kept tiles: how old a tile may get is still unmeasured, and the pages' planner saves nothing edge-on in its own model. The march service does not depend on either.

## 9. Changed on 24 December: the disc as first kind

Answers to `src/kinds/hole-disc/FIT.md` (`exp/hole-disc` b60e4f8a3), by its numbers. E: the design changed. K: the kind changes. Nothing was drawn; the numbers in 1.4 are from the disc's processor twin.

| # | | Ruling |
|---|---|---|
| 1 | E, K | `K_stride` stays, optional. Today's dust and nebula steps already do the same (`dust-volume-march.wgsl` layer step, `hii_limit`), and cloud and giants' decks need it. **K:** return the bare length, without the .7; that is `step.share`. **K:** at 5 degrees the gain is 4, not 11: its own limit of .1 r cuts it. And .1 r jumps 8 cells round the disc and 21 along ln r of the store. Test that as a cause of the sandy grain |
| 2, 3 | E | `s` is affine length at energy 1 far away; `d` need not have length 1; `Way.rate` replaces `ray_ds` |
| 4 | E, K | Blocks `fixed`, `time`, `band`. **K:** its 2048 colours go: they are the engine's `planck`. Rows fall from 58 to 25 kB |
| 5 | E, K | Level 0 by a shipped table (1.4), rule 4 for the rest. **K:** most of its 2.8 s job samples the pattern for five numbers (two of `mass_law`, three of `settle`). By the code these do not depend on mass, and the tables moved by at most .01 with the seed. Ship them for the usual discs |
| 6 | E | One rule for light in memory (2.2) |
| 7 to 10 | E | `K_fill` takes `half`; `store` has `format` and `levels`; levels average the values themselves; the chart sets the sampler's edges. FIT's 8.4 MB is for one byte a cell: at a half float it is 16.8, and 21 with the coarser level as its code counts |
| 11 | E | `K_most` finds empty space and says how little is left to gain. It never sets a step. Loose values cost time, not truth |
| 12 | E | Right-handed frames, one mirror |
| 13 | E | The lens adds image size and 20 GM/c^2 of path |
| 14 | E | Table by angle and band; the old remark was wrong |
| 15 | E | `hole.fed` comes from the parent's record: galaxy or system |
| 16 | E | Portraits are the engine's |
| new | E, K | **Not in its list:** the store is filled a slice a frame, but `hole_disc_at` turns the gas only by `delay`. Gas would stand still between fills and then jump. The engine gives `store_age`; **K:** turn by `delay - store_age`. Also ask `store_cells(row)`, not the size of `store_0`, since stores will share an atlas |

`K_span` is gone. `keeps` moved into `nature`. `shines` gets the bands and no longer waits for a job.
