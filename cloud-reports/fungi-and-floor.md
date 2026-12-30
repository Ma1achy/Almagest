# Fungi and the close ground of a wood

The repository already held these as true translations. They were checked against the old programs by numbers and are used as they are. What was added is a way to ask for one fruit body by kind, seed and age.

No pictures were drawn or compared. No shader or Rust changed, and the built `.wasm` files are the old ones.

## Old and new

Old programs were built natively from `cloud/fungi`, `cloud/ground-close` and `cloud/photo-real`, the repository's crates the same way, and both printed the same measurements. "Same" means the printed numbers are equal.

| Old function | New place | Same or changed | Largest difference |
|---|---|---|---|
| fungi `scenes`: agaric, shelf, tuft | `makers/life/flora/fungi/src` | same: vertices, triangles, areas, sizes, band colours per mesh | none |
| fungi `scenes`: near, 14 kinds | same crate | same | none |
| fungi `scenes`: study, 3 kinds | same crate | same | none |
| fungi `scenes`: found | same crate | same | none; only the order of a printed count list |
| one `study` body, 14 kinds, 3 seeds and ages | `fungi/body.ts` `fungusBody`, through `fungi.wasm` | same | triangles 0; size under 0.005 mm; area under 1 in 10 000, colour under 0.0002 (kinds below 80 000 triangles) |
| photo-real `wood`: litter, 485 870 leaves | `makers/land/local-ground/valley/src/wood.rs` | same: counts and sums of place, length, colour | 0.0001 in one summed colour |
| photo-real `wood`: moss tufts, trees, ferns | same | same | none |
| ground-close `soil`: crumbs, ripples, tracks, drift | `local-ground/rust/src/surface/soil.rs` | same at 120 points | none |
| ground-close `stone`, `paint` | `rust/src/surface/stone.rs`, `paint.rs` | same: 34 kinds, 8 points each, meshes of 24 | none |
| photo-real `wood` log skin, twigs, fronds; `plant` leaf outlines; ground-close `places*`, `land` | `valley`, `rust` | not compared by numbers | not known |
| fungi `trace`, `calm`; the path tracers of the other two | the engine | replaced | not measured |
| skins: wet, light through thin flesh, own light | `kinds/life/fungi/draw.wgsl` | carried over, not compared | not known |
| skins: velvet (hairs), warts, ring, gills, zones, dew, grit | shapes and matters of the maker | same, inside the mesh comparison | none |
| moss and lichen | `makers/life/flora/small-green` | left to job woods-and-meadows | - |

## What works, and how to ask

```ts
const got = fungusBody({ kind: 'cep', seed: 917, age: 0.15 });
if (got.ok) for (const part of got.value.parts) bodyMesh(got.value, part.part, 2);
```

- `fungi/body.ts`: kind, whole seed below 2^24, age 0..1, `fine` (the old triangle fineness, 0.3).
- Each part gives its box, triangles, colour from far off and `offMm`, how far levels 0..2 are from the whole. Level 3 is the whole.
- A mesh's words are those the fungi kind already draws: the matters first, then six words a corner. Lengths in mm, the foot or the hold at the origin, a shelf facing -y.
- `fungi/records.ts`: `FUNGUS_KINDS`, what each kind needs, read from `needs.tsv` and `kinds.tsv`.
- Test: `tests/unit/makers/life/flora/fungi/body.test.ts`, against numbers printed by the old program.

## What is left

- Nothing on the page calls `fungusBody` yet.
- The `f-*` scene ids, their fixed suns and cameras are still in `fungi.ts`. The page and `kinds/life/fungi` stand on them.
- The season by date and rain is in `fungi/src/sites/place.rs` (`season`, `fruit`) and is reached only through a whole scene. It needs a door of its own.
- A body takes about 2 s natively in WebAssembly on the test machine, and a whole one can reach 3.1 million triangles (a bracket). Ask on a worker, and draw levels 0 to 2 except very near.

## Needs

- The Rust target `wasm32-unknown-unknown`, to add doors for the season and for one body without the study floor.
- things-drawn: a kind that asks `bodyMesh` by kind, seed and age in place of the scene lots.
- life-placed reads `needs.tsv` with a reader of its own. It can take `FUNGUS_KINDS`, so that the file has one reader.

## Look at

- `npm run rules` reports 27 places off the list, the same as on the branch this started from. `tsc` and `tests/unit/dead.test.ts` also fail there; none of the failures names these folders.
- `askFungi`, `partsOf` and `meshOf` in `fungi.ts` now serve both scenes and single bodies.

## Gone

Nothing was removed.
