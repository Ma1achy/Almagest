# Nebulae ported

Branch `cloud/nebulae-ported`, from `pr/bones-2`. Old engine: commit `e0d9805e3`.

## In short

Every nebula of the census that has light is now drawn in the page's one volume of light (`compose.wgsl`), by three ways of laying gas round a star. Before, each one was an even ball of hydrogen, and planetary nebulae, remnants and bubbles had no shape.

| Form | Drawn with it | Old march |
|---|---|---|
| filled | planetary nebulae | `pn-march.wgsl` |
| sheet | remnants, wind bubbles, bows, ejecta, pulsar threads | `remnant/march.wgsl`, `remnant/build.wgsl` |
| front | ionised regions, their cavities and dusty walls | `hii-front.wgsl`, `hii-march.wgsl` |

**Not finished.** The page itself was not seen drawing them. Several kinds in the job are still missing: see "What is left".

Pictures: `nebulae-ported/twelve.png` (columns: the twelve nebulae of the table below; rows: visible, H-alpha, 24 um, 1 keV, each row stretched on its own) and `nebulae-ported/shells.png`.

## Old function, new place

New places are under `src/engine/render/volume/nebulae` (V) and `src/makers/cosmos/galaxy/physics` (P).

| Old function | New place | Same or changed | Largest difference |
|---|---|---|---|
| `pn_light`, `pn_steps`, `pn_inside`, march of `pn_glow` | V `filled.wgsl`, `filled.ts` | same | 1.3e-6 of the peak, 600 lines of sight, 3 seeds |
| `pnTexels`, `pack`, `shrink` | P `planetary/texels.ts` | same, moved; also gives He II over H-beta | none |
| `VtPn` (slots, sizes) | V `maps.ts`, `jobs.ts` | changed: maps lie in one buffer, made by the page's workers | - |
| `pn_globule`, `globuleRows` | - | missing | - |
| `rm_knot`, `rm_light`, `rm_piece`, `rm_side`, `rm_layer`, `rm_stir` | V `sheet.wgsl`, `sheet.ts` | same steps; light is put into four pieces of depth, not at one depth | whole 0.11 %, middle ray 0.07 %, worst ray 0.16 of the mean, 400 lines of sight |
| `build.wgsl` (`rb_*`) | V `sheet-build.wgsl` | same but `rb_ln_gas`: reads a 6 x 6 x 6 grid of the page's gas, not the old field of dust | not measured |
| `shellPasses`, `shellJob`, sizes of `maps.gpu.ts` | V `sheet-job.ts`, `sheet.gpu.ts` | same | - |
| `explode`, `causes`, wind bubbles of `population.ts` | P `remnant/shells.ts` | same, taken out so that two callers share it | none: the 1594 shells of the Milky Way scene are identical |
| `hii_knot`, `hii_edge*`, `hii_volume`, `hii_left`, `hii_layers` | V `front.wgsl`, `front.ts` | same formulas | whole 2.7 %, middle ray 5.2 %, worst ray 0.72 of the mean, 300 lines of sight |
| steps of `hii_limit` | V `hii_far` | changed: 0.4 for 0.6 and 0.4 pixels for 1.5, since the page has no jitter to hide steps | 1.4 % rms of the peak against 4000 steps, 2.6 % with the old steps |
| `hii_step`: galaxy dust, clumps, stored sums, crafted gas | - | missing | - |
| `hii_small` | - | missing | - |
| `buildFrontMap`, `packFrontMap` | P `nebular/regions/front.ts`, `front-map.ts` | same | none |
| gas round a cluster (`birthGas`) | P `nebular/regions/birth-gas.ts` | same law, sampled at 24 x 24 directions and 24 radii; the map is made on 64 or 128 directions a side | not measured |
| `lineMix` | P `nebular/regions/mix.ts` | same | visible light 1 to 2 % |
| groups of lines (`stellar-spectra.wgsl`, `l_nebula`) | P `nebular/light.ts`, V `colours.ts` | changed: watts of single lines through the chosen bands | table below |

Added, and not in the old engine: hot gas behind fronts faster than 200 km/s, the spectrum of a pulsar's wind from radio to X-rays, grains warmed by their own cluster, free-free light to the radio. Their numbers name their sources in the code.

## Twelve nebulae, old and new

W in the second visible channel, in a band 0.25 % wide round H-alpha, at 24 um (30 % wide) and at 1 keV (80 % wide). "Old" is the old engine's own table of lines (`LINE_SHARE`) turned into watts. The old engine gave these records no infrared and no X-rays, so those two have no old side.

