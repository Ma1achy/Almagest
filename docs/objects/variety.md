# Variety: do remnants, wind bubbles and planetary nebulae look as different as real ones?

23 Dec 2026. Follows `dying-stars.md`, `remnants.md`, `planetary-nebulae.md`.
Tags: **R** read in full by an earlier job (see `dying-stars.md`), **ABS** only an abstract or a search extract was open to this job, **M** measured here, **A** assumed, **P** from memory.
arXiv and most journal hosts are closed to this machine, so every new source below is ABS. Nothing here was fitted to a held-out galaxy.

## 1. What the first hundred showed

Drawn from the two parent branches, seeds in order, none picked (`before-*.png`).

- **Remnants.** Patches on one round shell. About half show the same circle, whole or in pieces. The pieces differ, but only by chance: a random share of the sphere was told to shine. Broad green or red smears where the shell faces us; two smooth pink balls (12, 80).
- **Wind bubbles.** The strongest house style: a blotchy oval with the same strand pattern, brighter at both ends of its axis every time.
- **Planetary nebulae.** Bipolar and multipolar ones are varied. The round and elliptical half is one coin: a filled disc, one rim, a scalloped red edge.
- **Four real errors** found while measuring:
  1. *Straight cut edges and stair-steps.* Each step of the front looked for neighbouring wavelets only 3 texels away, while a fast direction needs 10 or more. Bulges were cut off along the map's rows.
  2. *Bands and blocks up close.* A ray gets a fixed number of steps on each side of a shell. On a deep shell the last ones were stretched and jumped across the sheet, leaving one flat patch for each step.
  3. *Type Ia remnants were missing.* Their number was divided by 1000 too much: one or two in the whole galaxy.
  4. *Neon green [O III].* The three filters standing for a colour camera leave a gap at 480-500 nm, so the line fell in green alone.

## 2. What shapes them now

Every cause is physical and drawn from the object's own seed. No knob sets a shape. Code: `makers/galaxy/physics/nebular/surroundings.ts`, its twin in `remnant-build.wgsl` (a unit test runs the shader's own functions against it), and the draws in `volume/remnants.ts`.

**One change does most of the work:** each direction now has its own speed, density and swept column. Whether it shines, and in which line, follows from the cooling law. Before, each object drew a random share of its shell to shine.

| Cause | How it acts | How often | Basis |
|---|---|---|---|
| The star's mass | from the age of its cluster; sets the ejecta, the wind's hole, whether a pulsar is left | all core collapses | derived |
| Density slope | gas thins by e over 35 pc (Ia 60), scatter 1.8 | all | A |
| Hit on a dense cloud | cloud 12 pc, about 120 per cm3, stops one side | 15 % touch one (M) | OH masers in 10-15 % of remnants ABS |
| Hole blown by the star's wind | radius 1.22 M - 9.2 pc (one to two times), 12-90 times thinner inside, dense wall, star off centre, drawn out along the field | all stars above 9 Msun | relation P; boxy remnants from such holes ABS (2206.14495) |
| Runaway star | long tube behind it, star at its head | 20 % | A |
| Older remnant next door | its real place, wall and hole, from the same group | 31 % (M) | follows from the clusters |
| Blowout from the disc | the layer's own fall-off | 40 % thin by e within their radius (M) | derived |
| Lopsided blast, jets | energy per direction; forgotten as swept gas outweighs ejecta | all; jets 8 % of core collapses | A; core collapse more lopsided than Ia ABS (0910.3208) |
| Pulsar's kick | two speeds, 42 % slow; moves the pulsar nebula, later a small bow | pulsars | ABS (Igoshev 2020); fast speed P |
| Runaway wind star | Wilkin's bow instead of a bubble | 11 % of the bubbles (M) | 5-24 % of runaways show bows ABS (1504.04264 and a later O-star study) |

Planetary nebulae gained: a one-sided wind; a ring thrown off by a partner; ram pressure that dents the front, brightens it and draws out a tail; thin clean shells swept by a steady wind; single jets without a partner.

**A front cannot lean over further than 55 degrees** (`RB_STEEP`). A map with one radius per direction cannot fold round behind a cloud; the hot inside closing in from the sides does the same job. Without the limit, radial curtains and spikes showed.

## 3. Ours against the published numbers

Ours: the whole Milky Way scene (1212 remnants, 318 bubbles) or the hundred drawn. "Bright" means log L(H-alpha) above 34.8, the M31 survey's faintest.

