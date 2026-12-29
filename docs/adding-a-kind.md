# Adding a kind

A **kind** is one sort of thing: a stone, a house, a deer. It is one folder in `src/kinds/` and one line in two lists. You say what the thing is, how wrong each level of detail is, where its corners are and what it is made of. The engine chooses the level, makes the work, draws, lights, puts it behind or in front of everything else, and saves it. The reasons are in [`modules.md`](modules.md).

What works today is in the last section. Read it before you plan.

## 1. Copy the template

```sh
cp -r src/kinds/template src/kinds/deer
```

Rename `template` to `deer` in all three files, and in the names of the shader functions. An id has small letters and figures joined by `-`; in the shader `-` becomes `_` (`loose-stones`: `loose_stones_pose`). Then one line each in `src/kinds/index.ts` and `src/kinds/scenes.ts`.

If you find that you must change something in `src/engine/`, stop: the interface is too small, and it is changed for all kinds at once by one person. Write the smallest change you want into `NEEDS.md` in your folder, work round it, go on.

## 2. The record

```ts
export interface Deer { heightM: number; coat: MaterialRow; ... }
```

Plain numbers with their units in the name: everything the thing depends on, and nothing that follows from it. The same record always gives the same thing. Things about time (which leg is where) are not in the record: they follow from the record and the clock.

An **item** is one record at one place. Many small things are one item with **pieces** (`piece: { row, values }`): a patch of stones, a flock. Pieces are placed in metres from the item's origin, in 32 bits: keep a patch under a kilometre across, and under 65535 pieces. Give a patch `groups`, runs of pieces that lie together: each gets a level by its own distance, so that a stone at your feet does not make the whole patch dear. An item of its own is right for what one could walk up to and name.

## 3. The row

```ts
row: { fixed: { height: 'f32', coat: 'material' }, time: { stride: 'f32' } },
fixed: d => ({ height: d.heightM, coat: d.coat }),
time: (d, t) => ({ stride: phase(t, rate(...)) }),
```

This is what the shader gets. From it come the writer, `struct deer_Row` and `fn deer_read(o: u32)`. Nobody counts words. Types: `f32 u32 vec2f vec3f vec4f quat material unorm4 half2`. Three blocks, by how long they hold: `fixed`; `time`, written each frame it is drawn, a function of the moment alone; `band`, made again when the wavelengths change. Names: small letters, figures, `_`.

## 4. The levels

From coarse to fine. Each says what it gets wrong **at worst**: a length in metres, and a share of its light. The engine draws the coarsest whose length is under a pixel. So these two numbers decide speed and look. Measure them, do not guess.

- **Level 0 needs nothing.** No job, no build, no page. It is what is drawn the moment the thing appears. A plain body with the right size, stance, material and brightness.
- `corners`: how many the shader is asked for, for each piece, three to a triangle.
- `more: [...]`: further meshes of the same thing, as wood and leaves of a tree. A group of pieces says with `mesh` which one draws it; in the shader it is `it.mesh`. A mesh that has no part in a level has `corners: 0` there.
- `whole: true` on the first levels: they are chosen for the thing as one, by its nearest point. So a far form can take the place of all groups at once.
- `wanted(scene)`: whether the kind is there by itself, and with which settings, from the scene's own record: its worlds with their land, air and climate. This is the only place that switches a kind on; the page has no list. `things.chosen` of a tool or a test goes before it. Give a world a field in its record (`engine/body/system.ts`, `kinds/planet/living/record.ts`) and ask for that field here.
- `size` of an item scales its groups, so that things of one form can share one list. Do the same to the corners in `_pose`.
- `needs: { job: 'name' }`: a mesh made off the page's thread. `jobs.name.run(record)` gives `index` and `words`; the words are yours, `it.made` is the first of them. When a job needs only a part of the record, or nothing of it, say so with `of`: then it is done once for all. The queue is shared by everybody: what is wrong by most pixels goes first.

**From afar.** A thing under 0.4 pixels of radius is left out. If it must stay in sight (a ship, a station, an animal on a plain), give `point: r => ({ halfM, material })`: an ellipsoid with the thing's own half lengths and the mean material of its outside, `at` for its middle if that is not the origin, `filled` for the solid share of its outline. From 3 down to 1.5 pixels of `reachM` the mesh fades into a point of light, which then stays. It is lit as the mesh is; its phase follows from its shape, its turn and the suns. Limit: a flat body (30 x 3 x 22 m) seen nearly edge-on and against the light is up to twice too bright or too dark there, and its glint can flicker as it turns: a ring's plate, a sail or a mirror needs more than this.