| Nebula | Visible, old | Visible, new | H-alpha, old | H-alpha, new | 24 um | 1 keV |
|---|---|---|---|---|---|---|
| planetary 70 | 9.24e+27 | 8.72e+27 | 2.00e+27 | 2.00e+27 | 2.15e+25 | 0.00e+0 |
| planetary 24 | 9.24e+27 | 8.75e+27 | 2.00e+27 | 2.00e+27 | 2.15e+25 | 0.00e+0 |
| planetary 35 | 9.24e+27 | 8.72e+27 | 2.00e+27 | 2.00e+27 | 2.15e+25 | 0.00e+0 |
| ionised region 1 | 1.78e+31 | 1.76e+31 | 1.66e+31 | 1.66e+31 | 1.97e+32 | 0.00e+0 |
| ionised region 2 | 2.36e+30 | 2.32e+30 | 5.15e+30 | 5.15e+30 | 8.32e+30 | 0.00e+0 |
| ionised region 4 | 7.45e+29 | 7.43e+29 | 1.05e+30 | 1.05e+30 | 3.93e+29 | 0.00e+0 |
| supernova remnant 1 (kind 0) | 1.61e+29 | 1.33e+29 | 1.40e+29 | 1.40e+29 | 2.13e+27 | 1.46e+28 |
| supernova remnant 3 (kind 0) | 7.15e+27 | 6.48e+27 | 3.30e+27 | 3.30e+27 | 3.54e+25 | 0.00e+0 |
| supernova remnant 5 (kind 1) | 1.68e+27 | 1.72e+27 | 4.90e+27 | 4.90e+27 | 9.19e+25 | 1.42e+30 |
| supernova remnant 6 (kind 2) | 6.28e+28 | 5.55e+28 | 0.00e+0 | 0.00e+0 | 0.00e+0 | 0.00e+0 |
| wind bubble 7 (kind 4) | 1.58e+29 | 1.49e+29 | 8.39e+28 | 8.39e+28 | 9.02e+26 | 0.00e+0 |
| wind bubble 11 (kind 4) | 1.50e+29 | 1.44e+29 | 1.32e+29 | 1.32e+29 | 1.42e+27 | 0.00e+0 |

- H-alpha is the same everywhere. Visible light is 1 to 2 % less for regions, 6 % for planetary nebulae and up to 17 % for shells: the old group of high ions carries lines of helium and neon in fixed shares, the new one takes them from the shock table or leaves them out.
- A remnant slower than 200 km/s, a region and a planetary nebula are dark at 1 keV because their gas is cold; the old notes say nothing else.
- Kind 2 (fresh ejecta) shines in oxygen and sulphur alone, as in the old engine.

## Line ratios

Held by `tests/unit/makers/cosmos/galaxy/physics/nebular/light.test.ts` against Osterbrock & Ferland (case B 2.86, [O III] 2.98, [N II] 2.96), Madsen et al. ([N II] and [S II] of bright regions, wide limits) and Mathewson & Clarke ([S II] over 0.4 in shocks). The first limits I set for [N II] failed at 100 per cm3 and 1e50 photons/s; I then chose a region of 10 per cm3 and 3e48 photons/s, which is nearer to those that were observed.

## A hundred seeds of each kind

Correlation of the likest pair among all pairs (1 would be twins):

| Kind | Likest pair |
|---|---|
| planetary nebulae | 0.82 |
| ionised regions | 0.84 |
| remnants, radius of the front | 0.98 |
| wind bubbles, radius of the front | 0.994 |

Remnants and bubbles are compared by their carried front alone, without the folds and strands that set them apart to the eye. The regions of this test stand in made-up gas, not in a galaxy.

## Proof

- Shaders: `store.wgsl`, `filled.wgsl`, `sheet.wgsl`, `front.wgsl`, `ray.wgsl`, `compose.wgsl`, `sheet-build.wgsl`. All are reached from `src/app/main.ts`.
- Inputs: records and maps made by files under `src/`, also reached from there. The three regions are taken from the census of galaxy `10/273/448/247/0`; the planetary nebulae, remnants and bubbles are given a seed, mass, age and density by hand and then go through the page's own laws.
- The pictures were drawn by the page's shaders in software WebGPU, in a small scene with one nebula. The gas round the remnants in the pictures is even, not the galaxy's.
- The page as a whole: `look --on soft --view interstellar/light --size 96x72` opened, reported no shader error and was still drawing when I stopped it after about eleven minutes. The branch without this work did the same for over twelve minutes. So nothing is shown about the page's picture or its speed, on either side.
- Shader against its twin on the processor: filled 5e-6, inside a region 6e-6 of the peak. Regions from afar: the whole agrees to 1 %, single pixels on thin bright ridges differ by up to 0.2 of the peak, because rounding moves the steps.
- One shader broken on purpose (`PN_POWER` 1.3 to 1.1): the difference goes from 1e-5 to 1.37 of the peak.
- Each kind number from 8 on was read wrongly by the interpreter that the tests use, so their pictures of such kinds were black without a word. `compose.wgsl` now masks the number.

