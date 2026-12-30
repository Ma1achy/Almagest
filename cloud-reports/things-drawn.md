# things-drawn

Branch `cloud/things-drawn`, from `pr/bones-2`.

## What works

Plants, bodies, fungi, buildings and made models now go one way from their records to the picture. The pixel pins and stick skeletons remain only where no picture is asked for (`debug.items`, a still shot, the twin).

1. The world's worker lists the items in sight. `SolidGather` picks for each form the coarsest level that is within the allowed error on the picture, and asks the maker crew for it, for the level at the next moment too. A triangle budget (three for each pixel) loosens the allowance for all alike.
2. `SolidSender` sends the page what changed: meshes, substances, rows and places. Nothing is sent for what stands.
3. `ThingHost` (host `solid`, after `surface`) keeps the meshes in the `ChipStore` and the places in the crowd's own shader, which culls, chooses the level and writes the indirect draws. Each kind's own `_pose` and `_matter` functions draw it, lit by the daylight and the substances of the ground.
4. Three squares around the eye (16, 96 and 640 m to a side's middle) hold the depth from the sun. The crowd's shader culls for each. Things and ground read the same squares, so what stands casts shadow on both.
5. Things draw in four samples to their own target and join the picture by depth.
6. What is thinner than 1.5 pixels is thinned by lot and widened by the same share, so its mean cover stays (`thin.wgsl`, one law for the chip and the reference).

### How to ask

```sh
node tools/measure/kinds/things-path.mjs OUT_FOLDER '[{"name":"oak","scene":"oak","of":"tree","distanceM":60}]'
```

`of` names kinds and `scene` their scenes, joined by `+`. `NAME#3` takes the fourth item of a scene. `errorPx` fixes the allowed error, `turn` goes round the thing, `scale` widens the picture, `waitS` is the longest wait. The bench runs the page's own gatherer, crew, store, crowd shaders and host on the software adapter. The air and the ground around them are the bench's: an Earth's daylight and no ground. It writes a picture and a line with cover, mean colour, meshes, triangles, draws and bytes.

## Proof

An oak, a bed of iris and loosestrife, a brachiosaurus and a brick cottage stand side by side in the bench's daylight. Picture 480 x 320, 40 degrees high, allowed error 1 pixel. This is not an address of the universe: the light and the empty ground are the bench's (see Needs).

| Distance m | Cover | Mean colour (linear) | Meshes | Triangles asked for | Triangles drawn | Draws | Chip memory held MB |
|---|---|---|---|---|---|---|---|
| 45 | 0.19325 | 0.0301 0.0356 0.0171 | 14 | 951888 | 767811 | 27 | 185 |
| 90 | 0.05838 | 0.0310 0.0395 0.0176 | 13 | 248981 | 248981 | 25 | 185 |
| 140 | 0.02399 | 0.0345 0.0457 0.0180 | 9 | 160272 | 160272 | 15 | 185 |
| 190 | 0.00953 | 0.0484 0.0527 0.0230 | 6 | 156596 | 156672 | 12 | 185 |
| 260 | 0.00148 | 0.1296 0.0742 0.0476 | 3 | 154361 | 154361 | 7 | 185 |

The body takes most triangles because its coarsest mesh has 151,000. The oak thins out between 140 and 260 m, where the far wood stands for it in a real landscape; the bench has no far wood beside it.

At 45 m the finest body, 59 MB, had no room. The host said so and the coarser one stands.

### Cover and colour between levels

Each line holds a coarser level against the finest one at the same place, mean over the turns named.

| Thing | Level | Triangles | Cover | Red, green, blue | Luminance | Within 2 % |
|---|---|---|---|---|---|---|
| Oak, 140 m, 4 turns | farthest crown against the near one | 1,767 / 94,076 | +0.6 % | +0.6, +1.5, -7.3 % | +1.1 % | cover and luminance yes, blue no |
| Oak, 140 m, 2 of those turns | near crown against the finest | 94,076 / 619,054 | +0.2 % | +0.9, -0.4, +0.9 % | -0.2 % | yes |
| Cottage, 60 m, 4 turns | plain walls and sheets against laid brick and tile | 574 / 102,466 | -0.5 % | +2.2, +0.4, +1.9 % | +1.1 % | yes, red just over |
| Cottage, 60 m, 4 turns | bare body against laid brick and tile | 30 / 102,466 | -0.6 % | +2.3, +1.3, +3.0 % | +1.7 % | cover and luminance yes |
| Iris and loosestrife, 10 m, 3 turns | second against finest | 30,348 / 91,444 | -5.8 % | +7.8, +1.5, +9.4 % | +3.4 % | no |
| Iris and loosestrife, 10 m, 3 turns | third against finest | 10,392 / 91,444 | -6.5 % | +22, +15, +26 % | +17 % | no |
| Ferns, 16 m, 2 turns | mark against fronds | 640 / 131,690 | -4.9 % | -13, +2.9, -17 % | 0 % | no |

A single view of the oak or herbs swings more than its mean, for the coarse forms have few blades. The body's two meshes were not held against each other, nor a wood against its trees.

## Old function, new place

| Old | New | Same or changed |
|---|---|---|
| `old/seamless-world` `engine/rows.ts` | `render/things/rows.ts`, `layouts.ts` | same words, one lead word for a piece |
| `engine/surface/head` | `render/things/head.wgsl` | same |
| `engine/compose.ts` | `render/things/code.ts` | same order; shared helpers have one home |
| `engine/surface/levels.ts` | `render/things/levels.ts` | same choice; asks only for the parts an item has |
| `engine/surface/draws.ts`, `residents.ts` | `render/things/gather.ts`, `scene.ts`, `store.gpu.ts` | changed: split between worker and page, bytes go through `ChipStore` |
| `engine/surface/pipes.ts` | `render/things/pipes.gpu.ts` | changed: four samples, one shadow pipeline |
| `engine/surface/host.ts` | `render/things/host.gpu.ts` | changed: culled and chosen on the chip |
| `engine/light/sun.ts`, `view.ts`, `shade.wgsl` | `render/things/shade.ts`, `shade.wgsl`, `shade-binding.gpu.ts` | same squares, one binding for things and ground |
| made models of `old/port-made` | `kinds/built/models/index.ts` | same |
| tree `crown` blades | `simulate/life/tree/form.ts` | changed: size, open sky, twig share and lean are taken from the full crown |
| far fern | `kinds/life/fern/draw.wgsl` | changed: true normals, size held to the near fern |
| far house | `kinds/built/masonry` | changed: openings in the wall's mean, tile tails by their own sizes |

## Mended on the way

- The shader of bodies read a material as 20 numbers where the maker writes 24, so all but the first material of every body were wrong. `animal-rows.test.ts` holds the two together.
- The crew took a large body for hung after 80 s and began again for ever. Its jobs now carry the time they take.
- The gatherer asked for hair and scales that a body does not have, and each grew the body anew.

## Outside my files

`frame/hosts.ts`, `guests.ts`, `choice.ts` and `debug-picture/{scene,pass.gpu,passes.gpu}.ts` (the host's place in the frame), `session/selection.ts`, `matter/surface/*` (the ground reads the shadow), `matter/dress/text.ts` (helpers moved to one home), `shaders/being.wgsl` (the row width), `simulate/life/tree/{form,detail}.ts`, `simulate/life/fauna/kind.ts`, `simulate/surface/bunches.ts`, `tools/build/twin.mjs`, `tools/checks/wgsl/chrome.mjs`.

`tools/checks/architecture/bare-imports.mjs` lets the picture's own code import `things`, `crowds` and `shaders/kind`. That widens a list; look at it.

## Checks

- `tsc`: the three faults of `pr/bones-2` (`app/main.ts`, two tests), none new. `validate:wgsl`: 302 files, no errors. `promises`: none. `help`: runs.
- `rules`: 36 new places, 27 of them on `pr/bones-2` before (see Look at).
- Tests of things, crowds, trees, herbs, ferns, bodies, buildings and session pass. These fail, and fail alike on `pr/bones-2`: `matter/table` (10, needs `naga`), `gpu/soft-browser` (1), `field/choices` (3), `dated-system` (1), `flight/galaxy-clock` (1), `workers/loading` (2). The first load grew by 1.2 kB, from 913.5 kB.
- Tests that draw WGSL on the processor were skipped, `naga` is not here.

## What is left

- Herbs, ferns and bodies do not hold 2 % between levels yet. Fungi, far wood, ships, stations and made models compile and are laid by the same path, but nobody has looked at them in it.
- No single blades of grass near by and no sheen far off were added. Grass is drawn as the herb kind has it.
- A wood, herd or town as the mean of its things: trees hand over to the far wood by shares that add up to one, not measured here. Herds and towns have no such mean.
- Meeting the ground: things stand where their record puts them. Nothing was measured against the drawn ground.
- Ships and stations in open space wait: daylight is found through the ground's address, so frames without ground have none.
- Wind, warmth and soil reach the shaders as zero. A thing does not grow in when its mesh comes, it stands. Nothing hides behind the ground on the chip yet (`hiz.wgsl` is not used).
- The lit screen does not get light from things.

## Needs

- A look on a real graphics card. All pictures here are from the software adapter, and the page itself was not seen: `almagest look --on soft` did not finish in three minutes before this work either.
- An address with wood, herb, animal and house for the proof. The ones tried had no things in sight.
- From the maker of bodies: a coarser mesh and a quicker one. `skin1` and `skin2` come out alike, 90,000 to 390,000 corners, and take 25 to 90 s. `fine_for` in `cast/rust/creatures/src/lib.rs` caps the cell by the thinnest limb. The wasm target was not here to change it.
- `light` for frames that are not on a ground.

## Look at

- `tools/checks/architecture/bare-imports.mjs`: the list of what the picture may import grew.
- `npm run rules` names 36 new places, 27 of them there before. The nine are the shaders and device of `render/things`, reached through `session/things/plug.ts` as the plugs of ground and weather are.
- Seen in the bench and good: oak near and far, brick cottage, river plants, ferns, brachiosaurus, the oak's shadow on the cottage.
- `render/crowds/host.gpu.ts` and `draw.wgsl` are used by their own test alone now that `ThingHost` draws. They can go.

## Gone

- Twin helpers for colour and noise in `matter/dress/text.ts`.
- The rule that made blades of a far crown lean outward by chance; they lie as the leaves they stand for.
- The pins and skeletons, from pictures only.
