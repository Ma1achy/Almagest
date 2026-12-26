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

- One octree. A region is a primitive on its nodes like the named clouds. Its constants sit in `vt_tables`; maps in one atlas (52 of 128 and 100 of 64 texels a side, by size on screen).
- Glow: J e^(-k d), d = distance inside the front, minus the wind hollow; closed-form integral per march step.
- **The map is read at 0.028 rad and no finer** (`HII_ANGLE`); all finer structure comes from the dust field where the gas is. A map holds one radius a direction, so its own fine detail can only be bumps on a ball or rays from the star. Read at 0.16 rad it gave plates, cells and contour waves (CPU pictures).
- **Shift of the front by a clump**: each of the field's bands adds ln(fine / coarse) x its own size (`dust_lag`, no more than the patch); half of that, in pc, holds the front back or lets it on (`hii_shift`; sqrt(n) crossing time, D). The glow also goes as field^0.4 (A), normalised by that power's measured mean. The wind's surface is folded by the stirring instead.
- **Neutral clumps inside the front**: gas much denser than the ionised gas at that distance stays dark, which gives lanes and globules in front of the light.
- **Open directions have no end surface**: their light thins out from 0.35 of the largest front radius outward and the rest goes to the diffuse gas. Cut at a radius they drew a visible ball.
- **Stirring** (D): eddies up to L = 0.4 R push the gas before the map is read, one tile, two octaves. Push 0.088 L^1.5 pc, but never more than 0.08 L in either octave (`STIR_MAX`). Without that cap the push folded 22-41 % of the volume over itself, so one front was drawn many times as evenly spaced ripples; with it 0.03 % (measured on the three regions).
- **Shear by eddy size** (D): an octave of the shared dust noise is drawn out by the disc's shear over its own turnover time, size^(2/3), not by one strain for all (`dust_eddy_frame`; twin `eddyFrame`). The full strain, ~1 at the Sun, is right for eddies of 350 pc only; applied to parsec eddies it made every region a bundle of parallel threads.
- **Light past the region's bounds** (`hii_shine`, in the light froxel, once a frame): star and line light on the wider dust as 1/r^2, dimmed by the region's wall in that direction (its map) and the mean dust on the way, tapered by (1 - r^2/R^2)^2. R is where the region's light falls to the mean of all regions' (68 to 700 pc, median 167; the factor 2 is A). The same light leaves the smooth light groups (`vt_smooth_left`), so it counts once. Averages along a cell are closed forms, so a small bright region neither flickers nor vanishes between cells. A small cloud out there does not shade its own far side.
- **Leaked photons** raise the diffuse layer near their region the same way, by openness of the map, capped at 20 times the layer (A); what the cap holds back stays in the wide layer (47 % of the leaked light falls within reach, 23 % of it shows as halo).
- **Dust outside every region keeps its fine walk**; before, any ray that met a region lost it and drew a smooth dome.
- Steps shorten near a front (to about a texel or 1.5 pixels); field detail finer than 0.35 of that step is not read there.
- Dust: gas inside the front is removed, the ionised gas keeps its dust, and the removed mass sits in the wall just outside.
- **Gas filling** falls with size: 0.03 (30 pc / R)^2, held between 0.01 and 0.3. Slope from 58 regions of NGC 6946 alone (Cedres+2013, arXiv:1302.1009, the authors' own GTC pictures, no survey table; M): dense gas is as dense in small regions as in wide ones, the exponent is -2.23 in the abstract and fit, -1.78 in the conclusions, and single regions scatter by ten times either way. Level from Kennicutt 1984 (0.01-0.1, recalled); [S II] densities alone would put it ten times lower at 30 pc. [O III]/Ha then: M16 0.38 (0.28 measured), M20 0.13 (0.21). Slits on bright spots, so no test of whole regions.
- **Own line ratios** (`lineMix`): each region's [O III] and [N II] come from the photoionisation grid at its own age, metals and ionisation parameter, less what its hottest living star cannot ionise; that star also sets how deep O++ reaches. Milky Way, quantiles 5/25/50/75/95: [O III]/Ha 0 / .04 / .12 / .29 / .60, [N II]/Ha .20 / .31 / .42 / .53 / .62.
- Colour: lines split in three groups (high-ion, hydrogen + continuum, low-ion) by share of photons left; each keeps its Byler+17 total through the display's own bands. No tints.
- Walls lit by their own cluster through the swept column and the gas beyond the front, normal grain scattering. The bright stars of a cluster are drawn one by one from its mass and age.
- **Dust in the ionised gas** dims the starlight on its way out (`crossed`). Its amount is the cloud's dust per hydrogen, unchanged. Check on region 02, half of whose light is scattered: equivalent width of H-beta 186 / 330 / 403 A over 0-0.3 / 0.3-0.6 / 0.6-1 R; Orion has 445 A (median) inside 1.6' and 190-350 A beyond (O'Dell & Harris 2010, arXiv:1008.1002, table 2). Measured dust there runs from normal (W3 A) to 5-10 times lower opacity (Orion, Salgado+2016, arXiv:1607.07811), so no single lower value is justified.
- Distance: map mips, then between 6 and 3 pixels of radius a Gaussian of the same light times the field's structure. The same clumping law (field^0.4) serves regions, far regions, the young layer and the diffuse layer. Its mean is 1 at any share of the field that is drawn: where the field fades or is left out, the layers glow at their mean (before, up to 1/.55 = 1.8 times too bright there, and brighter again by density^0.4 inside gathered clouds on the finest steps).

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

## 5a. The causes, in order (built on exp/nebulae-next; pictures not judged yet)

Conditions, then history, then the picture. Each step has its own parameter, and off gives the older result.

### Birth gas (`gatheredClouds`, `makers/galaxy/physics/gas/gather.ts`, `gather.wgsl`)

The birth clump and giant cloud of section 2 were smooth gas laid on top. A complex's cloud is now drawn together from the disc's own gas. Gas now at distance y from the birthplace came from x on the same line:

|x|^3 = |y|^3 + A |y|^2 (1 + (|y| / R)^8)^(-1/4) (1 - |y|^3 / L^3)^2, L^3 = 4 A R^2, density n(x) |dx/dy|. R is the cloud's radius.

- **Mass** is kept whatever the map holds, because the map of places is one to one. Measured: one cloud 0.9998 to 1.0000 (24 clouds); all 145 at once, up to 9 overlapping, 1.0009 +- 0.0027 on the smooth disc, 0.997 +- 0.005 with the dust map.
- **Column** (D): the virial theorem of a sphere held by its own weight and an outside pressure P, s^2 / R = pi G S / 5 + 4 P / (3 S), has least support at S = sqrt(20 P / (3 pi G)): 32 Msun/pc^2 at P/k = 1e4 K cm^-3, as P^0.5. Clouds under one pressure differ: log-normal, 0.28 dex (M31, 57 +- 40 with a median of 48 Msun/pc^2, arXiv 2403.19746, 0.25 dex; the Milky Way's bound clouds, mean 46.1 and median 37.1, Miville-Deschenes+2017, arXiv 1610.05918, table 2, 0.29 dex; M). Births are weighted by 1 / free-fall time, S^0.75 at one mass, so the middle for clouds with stars is 1.37 times higher (D). The mass stays, so a denser cloud is smaller. The trend with radius is the pressure's own. Not used: the mean of all CO clouds (28.6), most of which are not bound, and inner-Galaxy 13CO values (144 +- 20, Roman-Duval+2010), which cover only the inner parts of clouds.
- **Pressure** (D): each gas layer's density times its speed squared, from the disc's own hydrostatic layers, so it falls with height as the gas does. Range over our complexes (16 to 84 %): P/k 1.5e4 to 2.9e4, S 39 to 53. Measured clouds: median 42 (Heyer+2009, M), who hold it may be 2 to 3 times too low.
- **Density against size**, not tuned. Larson's clouds hold 460 Msun (r / pc)^1.9 inside radius r (as quoted by Kauffmann+2010, M), so 540, 252 and 118 H cm^-3 inside 5, 10 and 20 pc. Ours, by volume, 148 clouds, medians: 529, 195, 78, which is 0.98, 0.77 and 0.67 of it. An earlier table read "4 to 5 times too thin"; it had put a radius where Larson has a length, a factor of 2.
- **Which eddies are drawn in**: the map draws lengths along the radius out. With every eddy read at x, structure was 1.9 to 2.1 times as long along the radius as across it at all scales under a quarter of the radius (M, 40 clouds, light off): streaks like an explosion. Turbulence remakes an eddy in its own crossing time, so only eddies longer than about the distance to the birthplace come with the gas; smaller ones are read at y, blended over an octave (`Drawn`, `GamerHere`). The place of the blend, 1 times that distance, is A.

| Eddies of this length and more, over the radius | 1/16 | 1/8 | 1/4 | 1/2 |
|---|---|---|---|---|
| The disc, nothing gathered | 0.97 | 0.99 | 1.01 | 0.98 |
| Every eddy drawn in | 2.03 | 2.12 | 1.94 | 1.59 |
| Large ones only (now) | 0.98 | 1.04 | 1.14 | 1.15 |

- **Strength of the small eddies**: the disc's own at that width. Speeds inside a bound cloud go as (column x length)^0.5 and the column inside r is the same at every r, so width alone sets it (D). Not tested against clouds of different columns.
- **How far it stirs the disc**: outside the cloud is the place the gas left. Every part of it keeps at least half its gas (A), so L is at most 1.7 times the radius the gas came from: median 312 pc, 95 % under 1.1 kpc. The first form went on past R as if the cloud had no end; L was 600 pc in the median and up to 4.1 kpc, and moved gas 1 kpc away by another 1 kpc. The longest, 1.37 kpc, is what the disc demands: a cloud of 1.8e7 Msun at 3.5 kpc, where the gas has 9.4 Msun/pc^2, holds all the gas of a disc within 785 pc; it comes from 822. Over the 14 clouds above 5e6 Msun the gas comes from 1.09 times that least radius in the median (1.23 at 1 to 5e6, 1.39 below, where the cloud is thinner than the layer, so a ball must be wider than a disc), and L is 1.8 to 2.3 times it, which is the price of leaving half. Clouds go between 9 and 12 Myr.
- Clusters form only inside the bound cloud, by density^1.5.

### Eddies (`liveEddies`, `makers/galaxy/physics/nebular/stir.ts`, `hii_stir`)

How far the front is moved is the eddy's speed over the front's own. Eddies: s = s1 L^0.5 with s1^2 / 3 = 2 pi G S / 5 from the cloud's column (D; Heyer+2009 find s ~ S^0.5 L^0.5, M). Front: cII sqrt(nII / n0), equal pressures (D). At most as far as the region is old.

- **One bound is ours, not nature's**: no eddy moves gas further than L / 4, the rms path in a disc L / 2 across. Real gas is torn further and mixes; a displacement read from a stored pattern cannot follow that. Most large eddies sit at this bound, since turbulence there is as fast as the front, so the law does not tell regions apart at large scale. Only the eddies an eighth of that size differ, by up to 4 times from side to side.
- Points are carried along the flow in small steps and the result is stored once, for L / 4; a weaker eddy takes its share of that path in a straight line, 0.033 L rms from the true one at 1/8 (M). Folded volume at 1/4: 1 % (stored grid 64^3).
- Large eddies: strength from the region's age alone, since the gas's part of the law is at the bound. One read. Small ones: strength from the gas at the front that way, taken from the map read that is needed anyway; they move a point by less than half a map texel, so the map is not read twice. Read only near the front and when wider than a pixel. The most is 2 reads a front, the older version took 6.

### Which lines shine where

A region's totals in [O III], [N II] and [S II] come from the Byler+2017 grid at its own age, metals and U. Where in the region each shines follows the share s of the star's light that is left:

| Lines | Share | From |
|---|---|---|
| [O III], He I | O++ share X^2 / (1 + X^2), X from s and the gas's own density | hottest star's zone edge |
| [N II], [O II] | (1 - O++ share) / (1 + s / 0.15) | fit (D), 24 % rms |
| [S II], [O I] | 1 / (1 + s / 0.028) | fit (D), 36 % rms |

The fits are to our own one-dimensional balance of ionisation and heat (branch cloud/nebula-physics, `tables/zones.json`: stars of 32 to 45 kK, log U -2.1 and -2.5, 30 to 5000 cm^-3). They replace a rim of set strength and width that [N II] and [S II] shared.

The grid is for thin gas, and collisions put [S II] out first: in our balance [S II] / [N II] is 0.65, 0.54 and 0.18 at 30, 300 and 5000 cm^-3. The grid's [S II] is taken times 0.72 / (1 + n / 2100), with the region's own density (D).

**Where the sulphur excess came from.** M16 and M20, [S II] over H-alpha, 0.178 and 0.158 measured (Garcia-Rojas+2006, 3 x 8.5 arcsec, M):

| Possible cause | Finding |
|---|---|
| Aperture | Both slits lie 4 to 6 % of the radius from the middle, where a line of sight meets little rim: 0.56 of a whole ball's [S II], 0.4 of its [N II]. But M16's [N II] is then 4 times too weak, so its bright spot is a dense front seen face on, not a line through a ball. No correction made. |
| Star temperature | At equal U a 36 kK star gives 1.4 times the [S II] of a 45 kK one in our balance. Not the difference between M16 and M20 alone: M20's [N II] is 1.6 times too strong as well, so the rest of its excess is in how low its ionisation is taken. |
| Sulphur abundance | **The main cause.** The grid has 12 + log(S/H) = 7.21, M16 6.96, M20 6.88: 1.8 and 2.1 times too much. |
| Diffuse gas in front | Wrong sign: it adds [S II] to the measurement. |

With the mean measured sulphur, set in `nebula.ts` for every user of the grid: M16 0.15 for 0.18, M20 0.28 for 0.16. The [O III] of these regions is the next table's subject.

Where the [S II] curve misfits: near the star in thin gas (30 cm^-3, s over 0.5), where it puts 19 % of the line's light and our balance 5 to 11 %. Of all [S II] light 6 to 19 % is in the wrong place, most for hot stars in thin gas; the rim itself (s under 0.2) is within 10 % (32 and 36 kK), 24 % (40 kK) and 29 % (45 kK).

**[O III], two causes of its weakness.** The line itself is not scaled.

1. The grid was read at the wrong ionisation parameter. Its log U is that at the inner face of a shell, 1e19 cm from the star at 100 cm^-3 (Byler+2017, section 2, arXiv 1611.08305); ours was that at the edge of a filled region. They are now matched by the mean light per atom (`gridLogU`, D): 0.7 to 1.3 dex higher.
2. Dense gas cannot cool in its far-infrared lines, so it is warmer and 5007 is stronger (`denseO3`, D: fit to twelve of our own balances, rms 2.5 %, no nebula in the fit). The march uses its own local density.

Region means, before to after, and the slit's value: Orion 0.23 to 0.40 (1.34), NGC 3603 0.62 to 1.15 (1.88), M20 0.13 to 0.22 (0.21), M16 0.38 to 0.55 (0.28). **A slit must be compared with the slit's own part of a region, not with the region's mean.** Oxygen that is doubly ionised, density and temperature in the slits of Garcia-Rojas+2006 (arXiv astro-ph/0601595), with our oxygen (8.69 to 8.71) put through the usual temperature relation for this line (Izotov+2006, recalled; it gives back the measured lines from the measured ions within 8 %):

| Slit | O++ share | Te, K | [O III] / H-alpha, our oxygen | Measured |
|---|---|---|---|---|
| M16 | 0.19 | 7850 | 0.35 | 0.28 |
| M20 | 0.14 | 7980 | 0.28 | 0.21 |
| NGC 3603 | 0.90 | 9030 | 3.1 | 1.88 |

- M16's slit lies on gas of low ionisation; the region's mean says nothing about it.
- NGC 3603: the slit's oxygen is 8.46 if its temperature is even and 8.71 if it is not. Uneven temperature is likely the difference. It is not modelled, and no factor stands in for it.
- **Open:** for a star of 45 kK the grid gives 1.7 to 1.85 times the [O III] of our own balance at the same U. That balance is good to about 1.5 times by its own account, so it cannot say which is right.

### Hydrogen's colour

Line ratios of Storey & Hummer (1995), each line dimmed by itself, seen through the CIE curves; beside them what the renderer's bands and display make of the same light (M, `tools/studies/_neb_hue.ts` at 8000 K). Red : green : blue, linear.

| A_V in front | Eye | With the look's 2.5 times H-alpha | Drawn |
|---|---|---|---|
| 0.5 | 1 : 0.04 : 0.88 | 1 : -0.04 : 0.31 | 1 : 0.09 : 0.40 |
| 1 | 1 : 0.02 : 0.69 | 1 : -0.05 : 0.25 | 1 : 0.08 : 0.34 |
| 2 | 1 : -0.01 : 0.43 | 1 : -0.06 : 0.15 | 1 : 0.07 : 0.24 |

The crimson of the outskirts is hydrogen's own colour behind dust, for this look. The gain of 2.5 on H-alpha belongs to the look, as in published colour pictures (`cones.ts`); an eye would see the pinker 1 : 0.04 : 0.88.

### Where clusters stand (`starPlaces`, `settle` in `hii-clusters.ts`; pictures not judged)

By test: the finished galaxy holds, at each lone young cluster, the density it was placed in (`bornIn`), so no later height, field or neighbour changes it.

Clusters had stood in thin gas, often outside their own cloud. Four causes, all mended at the source:

1. **Another pattern.** The gas layer's height, which sets the size of the dust's eddies, was found from the disc's stars after the births. Clusters looked for dense gas in one pattern and the march drew another. The height now comes first, from 8192 of the disc's stars (within 0.3 % of all of them), in `procedural.ts`.
2. **Left behind.** The drift through the arm moved the stars and left their cloud at the birthplace, 70 to 190 pc away. Gas and stars go round together from birth on, `driftPerUnitTime` x age; only a cluster's own motion, for its own age, parts it from the cloud (`movedHr`, `freeMyr`). `ionisation.ts` measures the cover of a birth cloud by the same motion.
3. **Neighbours.** A cluster's place was chosen with its own cloud alone, and the next clouds then moved the gas. All clouds are gathered first. Of more than eight, those that change the gas least at the place give way, not those with the smallest pull.
4. **Too few places.** Dense gas fills about a hundredth of a cloud and 36 places were tried. All clusters of a cloud are now drawn from 4000 shared places, by n^1.5 (a constant share a free-fall time, Krumholz & McKee 2005, recalled), then walk 32 steps that keep that law. n is read over the size that holds the gas a cluster forms from: its stars over 0.15, at M = 2630 Msun (R / pc)^1.67 (Urquhart+2014, section 5.2, arXiv 1406.5078, M).

**No extra clump.** A clump gathered round each cluster was built and measured with these in place: median n x D 267 with it and 267 without, over 80 regions. It was a second cure for the same fault and is gone.

**The gas is moved, not made**: the maps do not know of the clouds, and each cloud only moves gas inside its own edge (1 to 2e-7 over all 129 clouds of the Milky Way preset, by sum over shells; the density factor is the map's Jacobian for overlapping clouds too, by test to 1e-4).

**Against measured regions, at equal ionising light.** Diameter (pc) and rms electron density (cm^-3), medians. Ours: 80 unpicked regions of the Milky Way preset, nothing fitted.

| Photons/s, 1e49 | Milky Way list, 26 (Binder & Povich 2018, arXiv 1808.00454) | Magellanic Clouds, 32 brightest (Lopez+2014, arXiv 1309.5421) | Ours |
|---|---|---|---|
| 1 to 3 | 16, 35 | 50, 4.8 | 75, 3.0 |
| 3 to 10 | 23, 35 | 91, 4.1 | 114, 3.3 |
| 10 to 50 | 50, 24 | 128, 4.5 | 83, 7.4 |

The two measured lists differ by 3 to 4 in size and 5 to 9 in density at the same light. The Milky Way one holds bright, compact, dusty regions; the Clouds are seen from outside, whole. M33 goes further: closed shells about 100 pc across have 0.3 to 0.7 cm^-3, filled ones 160 to 220 pc across 0.5 to 2.4 (Relano+2013, arXiv 1301.5917). So "older regions are 3 times too thin", an earlier reading here, compared all ages with a list of compact ones. Ours lie with the regions seen from outside. The Clouds' gas is poorer in metals, about half the Sun's in the Large and a fifth in the Small (recalled): less dust to take the light and hotter gas, so regions there are somewhat wider for the same light. OPEN: that list holds only the brightest; there is no complete list of Milky Way regions by size.

**Offset from the lane**: speed against the pattern x sin(pitch), 28 pc/Myr at 4 kpc, 20 at 6, 11 at 8. The median offset from the molecular ridge grows from about 50 pc under 2 Myr to about 240 at 4 to 6 Myr, but births scatter over 200 pc and more on either side. Vallee 2022 (arXiv 2203.05542, Milky Way arms) has young optical regions about 200 pc from the dust lane and a fit of 12.9 +- 1.1 Myr/kpc, 76 km/s across the arm. That is more than circular orbits give at this pitch (233 km/s x sin 12 deg = 48 with a pattern at rest), and the ages in it are assigned to kinds of object, not measured. So the direction and order agree, the speed does not, and nothing is tuned to it: his ages come from one galaxy and are given by kind.

**Scatter about the ridge** has two causes, both older than this work. `molecularSite` draws sites by the mass of H2, which includes gas between the arms, and `birthplace` draws dense places within 120 pc of the site. Masers of young massive stars in the Milky Way scatter about their arm by 336 + 36 (R / kpc - 8.15) pc, 1 sigma across it (Reid+2019, arXiv 1910.03357, M), quartiles +-227 pc. Ours have quartiles half as far apart as 420, 380 and 260 pc under 1, at 1 to 2 and at 2 to 3 Myr: 1.1 to 1.8 times that. Part is the measure: ours is the distance to the nearest H2 ridge at that radius, spurs included; theirs assigns each source to an arm. Nothing was changed for it.

### History (`regionHistory`, `FrontPast` in `front.ts`, `hb_past`)

Each step outward uses the light and the pressures of the time the front was there.

| Part | Law | Source |
|---|---|---|
| Past light | each cluster's own light at that time; clock starts with the oldest cluster | the cluster model, so it adds up to the same photons (2 %, by test) |
| Held back | eddies' pressure rho s^2 / 3 of the gas ahead, or the pressure outside, whichever is more | D |
| Momentum | thin shell, d(p^2) = 2 m r^2 P dr a steradian; pressure alone no faster than cII | D; matches Hosokawa & Inutsuka's law in even gas within 7 % |
| Venting | hot wind gas leaves at 300 km/s through the share of the sky that is open, from when each side opened | D; the temperature, 5e6 K, is A |
| Supernovae | stars drawn one by one from the mass function; each that has passed its lifetime gives 1.4e5 Msun km/s, once | Kim & Ostriker 2015 (recalled); a small cluster often has none |

Not in it yet: a stalled shell does not dissolve; stars over 25 Msun all explode; a cluster's light does not follow its own drawn stars, only their mean.

### Light of regions too small to tell apart (`regionSums` in `prims.ts`, `vt_sum_glow`; not run on a GPU)

A node of the octree is read at footprints from half its voxel up. Regions in one cell of that size share a pixel, so the node holds one record for them: hydrogen light, the other line groups and starlight summed, at their own centre, as wide as they are spread. The cut that picks the node for the dust picks the level of this light too; there is no second tree. A region stays whole in a node where its front or the gas drawn into its cloud could show.

- **Seats** (`regionScore`, `rowShares`): 4096 regions at a time have rows of their own (front map, halo, gathered cloud), those that show most from the eye over all galaxies: the root of a region's light times the area it covers. A faint region beside the camera so always has them. The share drawn from the rows goes from none at the score of the first region left out to all at 1.5 times it. It follows the eye, not a clock: nothing appears at once, nothing settles after a jump, and rows change hands only where a region is drawn as its summed light alone. Turning the view changes nothing. With 4096 regions or fewer, as in one Milky Way (1709), every region is whole and none of this runs. Choosing among 24,000 takes 5 ms of processor time on a busy machine, only while the eye moves (M). Past 32768 regions the faintest are light alone.
- **Same light at every cut**, by test: each of the four line groups and starlight to 1e-9 at five levels, with one galaxy and two. Bands are sums of those five, so every band keeps its light.
- **No step**, by test on the processor: at the footprint where the level changes, 3 % of the light moves within a pixel or so at 115 pc a pixel, 0.1 % at 29 pc and none at 7 pc; the largest change is 3 % of the brightest pixel.
- **Dust in front** is the march's own, met at the sum's centre.
- **Assumed**: a region with no map gives three quarters of its photons to its gas. Once a map has measured the share, its own row has that and the sums do not, so such a region can change a little as it merges.

### Written down for later: old holes from older clusters

`dust-field.wgsl` cuts old cavities from a random lattice. They should be the ends of this same history: every association older than about 10 Myr leaves a hole at its own place, sized by its supernovae and gas, filled again at the speed of the gas round it. The lists of associations are there. It moves the mean dust everywhere, so all calibration with it: its own step, with everything measured again after.

### For the remnants lane (exp/live-variety), at the merge

1. `remnant.ts:13` sets 45 % of remnants outside holes by hand and `remnants.ts:107` draws "in a hole" by chance. The disc has real holes; ask it.
2. `remnants.ts:187-208`: kinds of wind rings (.29, .39, .32), their line ratios, and the clumps' filling and slope (72) are typed in.
3. `remnants.ts:65` clamps the gas a blast meets to .03 to 30 cm^-3; gathered clouds are denser.

### Sizes against the Magellanic regions

Lopez+2014 take the circle that holds 90 % of the H-alpha, as we do, round the brightest regions, each with 1 to 8 catalogued clusters. Ours were measured one front at a time. Regions whose 90 % spheres touch, taken as one (`_neb_touch.ts`, old gas, medians in pc):

| Light, 1e49/s | One by one | Touching taken as one | Magellanic |
|---|---|---|---|
| 1-3 | 64 | 32 | 46 |
| 3-10 | 74 | 45 | 90 |
| 10-30 | 74 | 115 | 110 |
| over 30 | 80 | 140 | 172 |

The rise of size with light comes back. Ours then hold more clusters (median 12 in the last row). To be repeated with the gathered gas.

## 6. Where regions are born

By the galaxy's own H2 profile, each site standing for the same mass and forming stars in proportion. Milky Way, 391 regions: 14 % of them and 16 % of the ionising light lie beyond 9 kpc, with 20 % of the H2; 6 regions in the central kpc.

Distance from the nearest arm's ridge, half of them within (kpc), against Reid+2019 (Gaussian sigma 336 + 36 (R - 8.15) pc, M; x 0.674, D) and an even spread:

| R, kpc | 4-5 | 5-6 | 6-7 | 7-8 | 8-9 | 9-11 |
|---|---|---|---|---|---|---|
| Ours | .39 | .33 | .40 | .23 | .26 | .17 |
| Reid | .14 | .16 | .19 | .21 | .23 | .27 |
| Even | .37 | .45 | .53 | .61 | .69 | .82 |

Right from 7 kpc out; inside 7 kpc about twice too wide, at 4-5 kpc no arm at all. The gas maps of exp/full-spectrum change the bar and arms there, so measure again after them before tightening anything.

## 7. Arms

Molecular clouds within 1.2 kpc of an arm's shock used to be drawn onto its line almost completely, which made a 12 pc wide straight dark thread kiloparsecs long. They now keep 0.4 of their distance (`ARM_GATHER` 0.6), about 0.19 kpc rms; the arms of the Milky Way are about 0.2 kpc wide at the Sun (Reid+2014, M).

## 8. The census in place of the slots (design, not built)

About 11,500 regions (cloud/nebula-census) in place of the 391 that the fixed slots give. Numbers come from its second pass.

1. **One list, one octree.** A region hangs on the nodes whose footprint resolves it. A node coarser than that carries its regions' light and cloud mass in its own brick, in the channels the young layer already uses, so a far view walks no lists. Flux: a region gives (1 - w) to the brick and w to its prim, w a smoothstep of radius over the node's footprint (1 to 2 pixels), read from the same blend between levels as the dust, so nothing pops.
2. **Three sizes on screen:** above 6 pixels the front map; 1 to 6 the Gaussian of the same light and lines (built); below that the brick. The bricks hold the three line groups' shares, or far regions would lose their own hue.
3. **Smooth layer** keeps only clusters fainter than the census limit; `smoothUsed` and `usedQ` already split it.
4. **Near the camera** (3 kpc) members fainter than the limit come from the same draw in groups, as `pn-gpu.ts` does; one sort a move.

| | now | census |
|---|---|---|
| Table rows, 160 bytes a region | 0.66 MB reserved | 1.8 MB |
| Prims, 96 bytes on each node they touch (3 to 6 nodes, A) | under 0.4 MB | 3 to 7 MB; about a third with rule 1 |
| Line shares in bricks | none | 2 channels; 0 if packed beside the young light |
| Front maps | 58 MB, by size on screen | the same |
| Froxel list | 391 tests a block | 11,500 a block, 35 million a frame: about 1 ms (estimate), less if the list is by node |
| Draw of the population | 0.3 s | 0.4 to 3 s in the worker (census) |

Rule 1 is not optional: a node's word holds at most 4,095 prims and the root would hold all 11,500; `attachPrims` throws. Main risk: rule 1 needs a brick channel that the layered march also reads. That joint is shared with exp/full-spectrum.

## 9. One front for every lit shell (joint agreed, not built)

H II regions (this branch) and remnants, wind shells and planetary nebulae (`cloud/variety-2`, 5df7243f, read but not run here) already share the shape: ln R over an octahedral map, folded by the same stirring tile. They differ in the light. So the shape is shared and the light profile is a parameter; neither map replaces the other.

| Part | Here (`hii-march.wgsl`, `hii-build.wgsl`) | Remnants (`remnant-march.wgsl`, `remnant-build.wgsl`) | Joint form |
|---|---|---|---|
| Direction to map | `hii_oct` | `hii_oct` (already ours) | keep |
| Atlas read | `hii_level`, `hii_smooth` (two texels, exact loads) | `rm_level`, `rm_cubic` (one texel, filtered) | one atlas; a front owns 1 or 2 texels per direction |
| Front read | `hii_knot` -> `HiiKnot` (r, front, layer numbers) | `rm_knot` -> `RmKnot` (gap, r, light) | one read giving r, ln R, its lean and the variance lost to filtering; the rest is the profile's |
| Folds below the map | `hii_stir` moves the point; `hii_shift` by the dust's own clumps | radial wrinkles in `rm_knot` | the profile's choice: a shell in the clouds uses the clumps |
| Free step | `hii_limit` | in `rm_side` (`RM_LEAN`, `RM_STRIDE`) | gap over (c + lean sqrt(1 - c^2)), c the cosine between ray and radius; the lean read from the map, not a constant |
| Light of a piece | `hii_edge_mean`, `hii_volume`: filled volume, wind hollow, ionisation layers, wall | `rm_piece`, `rm_layer`: thin sheet | the parameter: a profile kind per region |
| Where the light goes | into the step (`hii_step`), which the dust reads | a list of glows per span (`rm_glow`) | open: a thick volume needs the step, a sheet is cheaper as a glow |
| CPU twin | `kinds/nebula/hii-map.ts` `sampleHii`, `walkHii` | `volume/remnant-map.ts` `sampleShell`, `walkShell` | one sampler, one walk, two profiles |

Order: the shared free step first, then the read, the atlas last. Not to be merged before the remnant code runs on this engine.

## 10. The stored sum of all regions (built, off: its picture is wrong)

**State.** Region reads per ray segment, live against stored, 480 x 300: inside the crowd (02a) 196.6 against 10.8 live and 20.3 stored, 6.3 times fewer; across the disc and from the Sun regions are hardly read (0.05), so nothing is saved. But walls and dust near the camera are missing from the stored picture and far clusters shine through, so part of the saving is gas not drawn. Switched off, with no memory held, until the pictures match.

The march now rebuilds every region it meets at every step: 1083 ms for one region filling 3024x1890 (measured, old merging), and the list of 12 a node drops 15% of the light inside the densest complex. So the sum over regions is stored once, on the tree's own nodes, and a step reads it once, however many regions overlap there.

**What a cell holds** (16 bytes; 8 is the goal). The sharp surfaces are not stored as light but as a distance, so they stay sharper than the cells:

| Channel | Meaning | Sum rule |
|---|---|---|
| S | pc to the nearest front, positive inside | the largest of the regions' own distances: joined cavities are one surface |
| G high, H, low | light per volume of each ion layer, edge factor taken out | plain sum; each region's own photons, its own normalisation |
| N, W | swept gas at the front and its thickness | N is chosen so that N e^(S/W) is the sum of the walls at the cell; inside a neighbour S > 0 and there is no wall |
| C | birth clumps and giant clouds, H per cm^3 | plain sum |
| F | starlight arriving, and its mean direction | sum of vectors |

- **Live per step:** the disc's own density (read anyway), its clumps folding the front (`hii_shift` moves S), neutral clumps inside, the edge factor. So the finest detail never depends on the cells. Line colours come from a row per node, weighted by light.
- **Walls eaten by neighbours** follow from S. One place differs from today: where a front passes through another region's cavity its edge is as soft as a cell. Test: 100 pairs and the densest complex, stored against live, walls and light by ray.
- **Places:** nodes of the dust's octree, 16^3 cells with one apron cell. A node holds a sum if a region that reaches it is wider than 6 px. No second tree.
- **Levels:** a cell is the coarser of 3 px and 1/24 of the mean front (1/48 for the one that fills the frame). A child is used only when it is complete, then fades in over the same footprint weight as the dust's own levels, so both levels are read during the change. S is filtered as a distance; G, N, C, F as means, so light is kept.
- **Making:** a cell runs today's per-region sum over the regions that reach its node, with no cap. It is made when a node enters the view, nearest first, and again only when the regions change. The parent stands in until then.
- **Sparse regions** can stay on the list with the smooth weight if they cost less there. To be measured, not assumed.

Counted for the 1,181 regions of the Milky Way (cells of 3 px, nodes in view only, `_neb_store.ts`):

| View | Regions over 6 px | Bricks at 1/12, 1/24 | MB at 16 bytes | Most regions in one brick | Cell-region sums, millions |
|---|---|---|---|---|---|
| Sun | 514 | 1133, 1745 | 106, 163 | 28 | 15, 19 |
| In the disc | 437 | 1400, 3013 | 131, 281 | 31 | 15, 27 |
| One filling the frame | 145 | 2416, 12718 | 225, 1187 | 16 | 24, 108 |
| 150 pc from the crowd | 164 | 1415, 5309 | 132, 495 | 17 | 14, 50 |
| Inside the crowd | 470 | 1989, 4727 | 186, 441 | 37 | 23, 51 |
| From outside | 19 | 25, 25 | 2, 2 | 6 | 0.05 |

So 1/12 is the affordable size for all, with 1/24 or finer kept for the one or two nearest, and cells of 8 bytes: about 100 MB. Whether 1/12 is enough is the first test, on the processor. Making everything in view costs 15 to 25 million sums. At 1 ms a frame that is a few dozen frames after a jump if a million cost about a ms (assumed, to be timed); in steady flight only the nodes that enter. The full rate must beat the fastest zoom, or parents show.

**Rays on top.** One ray for a block of pixels, with turns (cloud/object-speed-2, measured by its lane at 3024x1890): 22.7 ms becomes 5.1 at one per 8, 11.0 becomes 3.7; the fill pass is about 2 ms whatever the object. It needs a region at 10 to 20 ms first, which is this section's job.

**For the shells** (exp/inside-shells-land): they already keep the march's light and dimming for far distances, so regions there are inside the shells' copies and need no sum. They need from this read only: the regions' light and dust in one step like any other gas, the free-step bound (`hii_limit`, or here |S| over the same lean), and a scene number that changes when a region or a node does.

## 11. Known gaps

- **The dust pattern does not age.** With time running, stars and births follow the disc's rotation, but the pattern stands still in the galaxy's frame. Over long runs clusters drift off the dust they were born in, and no cloud disperses. Recorded, not fixed.
- In a merger the pattern travels and turns with its galaxy (`tests/unit/dust-moves-with-galaxy.test.ts`, on the CPU twin). Tidal stretching does not reach it: the tree keeps only each galaxy's rigid core.

Bow shocks round runaway stars, planetary nebulae, small grains (destroyed inside, bright in the skin), streaming skins. Everything here rests on Milky Way, M31, M33, LMC and SMC data only. Tools: `tools/nebular/craft` draws unpicked regions on the CPU as the shader does, except the line ratios per region.