A job sees the record and nothing else: no clock, no chance outside the record's own seed. It must end, and say in `estimateMs` how long it takes.

## 5. The shader

Name in `matter: ['grains', 'coat']` the families your materials belong to (`src/engine/matter/families`); `plain` is always there. Only those are in your shaders. A material of another family is drawn plain, and the console says so.

Parts that move against one another are **joints**: `joints: { count: r => n, at: (r, t, out) => ... }` in the kind fills eight numbers a part (`setJoint` in `src/engine/joints.ts`): from the place at rest to the place at that moment, of the record and the clock alone. In the shader `jointed(joint(it, i), p)` moves a place with one part, `skinned(it, p, n, parts, shares)` a skin over up to four. `reachM` and the groups' radii must hold every pose. A swaying plant or a turning wheel needs none of this: one number in the `time` block does.

Two functions. They bind nothing and read `pool` only through the readers.

```wgsl
// Corner v of a piece, in metres on the item's own axes. x, y, z as you like; `it.up` is straight up on them, `it.sun` towards the strongest sun.
fn deer_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let deer = deer_read(it.row);
  ...
  return Vertex(p, n, uv, part, edge, own);
}
// What is there. h.p is the point, fp the metres a pixel covers.
fn deer_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let deer = deer_read(it.row);
  return mat_at(deer.coat, rest_point, normalize(h.n), fp, Cause(h.edge, h.own, dot(h.n, it.up), 0.0));
}
```