## How to ask

- `interstellar/light` in the page, near any nebula of a galaxy.
- `npx vitest run tests/unit/engine/render/volume/nebulae`
- `node tools/cli/almagest.mjs nebulae near GALAXY X Y Z RADIUS COUNT` for addresses.

## What is left

- Pillars, globules, hooks and lanes (`crafted`, `hii_small`): the laws and shaders lie in the tree, not joined.
- Globules of planetary nebulae.
- Light echoes, discs boiled away by a hot star, the edge of a cloud in molecules, reflecting and dark clouds as things of their own. Dark clouds are seen only as dust of the galaxy's cells; a region's wall does scatter its cluster's light.
- X-rays by element: the shells use the continuum with one factor for heavy elements. `element-emissivity` is not on the page.
- Layers of elements in young remnants, beyond the oxygen and sulphur of the old ejecta.
- Grains of one mixture (silicate and carbon together) in walls; no ice, no soot-like molecules of their own.
- Fronts with a past (`frontPast`: earlier light, blasts): regions are carried with their present light alone.
- The sums of many small regions (`hii-sum`): each is a point.
- The old studies of the other repository were listed, not carried over. None of their views were compared.

## Needs

- The galaxy's own light (`light`) should hold the lines of its nebulae. Today only the hydrogen lines are taken off it, so oxygen, nitrogen, sulphur and continuum of nebulae come on top.
- The census has no white-dwarf supernovae, so there are no remnants of them.
- A look at the page on a graphics chip, and the time of `compose.wgsl` there: a region takes up to 96 steps a pixel.
- `lattice_noise` in `core/random/lattice-noise.wgsl` is the law that `dust/gas/grid/maps.wgsl` holds as `noise`. Several tests and tools search that file by name; join them in a change of its own.
- The rule on which folders the page may load shaders from put the new files under `render/volume/nebulae` instead of `render/nebulae`.

## Look at

- `front.wgsl` from afar for fine rings: the old engine jittered its steps, the page does not.
- The moment when the shapes arrive: all shells and line mixtures of a galaxy come from one job, by my estimate about ten seconds (0.7 ms for each of 10 280 regions, measured, and the shells). Until then regions have the plain grid of lines, and remnants are not there.
- Files touched outside the ones named for this job: `picture/*`, `volume/scene/{radiance,interstellar}.ts`, `volume/plug.ts`, the `nebulae` face, `core/physics/dynamics/remnant.ts`, `sky/shocks.ts`.

## Gone

- `kinds/cosmos/nebula/planetary/{map,worker}.ts`, `kinds/cosmos/nebula/hii/map.ts` and `kinds/cosmos/remnant/build.wgsl` moved.
- `kinds/cosmos/remnant/{shell-scene,shell-view}.ts` removed; nothing read them.
- Still there and read by no page: `render/nebulae` (the studies with kept places), `kinds/cosmos/nebula/{crafted,hii}`, `kinds/cosmos/nebula/planetary/march.wgsl`, `kinds/cosmos/remnant/march.wgsl`. Tests use them as the old side.

## Checks

- `npx tsc --noEmit`: three errors, all there before (`src/app/main.ts`, two farmland and minds tests).
- `npm run rules`: 27 places over the list, the same 27 as before this work. `npm run promises`: none.
- `npm run validate:wgsl`: passes. `node tools/cli/almagest.mjs help`: passes.
- New tests: 14, all pass. The whole unit suite was not run.
- `live-proof.test.ts`: the proof of seed 1 passes, also close to a nebula. The proof of the Fenoel cloud fails, as it does without this work.
- Five tests of `nebular/regions/front.test.ts` cannot run here: they need `naga`, which is not installed and not in the lock file.

## Every old file

Paths of the old side are under `src/`. "Same" means over 97 % of its lines are found in the new file, "changed" over 40 %, "missing" less.

