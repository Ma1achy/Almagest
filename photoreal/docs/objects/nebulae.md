# Nebulae round young clusters: design

Tags: **M** measured (literature), **D** derived, **A** assumed. Branch `exp/nebulae`.

## 1. Where the shapes come from

| Form | Source |
|---|---|
| Ragged walls, broken bowls, bays, scalloped edges, most pillars, dark globules in front | **Emergent**: the ionisation front pushed through the scene's own GAMER dust field. No noise added |
| Close overlapping regions, sheets, cometary clouds | **Emergent** from cluster placement in the same field |
| Extra pillars, globules and lanes, few | **Designed** (crafted-gas.md). A setting, `craftedGas`, off by default: close up they still look stuck on |
| Planetary nebulae (rings, two lobes, jets), Crab-like cage, rippled remnants, bow shocks | **Designed** generators writing the same front map and shell profile from seeded, measured parameter ranges. Later |

## 2. Star formation at the source (built)

- A slot keeps its place in the H2 map, so SFR per area, arms and radial profile stay. Inside 120 pc (A) its birth clump is drawn with probability n^1.5, constant efficiency per free-fall time (M law), n = mean gas x the march's own field, in three scales 16, 5, 1.5 pc.
- Stars stay with their clump, then leave between 3 and 14 Myr (M33 cloud life 14 Myr, M). Embedded clusters exist; the old rule hid everything under 2 Myr.
- A complex splits into M^-2 clusters (M), each on a local clump. Cluster mass / cloud mass = 14 Myr / depletion time (D).

Field value at the clusters (mean of the whole field = 1; percentiles 10/25/50/75/90, 2 pc footprint):

| Age | Before, Milky Way | After, Milky Way | Before, spiral | After, spiral |
|---|---|---|---|---|
| 0-2 Myr | .013 / .035 / .15 / .45 / 1.7 (young clusters over 1e49) | 3.8 / 6.4 / **12** / 15 / 19 | .013 / .039 / .17 / .77 / 3.8 (young clusters over 1e49) | 4.1 / 9.3 / **12** / 17 / 19 |
| 2-5 | | .11 / 1.2 / **6.4** / 12 / 17 | | .1 / .95 / **6.9** / 13 / 17 |
| 5-10 | | median .25 | | median .18 |
| over 20 | | median .14 | | median .15 |

**Gap found:** even the peaks reach only 10-80 cm^-3; birth clouds have 100-3000 (M). Two smooth Gaussian masses are added: a birth clump for each region, a giant cloud (100 cm^-3, 0.05 of its mass in stars) for each complex: n = field x (mean + peaks). They add mass, never structure. The same mass is taken out of the disc's dense molecular clouds within 0.6 kpc in radius (`prepareGasMaps`), as named clouds do; closure 0.99-1.00 (Milky Way, spiral, barred). From afar a complex is one dust column of the same mass.

## 3. Front map (built on the GPU; `front.ts` is the CPU twin)