| Quantity | Published | Ours before | Ours now | Verdict |
|---|---|---|---|---|
| **Remnants:** peak of the sizes, bright | 48 pc M31, 45 M33 R; LMC mean 39 ABS; SMC mean 42.6, scatter 15.8 ABS | 52 pc | 44 pc | matched |
| Median size, bright | near the peak | 67 pc | 64 pc | too wide: too many large thin ones |
| Slope of N(<D), 17-50 pc | 2.53 M31, 2.38 M33 R | 3.3 | 3.2 | too steep |
| log L(H-alpha), 5-95 % | 34.8-37.2 M31 R | 34.3-36.0 | 33.6-36.1 | too narrow at the bright end |
| Type Ia share | 23 % M31, 15 % M33 R | 0.1 % | 14 % | matched |
| Touching a dense cloud | 10-15 % with masers ABS | none | 15 % | matched; masers miss some |
| [O III]/H-beta, whole objects | 0.15-40 from place to place in the Cygnus Loop ABS | 0-5, half at 5.0 exactly | 0.1-5, median 2.1 | too narrow: no unfinished shocks above 10 |
| Ovality under 5 % | 27 % of 59 in the LMC ABS | 16 % | 6 % | too few round ones. Theirs are radio and X-ray outlines, ours is H-alpha light |
| Axis ratio, 5/50/95 % | - | 0.43 / 0.81 / 0.97 | 0.54 / 0.80 / 0.95 | no data |
| Light's centre off the outline's centre, over R | - | 0.22 | 0.16 | no data |
| P2/P0, P3/P0 (x 1e-7), median | tables closed; larger remnants longer and more lopsided ABS (96 in radio) | 241, 24 | 466, 36 | no data |
| Ia rounder than core collapse | yes in X-rays, no difference in radio ABS | - | built in (0.18 against 0.55) | no data for optical light |
| Filling, light in the outer quarter | - | 0.31, 0.48 | 0.39, 0.48 | no data |
| Thread width over R | Cygnus Loop strands 0.004-0.007 pc in 18 pc: 0.0003 R | 0.035 | 0.037 | too wide: two pixels at this picture size |
| Shell, composite, filled | 79-80, 12, 3 % R | - | - | no data: a radio scheme |
| **Wind bubbles:** mean size | 12 pc Milky Way, 19 M33 R | 11.8 pc | 11.2 pc | matched |
| Clean, broken, mixed | 29, 39, 32 % R | the same | the same | matched by input |
| Bows | 5-24 % of runaways ABS | none | 11 % of bubbles | plausible, not the same base |
| **Planetary nebulae:** round, elliptical, bipolar | 17, 37, 24 % R (2 kpc); 26, 61, 13 % ABS (255 northern) | 19, 41, 26 % (14 multipolar) | the same | matched |
| Radii | even to 0.9 pc for a complete sample R | even | even | matched |
| Shaped by the gas they move through | about 20 % ABS | 1 % strongly (push above 0.5 in our units) | 21 % strongly | matched in number; few look like bows yet |
| Haloes | 60 % of well-imaged ones, 1/1000 as bright ABS | all, 0.035 of the density | the same | matched in brightness, too many |
| Axis ratio, 5/50/95 % | - | 0.42 / 0.81 / 0.97 | 0.43 / 0.80 / 0.96 | no data |
| Light's centre off the outline's centre, over R | - | 0.045 | 0.086 | no data |
| [O III]/H-alpha median | - | 1.6 | 1.5 | no data |

"Alike" is my own measure: the mean best match of every pair, over turns and mirrors, 1 being identical (`tools/variety/measure.py`).

| Mean match of all pairs | Before | Now |
|---|---|---|
| Remnants | 0.59 | 0.61 |
| Wind bubbles | 0.79 | 0.74 |
| Planetary nebulae | 0.86 | 0.84 |

So by this number the remnants did not become more varied: random patches are cheap variety. The bubbles and nebulae did, a little. The outlines say more: bubbles now range from 0.32 to 0.96 in roundness (5-95 %), where they were all 0.80 to 0.98.

## 4. The known faults

| Fault | State |
|---|---|
| Remnants are round shells with threads | mostly fixed: outlines now follow clouds, holes, slopes and neighbours; a fifth are still near-round balls of threads |
| Straight cut edges, stair-steps | fixed, but for faint ribs on the steepest walls. A ray that steps across the front now closes in on the crossing; the front runs on its own 128 x 128 grid with an 11 x 11 search that holds the fastest wavelet, and is read with a cubic spline |
| Type Ia facing us is a smooth red ball | fixed: a camera's exposure no longer lifts the face to the rim's level; the face has creases; young shells are patchy where the gas ahead is neutral |
| [O III] neon green | fixed for the colour-camera preset: its blue layer now reaches past 500 nm. Survey presets keep their measured filters, so [O III] stays green there, as it does in the real data |
| Nothing glows | pictures use true linear light, wide glare and a film curve (`tools/variety/develop.py`). `cloud/glow` had not been pushed |

