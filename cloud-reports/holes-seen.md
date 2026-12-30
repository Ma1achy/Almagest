# Holes and jets seen

## What works

- A galaxy's central black hole is now given to the light picture: its disc is marched along bent rays by the ported
  WGSL and laid into the picture as a layer with its own light, share let through and distance. The shadow hides what
  is behind it.
- Stars (point givers) behind a hole are shown where the bent light puts them, both images, with their gain. Checked
  against the weak point-lens formula.
- A jet is given to the light picture as up to 24 glowing balls a tube, plus its dust ring and cavity. Each band's
  power from `jetBandPower` is kept whole.
- A search of seed 1 finds an active nucleus `10/-6/10/-14/0` (2.2e37 kg, Eddington share 0.030, six jet tubes) and a
  pulsar `10/24/-26/-27/0>7/-6/5/0/4141`, body A (period 2.45 s, field 1.2e12 G).

**Not proven:** the disc has not been seen in the running page. On software graphics the page reached the heart of
`10/24/-26/-27/0` in the light view, but never finished the frame. What was proven is the chain from a hole record to
the finished picture (below), with the processor's reference picture at the end, not `compose.wgsl`.

## How to ask

- On the page: `holes 10/-6/10/-14/0 --go yes`, then `view interstellar/light`. The disc is read within 1 kpc of the
  centre and marched when it is two pixels or more.
- Old against new, and the chain, in software: `git fetch --depth 1 origin old/port-stars-holes-2`, then
  `node tools/measure/hole/compare.mjs cloud-reports/holes-seen`.
- The search: `npx vitest run tests/unit/kinds/cosmos/black-hole/found.test.ts`.

## The live chain, file by file

Hole:

1. `universe/census` gives the galaxy its hole and feeding; `kinds/cosmos/black-hole/heart.ts` makes the record.
2. `kinds/cosmos/black-hole/disc/view.ts` (worker) asks for it, makes the disc tables (`disc/seen.ts`) and puts a
   `SeenHole` in the galaxy's space.
3. `engine/render/volume/holes/host.gpu.ts` (the plug's picture part) marches it (`march.gpu.ts`, `eye.ts`).
4. `engine/render/light/lens/points.ts` bends the points behind; `engine/render/picture/layer.ts` lays the disc.
5. `engine/render/picture/screen.gpu.ts` or `reference.ts` draws.

Jet: `kinds/cosmos/jet/resolve.ts` → `kinds/cosmos/jet/world.ts` → `makers/cosmos/jets/beads.ts` → the emitters of
`engine/render/picture/collect.ts`.

Pulsar: `universe/systems/stars/compact.ts` makes it. Its wind is in `kinds/cosmos/star/neutron/pulsar-wind.wgsl`,
which the page does not run. **No pulsar nebula is in the light picture.** The pulsar is at most a point there.

## Old and new shader

Same record (4.3e6 suns, Eddington share 0.05, 20 GM/c^2, seed 1), 160x90, eye at 60 GM/c^2, stored gas
256x512x32, step 0.35, depth 0.15. Numbers in `holes-seen/numbers.json`.

| Above the disc | Total light new/old (r, g, b) | Difference of 10 px block means | Sum of per-pixel difference over old | Median per-pixel difference |
|---|---|---|---|---|
| 0° | 1.03, 1.03, 1.05 | 7% | 30% | 21% |
| 5° | 1.07, 1.07, 1.09 | 12% | 33% | 26% |
| 30° | 0.94, 0.95, 0.96 | 26% | 63% | 60% |

The difference is not small pixel by pixel. The pictures show the same disc with its fine threads in other places. The
new core and shader have changed since the old branch (limb law, spread, another row layout), so this measures the
port as it stands, not rounding.

## Old → new

| Old (`old/port-stars-holes-2`, `body/hole/`) | New | |
|---|---|---|
| `layer.ts` `eyeOf` | `volume/holes/eye.ts` `eyeOf` | changed: takes the picture's `Sight` and the hole's axis |
| `layer.ts` `window` | `eye.ts` `windowOf` | changed: depth is forward; no sky-bend widening |
| `layer.ts` view uniform | `eye.ts` `marchOf` | same numbers |
| `layer.ts` `tableDistance`, `turned` | `volume/holes/distance.ts` | same (moved from the kind) |
| `layer.ts` light unit | `march.gpu.ts` | same |
| `layer.ts` `HoleLayer.write`/`encode` | `march.gpu.ts` `Marcher.march` | changed: gas worked out at each step (`HD_WHOLE`), no stored slices; read back to the processor |
| `layer.ts` largest size 1536 | `eye.ts` `SETTINGS.most` 768 | changed |
| `holePart` (`look.wgsl`) | `picture/layer.ts` `layOver` | changed: laid into the light picture's surface grid |
| sky behind (`sky_seen`) | `light/lens/points.ts` | changed: points only |

## What is left

- Bending is that of a hole that does not turn. Spin moves the gas and the ring numbers, not the light's path. The
  metric is not yet a parameter; step, depth and size are (`MarchSettings`).
- Lensing is by the central holes only, and only of points. Galaxies, clusters, dust and volumes are not bent by one
  another. Lensing is not yet one system.
- Stellar holes in star systems are not given to the picture. Nor are torn stars' streams (`HD_FED`).
- Jets are balls of the right power, not the ported flow march: no shocks, no synchrotron detail, the dust ring is a
  ball and hides nothing. The first double lobe, the infrared star at the foot, the ring and the bent tail are not
  done as pictures.
- Pulsars, magnetars, pulsar nebulae, feeding pairs and meeting holes are not joined.
- One march is one set of strips per new view. While the eye moves, the disc is missing until its march is back.
- At most two holes a picture.

## Choices made

- A new folder, `engine/render/volume/holes`: the rules let picture shaders stand there and not in a kind.
  `disc.wgsl`, `bent-host.wgsl`, `kind.wgsl`, `paths.wgsl`, `rows.ts`, `distance.ts`, `feed.ts` moved there. The move
  is in the same commit as the change of who makes the tables, not alone.
- `Host` got `arrived` (so a march that comes back redraws the picture) and `giveLight` got the view.
- Emitters are now placed in frames of any unit, and may be transparent.

## Checks

- Type check: three errors, all there on the starting commit.
- `validate:wgsl` 297 files, 0 errors. `promises` 0 new. `help` runs.
- `rules`: already failing on the starting commit (27 new places). This adds one: `black-hole/plug.ts` loads a
  `.gpu.ts`, as `land/weather/plug.ts` does.
- Tests touched: all pass except those that need `naga` (`disc.test.ts`, two; `motion.test.ts`), which fail the same
  way without this change. `live-proof.test.ts` failed once in a large run and passes alone.
- `test:unit` as a whole was not run.

## Needs

- A look on a real graphics chip: the page at a galaxy's heart, and how long one march takes.
- `naga` on the machine that runs these tasks, so the processor tests of the disc run.

## Look at

`cloud-reports/holes-seen/old-0.png`, `new-0.png`, `old-5.png`, `new-5.png`, `old-30.png`, `new-30.png`,
`chain-5.png`.

## Gone

Nothing removed. Files moved are listed under Choices made.