Per direction: front radius R where int sqrt(n/n_II) dr / c = age (a wall), or where thin gas has used the photons, else **open** (outflow, no wall drawn, the rest leaks). Stored per texel: ln R, its lost variance, glow depth, light used, wind hollow, swept column, wall width, open/closed. Neighbouring directions share over 1.1 texels (scattered light and the front's own pressure round off narrow shadows); R is held softly under 2.6 mean radii.

| Check | Model | Measured |
|---|---|---|
| Density x diameter, median of the first 100 | 432 | 630 cm^-3 pc |
| Mean radius, 5/25/50/75/95 % of the first 100 | 5 / 12 / 28 / 59 / 136 pc | median about 24 pc (ten LAMOST regions) |
| Light leaving, ages 0-1 / 1-2 / 2-3 / 3-5 / 5-8 Myr, by light | 16 / 16 / 31 / 55 / 61 % | 50-90 % after 1 Myr: **still too closed when young** |
| Thick / blister / thin regions of 100 | 34 / 39 / 27 | LMC 60 / 18 / 22, SMC 62 / 19 / 14 (Pellegrini+2012): **too many half-open ones** |

The map looks out to max(8 clump sigmas, 2.5 cloud radii, 30 pc, 5 even-gas radii).

**One complex, one front:** clusters of a complex whose Spitzer radii overlap (distance < 2 x their sum, A) become one region lit by all their stars; the stars stay where they are. Milky Way 308 regions, spiral 266, barred 216; the largest takes in 172 clusters. More than 12 regions on one ray cannot be drawn, and fronts summed through each other looked combed.

## 4. In the march

- One octree. A region is a primitive on its nodes like the named clouds. Its constants sit in `vt_tables`; maps in one atlas (2 of 512, 10 of 256, 40 of 128, 100 of 64 texels a side, by size on screen).
- Glow: J e^(-k d), d = distance inside the front, minus the wind hollow; closed-form integral per march step.
- **The map is read at 0.028 rad and no finer** (`HII_ANGLE`); all finer structure comes from the dust field where the gas is. A map holds one radius a direction, so its own fine detail can only be bumps on a ball or rays from the star. Read at 0.16 rad it gave plates, cells and contour waves (CPU pictures).
- **Shift of the front by a clump**: each of the field's bands adds ln(fine / coarse) x its own size (`dust_lag`, no more than the patch); half of that, in pc, holds the front back or lets it on (`hii_shift`; sqrt(n) crossing time, D). The glow also goes as field^0.4 (A), normalised by that power's measured mean. The wind's surface is folded by the stirring instead.
- **Neutral clumps inside the front**: gas much denser than the ionised gas at that distance stays dark, which gives lanes and globules in front of the light.
- **Open directions have no end surface**: their light thins out from 0.35 of the largest front radius outward and the rest goes to the diffuse gas. Cut at a radius they drew a visible ball.
- **Stirring** (D): eddies up to 0.4 R push the gas 0.088 L^1.5 pc before the map is read, one tile, two octaves.
- Steps shorten near a front (to about a texel or 1.5 pixels); field detail finer than 0.35 of that step is not read there.
- Dust: gas inside the front is removed, the ionised gas keeps its dust, and the removed mass sits in the wall just outside.
- **Own line ratios** (`lineMix`): each region's [O III] and [N II] come from the photoionisation grid at its own age, metals and ionisation parameter, less what its hottest living star cannot ionise; that star also sets how deep O++ reaches. Milky Way, quantiles 5/25/50/75/95: [O III]/Ha 0 / .04 / .12 / .29 / .60, [N II]/Ha .20 / .31 / .42 / .53 / .62.
- Colour: lines split in three groups (high-ion, hydrogen + continuum, low-ion) by share of photons left; each keeps its Byler+17 total through the display's own bands. No tints.
- Walls lit by their own cluster through the swept column and the gas beyond the front, normal grain scattering. The bright stars of a cluster are drawn one by one from its mass and age.
- Distance: map mips, then between 6 and 3 pixels of radius a Gaussian of the same light times the field's structure. The same clumping law (field^0.4) serves regions, far regions, the young layer and the diffuse layer.

## 5. One ionised gas: light counted once

| Light | Where it goes |
|---|---|
| Photons a region turns into lines | the region |
| Photons that leak from it | the diffuse layer, put in at that cluster |
| Clusters too faint for a region (18-29 % of the light) | smooth young layer, following the dense gas (x field) |
| Diffuse layer | source spread sideways by the flux through a plane 1 kpc up (`digKernel`, from exp/full-spectrum db01ac13 without its 21 cm line); light x field^0.4, normalised |

(The shares below were measured before the last refit of the leak.) Total stays with the star formation rate. Ledger photons/s over the rate: 1.00 (Milky Way), 0.99, 0.99. Diffuse share: Milky Way 0.60 (was a fixed 0.50 and 16 % too much light in all), spiral 0.53, barred 0.52 (were 0.20); measured about 0.4-0.5, so **a little high**: light that dust inside a dense region absorbs is wrongly kept and sent to the diffuse layer. Of that layer 28 / 32 / 23 % enters at the leaking clusters, the rest follows the star-forming map.

The share kept and leaked in the ledger is a fit by age and brightness to 100 CPU maps, 1 % on the total, 0.36 (ln) for one region. The layer's source grid has cells of about 0.8 kpc at 8 kpc, so the fall-off within a few hundred parsec of a cluster is **not** resolved.

Interface with `exp/full-spectrum`: their "local lights" should be `ctx.hii` (position, mass, age, ionising light, metallicity). The wall term here is scattering only; their term owns dust heating.

## 6. Arms

Molecular clouds within 1.2 kpc of an arm's shock used to be drawn onto its line almost completely, which made a 12 pc wide straight dark thread kiloparsecs long. They now keep 0.4 of their distance (`ARM_GATHER` 0.6), about 0.19 kpc rms; the arms of the Milky Way are about 0.2 kpc wide at the Sun (Reid+2014, M).

## 7. Known gaps

- **The dust pattern does not age.** With time running, stars and births follow the disc's rotation, but the pattern stands still in the galaxy's frame. Over long runs clusters drift off the dust they were born in, and no cloud disperses. Recorded, not fixed.
- The pattern is read at absolute height in the galaxy, not height above the warped midplane, so moving the warp slider moves the disc through it. Being fixed on exp/full-spectrum.
- In a merger the pattern travels and turns with its galaxy (`tests/unit/dust-moves-with-galaxy.test.ts`, on the CPU twin). Tidal stretching does not reach it: the tree keeps only each galaxy's rigid core.

Bow shocks round runaway stars, planetary nebulae, small grains (destroyed inside, bright in the skin), streaming skins. Everything here rests on Milky Way, M31, M33, LMC and SMC data only. Tools: `tools/nebular/craft` draws unpicked regions on the CPU as the shader does, except the line ratios per region.
