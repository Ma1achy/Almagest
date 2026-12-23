# Variety: do remnants, wind bubbles and planetary nebulae look as different as real ones?

23 Dec 2026. Follows `dying-stars.md`, `remnants.md`, `planetary-nebulae.md`.
Tags: **R** read in full by an earlier job (see `dying-stars.md`), **ABS** only an abstract or a search extract was open to this job, **M** measured here, **A** assumed, **P** from memory.
arXiv and most journal hosts are closed to this machine, so every new source below is ABS. Nothing here was fitted to a held-out galaxy.

## 1. What the first hundred showed

Drawn from the two parent branches, seeds in order, none picked (`before-*.png`).

- **Remnants.** Nearly all are one round shell with threads, seen at one size in one light. Broad green or red smears where the shell faces us. Six in ten could be swapped without anyone noticing.
- **Wind bubbles.** The strongest house style: a blotchy oval with the same strand pattern, brighter at both ends of its axis every time.
- **Planetary nebulae.** Bipolar and multipolar ones are varied. The round and elliptical half is one coin: a filled disc, one rim, a scalloped red edge.
- **Three real errors** found while measuring:
  1. *Straight cut edges and stair-steps.* Each step of the front looked for neighbouring wavelets only 3 texels away, while a fast direction needs 10 or more. Bulges were cut off along the map's rows.
  2. *Type Ia remnants were missing.* Their number was divided by 1000 too much: one or two in the whole galaxy.
  3. *Neon green [O III].* The three filters standing for a colour camera leave a gap at 480-500 nm, so the line fell in green alone.

## 2. What shapes them now

Every cause is physical and drawn from the object's own seed. No knob sets a shape. Code: `physics/nebular/surroundings.ts`, its twin in `remnant-build.wgsl` (a unit test runs the shader's own functions against it), and the draws in `volume/remnants.ts`.

**One change does most of the work:** each direction now has its own speed, density and swept column. Whether it shines, and in which line, follows from the cooling law. Before, a random share of the shell was told to shine.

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

@@TABLE@@

"Alike" is my own measure: the mean best match of every pair, over turns and mirrors, 1 being identical (`tools/variety/measure.py`).

@@ALIKE@@

## 4. The known faults

| Fault | State |
|---|---|
| Remnants are round shells with threads | fixed in most; see the worst twelve |
| Straight cut edges, stair-steps | fixed: the front runs on its own 128 x 128 grid with an 11 x 11 search that holds the fastest wavelet, and is read with a cubic spline |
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
| Places looked at per ray, both sides (CPU twin) | 15-22 mean | 18-27 mean, 48 at most |
| Map reads per ray (CPU twin) | 30-48 mean, 155 most | 35-57 mean, 186 most |
| Planetary nebula, per ray | 8-120 reads | the same |

The extra reads pay for the steeper fronts (steps of 0.45 of the gap instead of 0.6). These are counts. No graphics card was here, so no frame time was measured.

## 6. What we must build

| Piece | Have | Missing | Cost | Needs |
|---|---|---|---|---|
| Folding round a cloud | one radius per direction | a second sheet for the part behind it | one more map | - |
| X-ray, radio and dust layers | total light laws | emission per direction for each band | same map, more channels | line tables |
| Superbubble walls | explosions inside old holes light nothing | the wall lit when the blast arrives | one shell per cluster | cavities of `cloud/nebulae` |
| Globules, thin jets, dust in planetary nebulae | CPU model only | a finer map or a tile | - | - |
| Fast knots ahead of young remnants | the old CPU model | points on the shell | about 100 points | - |

Build order: superbubble walls, the second sheet, then the bands.

@@WEAK@@

## 8. Sources new to this note

All ABS: Lopez 2009 (0910.3208); Lopez & Fesen review (1804.00024); Stafford 2019 (1808.08234); Ranasinghe & Leahy 2019 (1909.11803); Bozzetto 2017 (1703.02676); Filipovic & Bozzetto 2016 (1604.01458); Lee & Lee 2014 (1403.4335); Long 2018 (1801.10215); LAMOST Cygnus Loop (2004.09030); Hewitt & Yusef-Zadeh 2009 (0902.1386) and Brogan 2013 through 1406.4364; Meyer 2022 (2206.14495); Verbunt 2017 (1708.08281); Igoshev 2020 (2002.01367); Peri 2012, 2015 (1109.3689, 1504.04264); Toala 2015 (1503.06878); SITELLE M33 rings (2403.12754); Manchado 2000 (astro-ph/0002073); Sabin 2014 (1407.0109); Wareing 2007 (0709.2848); Corradi 2003, 2004; HST Magellanic nebulae (astro-ph/0608300).

**Downloads to ask for:** the power-ratio tables of Lopez 2011 and Stafford 2019; the M33 spectra (VizieR J/ApJ/855/140); the M31 table (J/ApJ/786/130); the Bozzetto 2017 table with both axes. Each is small. All need arXiv or VizieR opened in the network settings.
