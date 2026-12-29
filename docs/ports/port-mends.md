# Port of the mends

Reference: 11-gallery (from the Sun inward), sunwide-look-gallery, arm-look-gallery, face26, edge26; falls short, the engine once drew the dust better; missing: the dust's threads, the net above an arm, flecks and lane, and film on a galaxy, which gives an even grey.

Branch cloud/port-mends, from foundation-next. Work in progress: parts without a section below are not begun.

| # | part | state |
|---|---|---|
| 1 | faults found by cloud/bug-hunt | done |
| 2 | views of the numbers | first form |
| 3 | colours of the bands | first form |
| 4 | the camera's node graph | first form |
| 5 | dust shafts | first form |
| 6 | check of auto exposure | open |
| 7 | zodiacal light round every star with dust | first form |
| 8 | young clusters without jumps | first form |

## 1. Faults found by cloud/bug-hunt

Each of the thirteen commits was held against today's code. Nine are mended here (one of them is a test only), four needed nothing.

| Commit | Fault | Today | Test |
|---|---|---|---|
| 7bd00b9d | Light of records outside the view was lost | Already in | lod-light |
| 49012337, 29d9772d | Refined packets left their population: the light of ellipticals and lens galaxies (under 1000 records) fell by an eighth to a fifth | **Mended.** Checked on elliptical, einstein_lens and lens_cluster. merger_dry now has 1042 records and refines nothing | lod-light, splat-word-carrier |
| 3ea174db | A placed cluster's light was off by its galaxy's scale (mergers, 0.70 to 1.30) | **Mended** | vt-cluster |
| 0d259fb0 | In a 16 x 2 tile that mixes a dense ray and a light ray through several galaxies, only the first galaxy was marched | **Mended** | march-kernels |
| f05ff6ee | Columns at the right edge stayed empty after a small resize | Gone: the stripe's key now holds the width. The test was taken over | march-kernels |
| bdf0b8b9 | While a new galaxy is built the old clusters shone with the new catalogue's light; the dust switch rebuilt the whole tree | **Mended**, also in the list the planetary nebulae are joined to, which did not exist then. Clusters are missing during a build | vt-scene-swap |
| f2f42883 | Infrared and He I lines of ionised gas missing | Already in, since extended | nebular-infrared |
| 8670df1d | Film scattered dust light with the filters of the survey it replaced | **Mended** | grain-optics |
| c32dc2c7 | Wide point spreads were normalised wrongly at the frame's edge, and passed the binding limit from 3440 pixels on | **Mended** | telescope-wide |
| 1da70e52 | Metering a still frame twice read empty bins | **Mended** | telescope-wide |
| ec642ad4 | Filter layers leaked their planes and uploaded kernels nobody read (36 MiB a layer at 1080p) | **Mended** | telescope-wide |
| a019daaf | Dust saw 4 to 63 % of a compact bulge's light | Gone: that pass was replaced by the starlight table. Its grid holds 1.00, 0.96, 1.04 and 1.00 of the bulge in spiral, barred, milky_way and real_m33. New test | starlight-bulge |

These are mends of the usual picture, not of a switch. Pictures change where the fault was: ellipticals and lens galaxies, mergers, film with dust, edges of wide point spreads.

## 2. Views of the numbers

What the model holds along each line of sight, in units, in place of the light: gas, one element, share of an element, metals of the gas, density, temperature, ionised gas, dust, stars, stars and gas together, age and metals of the stars, or three of them at once in red, green and blue. Gas views take a filter: molecular, atomic, cold or warm atomic. Elements can be counted in all, in the gas alone or in the grains.

Switch: `obs.numbers` (section Numbers in the interface, or `setInstrument({ obs: { numbers: 'gas' } })`). Unset, no pass, buffer or shader exists. Six colour scales (`numbersRamp`), each rising evenly in lightness except the two-sided one. The scale has fixed ends that do not follow the camera (`numbersLow`, `numbersHigh`), and a legend with units and a length.

The kernel (`numbers.wgsl`) is added after the march's own text and uses the same tree, walk and sampler. A dust depth is turned into atoms by the gas model's own table (hydrogen per dust against radius, for each phase) and into other elements by `abundances.ts`.

Cost, set by `numbersDetail` (pixels a ray is wide, default 2). At 3024 x 1890 with 2: 1.43 million rays, 44 steps each on average and 51 at most in a spiral seen whole, one sample a step, 22.9 MB for the sums and up to 5.7 MB for the coarse first picture. A ray ends after 1536 steps whatever happens; from step 384 on they grow. The rays are cut into rows by the measured speed, at most half the budget of one submission each. A view that stands still is not marched again.

Hooks: `dust-volume.ts` (`kernelText`, `kernelGroup`), `engine/volume/host.ts` (`gasLayers`), `renderer.ts` (the pass after the dark matter), `types.ts`, `export.ts`, `engine/camera/graph/observe.ts`, `ui/schema.ts`, `ui/digicam.ts`.

Weak points: each phase has one temperature (15, 80, 8000 and 8000 K), so the temperature view shows the mix of phases, nothing finer. Gas that was gathered into star-forming clouds is shown where it was before. Dust of the halo does not count as gas. The normal picture is still drawn underneath. Ellipticals hold no gas tree and stay empty in gas views. Not on film.