## 5. Cost

One object is still one entry in the octree and its light still joins the one march. Nothing new is bound; the job's uniform block grew from 112 to 256 bytes, which was already its spacing.

| | Before | Now |
|---|---|---|
| Gas reads to build a 512 map | 4.7 million | 1.2 million |
| Gas reads to build a 256 map | 0.8 million | 1.2 million |
| Wavelet tests, 512 map / 256 map | 925 / 154 million | 143 / 143 million |
| Work buffer at 512 (shared, one for all) | 6.7 MB | 5.7 MB |
| Map per object, 512 / 256 / 128 | 3.1 MB / 0.8 MB / 0.2 MB | the same |
| Atlas for all shells | 24 MB | the same |
| Places looked at per ray, both sides (CPU twin) | 15-22 mean | 18-29 mean |
| Map reads per ray (CPU twin) | 30-48 mean, 155 most | 35-64 mean, 192 most |
| Planetary nebula, per ray | 8-120 reads | the same |

The extra reads pay for the steeper fronts (steps of 0.45 of the gap instead of 0.6) and for closing in on a crossing (up to 5 places, only up close). These are counts. No graphics card was here, so no frame time was measured.

**Light kept** (light drawn over light of the law): 0.998-1.009 in the CPU twin at 4-150 px across the radius. 0.96-1.03, median 1.000, in the renderer's own shaders over the 200 remnants and bubbles drawn, and 0.98-1.01 for the 18 drawn at 1200 px.

## 6. What we must build

| Piece | Have | Missing | Cost | Needs |
|---|---|---|---|---|
| Folding round a cloud | one radius per direction | a second sheet for the part behind it | one more map | - |
| X-ray, radio and dust layers | total light laws | emission per direction for each band | same map, more channels | line tables |
| Superbubble walls | explosions inside old holes light nothing | the wall lit when the blast arrives | one shell per cluster | cavities of `cloud/nebulae` |
| Globules, thin jets, dust in planetary nebulae | CPU model only | a finer map or a tile | - | - |
| Fast knots ahead of young remnants | the old CPU model | points on the shell | about 100 points | - |

Build order: superbubble walls, the second sheet, then the bands.

## 7. Weakest points

- **Measured variety did not grow for remnants**, only its causes changed.
- **New house styles.** Bows are all one bow (Wilkin's surface has one shape). About one remnant in ten shows radial feathers where a front runs into thin gas. Round and elliptical nebulae: a third are still one bright coin.
- Bubbles keep one fine texture over the whole face, and their bows end where the map does.
- Most shares marked A are guesses, and the published tables that could test shapes were closed.
- The nets inside pulsar nebulae are still one pattern at different sizes.
- Planetary nebulae small on the screen lose or gain up to 7 % of a line's light in their map at 24 pixels across, 3 % at 60; it was 2 % before, because shells are thinner now.
- Pictures show no dust in front except an average reddening.
- The whole renderer, with both parent branches merged, was run once in software: the Milky Way from inside, 128 x 128, no graphics errors, all values finite. No remnant was near enough to be seen in it, so close-ups come only from the shells' own shaders drawn alone. No graphics card was tried.
- Seven tests fail on both parent branches and here (stored hashes of the galaxy's splats: `abi-v2`, `galaxy-scene`, `ism-continuity`). They were not touched.

## 8. Sources new to this note

All ABS: Lopez 2009 (0910.3208); Lopez & Fesen review (1804.00024); Stafford 2019 (1808.08234); Ranasinghe & Leahy 2019 (1909.11803); Bozzetto 2017 (1703.02676); Filipovic & Bozzetto 2016 (1604.01458); Lee & Lee 2014 (1403.4335); Long 2018 (1801.10215); LAMOST Cygnus Loop (2004.09030); Hewitt & Yusef-Zadeh 2009 (0902.1386) and Brogan 2013 through 1406.4364; Meyer 2022 (2206.14495); Verbunt 2017 (1708.08281); Igoshev 2020 (2002.01367); Peri 2012, 2015 (1109.3689, 1504.04264); Toala 2015 (1503.06878); SITELLE M33 rings (2403.12754); Manchado 2000 (astro-ph/0002073); Sabin 2014 (1407.0109); Wareing 2007 (0709.2848); Corradi 2003, 2004; HST Magellanic nebulae (astro-ph/0608300).

**Downloads to ask for:** the power-ratio tables of Lopez 2011 and Stafford 2019; the M33 spectra (VizieR J/ApJ/855/140); the M31 table (J/ApJ/786/130); the Bozzetto 2017 table with both axes. Each is small. All need arXiv or VizieR opened in the network settings.