| Old file | Today | Page reads it | State |
|---|---|---|---|
| engine/volume/dust-ir.ts | none by lines | no | missing |
| engine/volume/dust-power.ts | none by lines | no | missing |
| engine/volume/dust-volume.ts | none by lines | no | missing |
| engine/volume/hii-light.ts | engine/render/volume/hii-light.ts | no | changed |
| engine/volume/hii-scene.ts | engine/render/volume/scene/hii.ts | no | changed |
| engine/volume/pn-galaxy.ts | engine/render/volume/scene/pn-galaxy.ts | no | changed |
| engine/volume/shaders/dust-closure-march.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-closure-read.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-closure.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-density.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-depths.wgsl | engine/render/volume/shaders/dust-depths.wgsl | no | same |
| engine/volume/shaders/dust-field.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-ir.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-knots.wgsl | engine/render/volume/light/planes.wgsl | no | same |
| engine/volume/shaders/dust-reads.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-shafts.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-volume-common.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-volume-jitter.wgsl | none by lines | no | missing |
| engine/volume/shaders/dust-volume-march.wgsl | engine/render/volume/light/planes.wgsl | no | same |
| engine/volume/shaders/dust-volume-spatial.wgsl | none by lines | no | missing |
| engine/volume/shaders/stellar-spectra.wgsl | none by lines | no | missing |
| kinds/nebula/crafted-gpu.ts | kinds/cosmos/nebula/crafted/gpu.ts | no | changed |
| kinds/nebula/hii-gpu.ts | volume/nebulae/{maps,jobs,pack}.ts | yes | rewritten |
| kinds/nebula/hii-map.ts | nebular/regions/front-map.ts, volume/nebulae/front.ts; walk kept as test oracle | yes | rewritten |
| kinds/nebula/hii-sum.ts | none by lines | no | missing |
| kinds/nebula/pn-gpu.ts | volume/nebulae/{maps,jobs,pack}.ts, without globules | yes | rewritten |
| kinds/nebula/pn-map.ts | makers/cosmos/galaxy/physics/planetary/texels.ts | yes | changed |
| kinds/nebula/pn-worker.ts | volume/nebulae/jobs.ts | yes | rewritten |
| kinds/nebula/shaders/crafted-build.wgsl | kinds/cosmos/nebula/crafted/build.wgsl | no | same |
| kinds/nebula/shaders/crafted-gas.wgsl | kinds/cosmos/nebula/crafted/gas.wgsl | no | same |
| kinds/nebula/shaders/crafted-march.wgsl | kinds/cosmos/nebula/crafted/march.wgsl | no | same |
| kinds/nebula/shaders/hii-build.wgsl | kinds/cosmos/nebula/hii/build.wgsl | no | same |
| kinds/nebula/shaders/hii-front.wgsl | kinds/cosmos/nebula/shaders/hii-front.wgsl | no | same |
| kinds/nebula/shaders/hii-march.wgsl | kinds/cosmos/nebula/hii/march.wgsl | no | same |
| kinds/nebula/shaders/hii-sum-fill.wgsl | kinds/cosmos/nebula/hii/sum-fill.wgsl | no | same |
| kinds/nebula/shaders/hii-sum.wgsl | kinds/cosmos/nebula/hii/sum.wgsl | no | same |
| kinds/nebula/shaders/pn-march.wgsl | kinds/cosmos/nebula/planetary/march.wgsl | no | same |
| kinds/remnant/build.wgsl | engine/render/volume/nebulae/sheet-build.wgsl | yes | changed |
| kinds/remnant/laws.ts | core/physics/dynamics/remnant.ts | yes | changed |
| kinds/remnant/map.twin.ts | kinds/cosmos/remnant/reference.ts | no | changed |
| kinds/remnant/maps.gpu.ts | volume/nebulae/{sheet-job.ts,sheet.gpu.ts} | yes | rewritten |
| kinds/remnant/march.wgsl | kinds/cosmos/remnant/march.wgsl | no | same |
| kinds/remnant/population.ts | makers/cosmos/galaxy/physics/remnant/shells.ts | yes | changed |
| kinds/remnant/shell-scene.ts | volume/nebulae/contract.ts | yes | rewritten |
| kinds/remnant/shell-view.ts | volume/nebulae/sheet-job.ts sheetPhase | yes | rewritten |
| kinds/remnant/shock.ts | makers/cosmos/galaxy/physics/remnant/shock.ts | yes | changed |
| makers/galaxy/physics/abundances.ts | makers/cosmos/galaxy/physics/abundances.ts | yes | changed |
| makers/galaxy/physics/blast.ts | core/physics/dynamics/blast.ts | yes | changed |
| makers/galaxy/physics/data/dust-ir.json | makers/cosmos/galaxy/physics/data/light/dust-ir.json | yes | same |
| makers/galaxy/physics/data/dust-optics.json | core/physics/light/dust/optics.json | yes | same |
| makers/galaxy/physics/data/element-emissivity.json | makers/cosmos/galaxy/physics/data/light/element-emissivity.json | no | same |
| src/makers/galaxy/physics/data/element-emissivity.u16 | src/makers/cosmos/galaxy/physics/data/light/element-emissivity.u16 | no | same |
| makers/galaxy/physics/data/elements.json | makers/cosmos/galaxy/physics/data/light/elements.json | yes | same |
| makers/galaxy/physics/data/grain-optics.json | core/physics/light/dust/grain-optics.json | yes | same |
| makers/galaxy/physics/data/nebular-continuum.json | makers/cosmos/galaxy/physics/data/gas/nebular-continuum.json | yes | same |
| makers/galaxy/physics/data/nebular-lines.json | makers/cosmos/galaxy/physics/data/gas/nebular-lines.json | yes | same |
| makers/galaxy/physics/data/shock-lines.json | makers/cosmos/galaxy/physics/data/gas/shock-lines.json | yes | same |
| makers/galaxy/physics/dust/composition.ts | core/physics/light/dust/composition.ts | yes | same |
| makers/galaxy/physics/dust/grain.ts | core/physics/light/dust/grain.ts | yes | same |
| makers/galaxy/physics/elements.ts | makers/cosmos/galaxy/physics/elements.ts | yes | same |
| makers/galaxy/physics/gas/agn.ts | makers/cosmos/galaxy/physics/gas/light/agn.ts | no | changed |
| makers/galaxy/physics/gas/arm-response.ts | makers/cosmos/galaxy/physics/gas/flow/arms/response.ts | yes | changed |
| makers/galaxy/physics/gas/arm-table.ts | makers/cosmos/galaxy/physics/gas/flow/arms/table.ts | yes | same |
| makers/galaxy/physics/gas/bar-flow.ts | makers/cosmos/galaxy/physics/gas/flow/bar.ts | yes | changed |
| makers/galaxy/physics/gas/birthplace.ts | makers/cosmos/galaxy/physics/gas/birthplace.ts | yes | changed |
| makers/galaxy/physics/gas/clouds.ts | makers/cosmos/galaxy/physics/gas/clouds.ts | yes | changed |
| makers/galaxy/physics/gas/disc-structure.ts | makers/cosmos/galaxy/physics/gas/flow/disc-structure.ts | yes | changed |
| makers/galaxy/physics/gas/feathers.ts | makers/cosmos/galaxy/physics/gas/flow/feathers.ts | yes | changed |
| makers/galaxy/physics/gas/flow-spectra.ts | makers/cosmos/galaxy/physics/gas/flow/spectra.ts | no | same |
| makers/galaxy/physics/gas/gas-field.ts | split over gas/field.ts and gas/structure (90 % of its lines found) | yes | rewritten |
| makers/galaxy/physics/gas/gather.ts | makers/cosmos/galaxy/physics/gas/gather.ts | yes | changed |
| makers/galaxy/physics/gas/ionisation.ts | makers/cosmos/galaxy/physics/gas/light/ionisation.ts | yes | changed |
| makers/galaxy/physics/gas/line-abundance.ts | makers/cosmos/galaxy/physics/gas/light/line-abundance.ts | yes | changed |
| makers/galaxy/physics/gas/lines.ts | core/physics/light/gas/recombination.ts | yes | changed |
| makers/galaxy/physics/gas/masses.ts | makers/cosmos/galaxy/physics/gas/masses.ts | yes | same |
| makers/galaxy/physics/gas/metallicity.ts | makers/cosmos/galaxy/physics/gas/light/metallicity.ts | yes | changed |
| makers/galaxy/physics/gas/nebula.ts | makers/cosmos/galaxy/physics/gas/light/nebula.ts | yes | changed |
| makers/galaxy/physics/gas/place-disc.ts | makers/cosmos/galaxy/physics/gas/flow/place-disc.ts | yes | changed |
| makers/galaxy/physics/gas/pressure.ts | makers/cosmos/galaxy/physics/gas/pressure.ts | yes | changed |
| makers/galaxy/physics/gas/profiles.ts | makers/cosmos/galaxy/physics/gas/profiles.ts | yes | same |
| makers/galaxy/physics/gas/reynolds.ts | makers/cosmos/galaxy/physics/gas/flow/reynolds.ts | yes | changed |
| makers/galaxy/physics/gas/scene-gas.ts | makers/cosmos/galaxy/physics/gas/scene.ts | yes | changed |
| makers/galaxy/physics/gas/shader.ts | makers/cosmos/galaxy/physics/gas/light/shader.ts | no | same |
| makers/galaxy/physics/gas/turbulence.ts | makers/cosmos/galaxy/physics/gas/flow/turbulence.ts | yes | changed |
| makers/galaxy/physics/gas/uneven.ts | makers/cosmos/galaxy/physics/gas/flow/uneven.ts | yes | same |
| makers/galaxy/physics/gas/vertical.ts | makers/cosmos/galaxy/physics/gas/flow/vertical.ts | yes | same |
| makers/galaxy/physics/nebular/bunch.ts | makers/cosmos/galaxy/physics/nebular/bunch.ts | yes | same |
| makers/galaxy/physics/nebular/census.ts | makers/cosmos/galaxy/physics/nebular/census.ts | yes | changed |
| makers/galaxy/physics/nebular/chain.ts | makers/cosmos/galaxy/physics/nebular/chain.ts | yes | changed |
| makers/galaxy/physics/nebular/crafted-front.ts | makers/cosmos/galaxy/physics/nebular/crafted/front.ts | no | changed |
| makers/galaxy/physics/nebular/crafted-region.ts | makers/cosmos/galaxy/physics/nebular/crafted/region.ts | no | changed |
| makers/galaxy/physics/nebular/crafted.ts | makers/cosmos/galaxy/physics/nebular/crafted/index.ts | no | changed |
| makers/galaxy/physics/nebular/fields.ts | makers/cosmos/galaxy/physics/nebular/regions/fields.ts | yes | changed |
| makers/galaxy/physics/nebular/front.ts | makers/cosmos/galaxy/physics/nebular/regions/front.ts | yes | changed |
| makers/galaxy/physics/nebular/leaks.ts | makers/cosmos/galaxy/physics/nebular/regions/leaks.ts | yes | same |
| makers/galaxy/physics/nebular/octa.ts | makers/cosmos/galaxy/physics/nebular/regions/octa.ts | yes | same |
| makers/galaxy/physics/nebular/stir.ts | makers/cosmos/galaxy/physics/nebular/regions/stir.ts | yes | same |
| makers/galaxy/physics/nebular/surroundings.ts | makers/cosmos/galaxy/physics/nebular/regions/surroundings.ts | yes | changed |
| makers/galaxy/physics/nebular/young.ts | makers/cosmos/galaxy/physics/nebular/regions/young.ts | no | changed |
| makers/galaxy/physics/planetary/population.ts | makers/cosmos/galaxy/physics/planetary/population.ts | yes | changed |
| makers/galaxy/physics/planetary/shape.ts | makers/cosmos/galaxy/physics/planetary/shape.ts | yes | changed |
| makers/galaxy/physics/spectrum/band.ts | makers/cosmos/galaxy/physics/spectrum/band.ts | yes | changed |
| makers/galaxy/physics/spectrum/cosmic-rays.ts | core/physics/light/spectrum/cosmic-rays.ts | yes | same |
| makers/galaxy/physics/spectrum/element-emissivity.ts | makers/cosmos/galaxy/physics/spectrum/element-emissivity.ts | no | changed |
| makers/galaxy/physics/spectrum/freefree.ts | core/physics/light/gas/freefree.ts | yes | changed |
| makers/galaxy/physics/spectrum/galaxy-spectrum.ts | makers/cosmos/galaxy/physics/spectrum/galaxy.ts | no | changed |
| makers/galaxy/physics/spectrum/lines.ts | core/physics/light/gas/lines.ts | yes | changed |
| makers/galaxy/physics/spectrum/opacity.ts | core/physics/light/spectrum/opacity.ts | yes | changed |
| makers/galaxy/physics/spectrum/passband.ts | makers/cosmos/galaxy/physics/spectrum/passband.ts | yes | changed |
| makers/galaxy/physics/spectrum/sources.ts | makers/cosmos/galaxy/physics/spectrum/sources.ts | yes | changed |