## 3. Colours of the bands

Up to twelve bands in one picture, each with a colour and a strength. Data: `engine/camera/observe/band-colours.ts`; call: `session.applyBandPalette(bands)`; state: `obs.bandPalette`. `paletteProblems` says in words what is wrong with a palette, `paletteOfSurvey` gives a survey's own as a start, `gradientPalette` spreads bands over a gradient (four are there).

Three palettes follow published lists: JWST NIRCam wide bands of the Cosmic Cliffs, JWST NIRCam narrow bands of the Carina jets (the colour keys printed on the NASA and STScI compass images), and the five bands of PHANGS-HST. Oxygen III and sulphur II filters are not registered, so the well known Hubble palette is missing.

Colours mix as light does, and a source as bright in every band is white. The palette becomes the mix of bands per channel that a few surveys already had, so nothing in the shaders changed. Unset, the mix is the survey's own.

Cost: bands cost rows in tables, not marches. A channel's four strongest bands keep a point spread of their own; those beyond share the strongest's. That is up to three more layers in the one march of all layers. Bound: `BAND_LAYERS` (3).

## 4. The camera's node graph as data

`engine/camera/graph/chain.ts`: `chainOf(obs)` reads the chain in force, `add`, `remove`, `connect`, `move` and `route` return a new chain with what is wrong with it in words, `faults` checks one, `lower` writes a sound chain back into the settings. Four stages can be put in and taken out: Artefacts, Dark matter, Numbers, Drawing. The last three can be ordered; the engine follows (`obs.overlays`).

The physical stages cannot be reordered: light passes the optics before the detector, and a wrong edge is refused with a reason. The interface still draws its old picture of the graph; it has to call this file to show more. No cost on the graphics card.

## 5. Shafts of light in the dust

The dust near a star-forming region was lit as if the same dust lay all the way between: no shadows. Now, for the brightest regions, the depth of the real dust is summed outwards from the region, clumps and all, in 64 x 64 directions and 24 radii, and the light in each cell of `region_froxel` is dimmed by that depth. Nothing is painted: where a clump stands in the way there is a shadow behind it, and between clumps the light goes further than before.

Switch: `obs.dustShafts`, the number of regions with shadows (0 to 32, off by default; 'Shafts of light in the dust' in Dust & gas). It also bounds the cost. A region's shadows fade in from the brightness of the first one left out, so none comes or goes at once. Unset, neither texture nor shader is made, and the cells and the march text are the old ones.

Cost at 3024 x 1890 with 16: once a scene and region 4356 directions of 46 samples (3.2 million samples for all), in rows cut to half the budget of a submission; a map of 13.4 MB; and 95 x 60 x 192 cells for the light (8.8 MB, once a camera) in place of 48 x 30 x 128 (1.5 MB). The march of the picture itself takes the same steps.

Hooks: `dust-volume.ts` (`setShafts`, the pass in `fillRegions`, keys), `engine/volume/host.ts` (`brightRegions`), `renderer.ts` (one line before the planes are sized), `types.ts`, `export.ts`, `ui/schema.ts`.

Weak points: only star-forming regions throw shadows, not older clusters or single field stars, whose light is in the smooth table. A direction is 3 degrees wide, so a shaft 500 pc out is no sharper than 30 pc. Light scattered twice is left out, as before. Shadows of named clouds (the Milky Way's) are missing, and the shadows stand still while the eddies move.

## 7. Zodiacal light round stars with dust

A record `dust: [{ star, level, pole, centre?, inner?, outer? }]` in a star system's scene gives any star the smooth cloud of Kelsall and others (1998), scaled by `level` (1 is the Sun's) and turned to `pole`. Each ray sums 24 steps of scattered light and heat towards the first body or the sky. The sky toward the ecliptic pole of the Sun's own cloud comes out at 23.3 mag per square arcsecond in V, and the fall with the angle from the Sun lies within a factor 0.7 to 1.45 of the measured table.

Switch: the record. Without one the body shader's text is the old one, line for line. Cost: 24 steps a pixel and star with a record (at most four), inside the picture of the star system only; one buffer of 2.4 KB. Bound: `ZODI_STEPS`.

Hooks: `engine/body/shaders/trace.wgsl` (marked lines), `engine/body/pass.ts`, `engine/body/frame.ts`, `engine/body/scene.ts`. Weak points: no asteroid bands, no ring of the Earth, no gap a planet clears; the cloud does not dim what lies behind it.

## 8. Young clusters keep their places

Heights of the gas were solved again from the emitted stars whenever thickness or warp changed, and that moved the draw of the places. Places are now drawn in the disc the galaxy was made with and carried to the edited one: same angle and radius, height by the ratio of the layers, turned with the warp. `placeThick` and `placeWarp` keep the disc of the draw and are stored with the scene; a new seed or preset draws anew.

Without such an edit nothing changes. No cost on the graphics card. Weak points: remnants are still drawn in the shown disc and can jump; galaxies placed in a merger do not keep their places yet.

## From the join (24 December 2026)

Part 1 is joined at 350165e85, nothing changed. The next parts can come one by one as they are ready; each is read by itself.