- With pieces, `deer_piece_read(piece)` gives the piece's row.
- `it` (`src/engine/surface/head.ts`): `level`, `made` (in `_pose` only), `pieces` (piece i is at `it.pieces + i * PIECE_WORDS`), `up`, `wind` (what moves past it, m/s), `kelvin`.
- Give `mat_at` the point where it was **at rest**, or the pattern swims over a thing that moves or turns. Use `uv` or `part` to find it again.
- **Mixing.** `mat_mixed(rows, weights, p, n, fp, cause)`: up to four materials at a point by their weights, as moss on bark, dust on stone, bare metal in worn paint. `matter_over(under, top, share)` lays one finished `Matter` over another. Never write into `share` yourself.
- **Thin things** let light through: leaf, petal, fin, cloth, wing. Give the material its thickness, `thickM`, and use a substance that has `lossPerM` and `scatterPerM`; the light comes out behind by itself. `m.thick_m` may be changed at a point (a wing's veins).
- `part` (16 bits), `edge` and `own` (8 bits each) are carried from `Vertex` to `Hit` for you: which part of the thing, how near a worn edge, this piece's own number.
- **Never a colour, never a light.** A material names substances; the light, its shadows and the heat are the engine's. No kind may branch on a family of materials. If you need a substance or a family, add it at the end of the lists in `src/engine/matter/`, with its source.
- `arrived(it, middle, across, reach, own)` is the size of a piece from 0 to 1: it sinks away towards the end of its reach, and grows in when its cell was filled late, the largest on the screen first. Without it things pop.
- `ball_corner` gives a round body for level 0; its twin for jobs is `src/engine/surface/ball.ts`.

## 6. Placing

```ts
place: { layers: [{ cellM: 200, reachM: 3000 }], *items(ctx, cell) { ... } }
```

The engine asks for the cells round the eye, in a worker. Things of very different sizes go in layers of their own, small things in small cells near by: see `loose-stones`. Causes come only from `ctx`: the seed, the settings, the world, the **shared fields**, and `ctx.chance(n, question)`. Never ask another kind, `Math.random` or the time of day. A field: A setting called `amount` at 0 means that the kind is not asked at all; that is the default of one whose picture does not hold yet.

```ts
const height = ctx.fields.at('land.height', { body: ctx.body.id, dir });
```

An item's `place` is a frame's id (`cell.frame`), an offset in it and `standing(up, heading)` from `src/engine/stand.ts`, which puts the item's z upright. Things are made on right-handed axes; do not build a turn from the frame's axes by hand.

**What moves** has a `way` in its place (`src/engine/way.ts`): a function of the clock, never a new item or a step a frame, so any moment can be jumped to.

- `orbitWay(system, about, elements, flip, keeps)`: an ellipse round a body, by the same law and from the same equator as its moons. The frame is the body's own that does not turn with it (`<system>/<body>`). `keeps: 'world'` holds z away from the world and x along the way, `'push'` holds z along the way, `'stars'` keeps the stance.
- `{ way: 'land', knots, at, periodS, phase }`: a closed round over the ground, x forward. The knots are metres on the thing's own axes at `offset`, at the height the ground has there (your `place` reads it). Two knots at one place: it stands there and turns. `onLand(way, t)` gives the kind's `time` its speed and heading, for the stride. The item belongs to its cell wherever it walks: keep the round well inside the layer's reach, and under a kilometre across.

`cover` says how much of the ground lies under crowns, how high they are, and how much of the sky's light comes down: what a low plant wants to know, or a tree about its neighbours. `tree` owns it. It is a mean about the place, not one crown's shade.

Until somebody owns a field it answers for a flat, dry, mild, grey world (`src/engine/fields/stubs.ts`), so you can begin before your neighbours exist. If your kind owns or changes a field, say so in `fields`; two owners, or fields that wait for one another in a ring, stop the start with the names.

## 7. Scenes and tests

`scenes.ts`: at least one near, one at the distance where the levels change, one far. They stand on a level `site`, z up.

Before you write them, choose the pictures your kind is to match: the best that exist of it, still or film, from the earlier makers. Name them in the scene (`like: ['name in the list']`) and repeat their view: the same eye, opening and height of the sun, so that both can lie side by side. A thing that moves is held beside a film. If there is no earlier picture of your kind, say so in your report and name a photograph of the real thing.

With the scenes your kind gets for nothing: its row is whole and the same twice; levels get better; every corner at every level is a number, inside `reachM`, with a normal of length 1; jobs give the same twice; placing does not depend on order.

```sh
npm run typecheck
npx vitest run tests/unit/kinds
node tools/kinds/naga.mjs        # the joined shader text, checked without a graphics chip
```

A level or job that says it takes more than 3 s (`estimateMs`) is tried in the whole suite only (`tests/unit/suite/kinds-slow.test.ts`). Say `keep` on such a job, with a version of what makes it, and it is kept in the browser between visits; the engine also asks for the next level ahead while the eye comes nearer.

Add your own tests for your own laws beside them (`tests/unit/kinds/<id>.test.ts`): how tall, how many, what adds up.

## 8. When it is finished

The free tests pass. The engine's own picture of each scene, from the graphics chip, holds beside the picture it names in `like`: at the same kind of view nothing that was there is missing or worse. It draws at level 0 with nothing ready. Off leaves the picture identical. No colour, light, sky or noise of its own. That is judged by eye on a pair for each scene, OLD (the earlier picture) left and NEW (the engine) right, written on the picture, and three bands shown or named as missing.

## What the plants showed

`tree` and `fern` were added by this page as a test of it (24 December). Two folders, one line each in the two lists, and the free tests passed without a change to the host, the pool or the queues. What the engine or this page did not give:

- **Engine files touched for the plants:** `matter/substances.ts` (six rows at the end, as section 5 says) and `core/pigment.ts` (new: a leaf's spectrum from its pigments).
- **Code shared by kinds** has no place in this page. It lies in `src/makers/flora/`; a kind may import from there, never from another kind.
- **Small meshes put many times in a thing** (shoots in a crown) have no form of their own. `src/makers/flora/pack.ts` does it in the job's words, so that all trees of one form share it.
- **`error` is a length.** Leaves gathered into larger ones are not off by a length. The tree's far levels are held to what they cover and how open they lie (its tests); its near ones are chosen by cost and say so.

Four things were too small and are now part of the interface (sections 4 to 6): several meshes a thing, mixing at a point, light through thin things, and the field `cover`.

Things come and go unseen by `arrived` (`kind.wgsl`): multiply the size of a piece by it.

## What works today

- Kinds, rows, levels, jobs as pure functions, matter, fields with stubs, the free tests: yes.
- Drawing in the engine: the host stands (`src/engine/README.md`), near a star system only. Things put by hand: `renderer.things.put(cell, kind, items)`; kinds that fill the ground: `renderer.things.chosen = { deer: {} }`.
- Shadows of things on one another: yes, from the strongest sun, 1 km about the eye. On the ground: only where the world has no air, until the ground's own shader asks for them.
- Light through thin things: yes, evenly to all sides; the sun view still takes a leaf for opaque when it shades another.
- Things that shine: a place can have light of its own, `m.lamp = vec2f(kelvin, share)` in `_matter`, on top of what falls on it: a black body's light at that colour temperature, times a share. A lamp of 2,700 K gives 1.2e7 cd/m2 at a share of 1, so a lit room behind a window is about 1e-5 and a shaded lamp 1e-4 to 1e-3. It lights nothing round it yet: do not paint its glow on its neighbours.
