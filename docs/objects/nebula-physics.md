# Nebula physics: independent check

23 Dec 2026. Tags: **READ** full text; **ABSTRACT** abstract or a search tool's extract of the page, not opened by us; **SECONDHAND**; **DERIVED** our runs, tables or arithmetic; **PRIOR** memory, unchecked. *by eye* = chosen for looks, nothing behind it.

**Nothing here is READ.** arXiv, ADS and the journals are closed to this machine (network rule), so published numbers are ABSTRACT at best, and some extracts may be wrong. "READ by the first notes" points to `dying-stars.md`. Our own runs carry most of the weight; section 5 says where they fail.

Branches checked: remnants b958b242, planetary cba02c50, pillars 8a14839b and 25abfdd2, nebula-shapes dc7158cc, nebulae bb115620. Code, tables, tests: `photoreal/tools/objects/nebula-physics/`. Pictures: branch `cloud/nebula-physics-images`.

## 1. Corrections, most important first

| # | What is wrong | Where | How far off | Do this (all in `ref/`, tested) |
|---|---|---|---|---|
| 1 | **Pulsar nebula threads lie on the skin.** Each direction has one radius, and several unrelated nets are laid over each other. Near the edge they run round the rim | remnants: `remnant-build.wgsl:285-309`, `remnant.cpp:172-187` | Direction measure (+1 outward, -1 round the rim): theirs -0.61 to -0.79, our 3D runs +0.38 to +0.92. Tips hang 7 % of the radius; runs give 30-35 % | `net.py`: one set of cells, small cells inside big ones, walls hanging inward, dense fingers at the joints. Needs gas at several radii per direction: 7 numbers per direction and a formula in radius |
| 2 | **Cooled remnants shine on the wrong side.** The densest directions are always the bright ones | `remnant.cpp:111-113,121`; `remnant-build.wgsl:238-262` | True before the shell forms (correlation of light with density +0.9 to +0.97 at 0.25 of shell age). Reversed after it: -0.7 to -0.84 at 1.3 | `laws.when_bright`: each direction lights up at its own cooling age, then fades. Light per area ~ density^-0.2, not up to density^+0.4 |
| 3 | **[O III] from shocks too strong and too late** | `remnant.ts` `shockO3` | Starts at 80 km/s and reaches 5. Cooling gas gives it from 60-70 km/s, at about 1.5. Whole Cygnus Loop 2.2 (ABSTRACT) | `laws.shock_o3`; keep 5 and more only for fronts that have not finished cooling |
| 4 | **Wind bubbles look alike because their shape is drawn at random instead of following from age** | `remnants.ts:102-109` (kind from a random number, age fixed at 30 kyr); `remnant-build.wgsl:318-336` (one net for all) | In our run holes grow from 12 to 57 % of the sphere and the front's spread from 2 to 40 % as the bubble crosses the old slow wind | `laws.wind_stage(x)`, x = bubble radius / slow-wind radius: under 0.35 smooth shell; 0.35-0.7 net with bulges; over 0.7 loose fragments trailing outward |
| 5 | **Planetary nebulae have no visible colour layers** | planetary: `shape.ts:239-241`, `pn.cpp:234` | [N II] over [O III] mean radius in nine round and elliptical seeds: 0.96-1.05. Balance gives 1.08-1.30 | Set the edge by the share of the star's light left, with a steep cut: `low = 1 / (1 + (s / s_edge)^3)`, `s_edge = laws.o3_edge('pn', T, logU)`. **Tested in a copy of their `pn.cpp`** (edge 0.12): median 1.00 becomes 1.09. The present form divides by local density with a shallow power, so dense rims near the star shine in [N II]. Taking out clumps (+0.02), leaked light (0) or making the same form steeper (+0.01) does not cure it |
| 6 | **Star temperature, He II and [O III] are drawn independently** | `shape.ts:149` (q, qHe, uLow), `:241` (fixed 13) | Strong He II with weak [O III] appears often (sheet 6). Median [O III]/H-beta 4.6; balance gives 9-15 above 90,000 K | One star temperature per nebula, then `pn_o3`, `pn_he2`, `he2_edge`. Keep low values for cool stars and thin gas |
| 7 | **Bipolar lobes follow the law for even gas, not for a wind** | `shape.ts:66-68` (r ~ g^-1/5) | Length over waist at pole/equator density 0.2, 0.05, 0.01: law 1.4, 1.8, 2.5; runs 2.0, 5.1, 8.6 | Power 0.47 (`laws.surface`) and milder contrasts (0.3-0.02 instead of 0.025-0.0004). Lobes also flare: widest at 1.5-2.3 waists |
| 8 | **[O III] zone of star-forming regions is the same for every star** | nebula-shapes and nebulae: `hii-march.wgsl:120-123` (edge at 0.35 of the light) | Right near 38,000 K. At 32,000 K the edge is 0.55-0.88, at 45,000 K 0.05-0.23; region [O III]/H-beta runs 0.1 to 4.7 | `laws.o3_edge('hii', T, logU)`, T from the hottest living star. Gives older regions red centres |
| 9 | **Two different pulsar nebula sizes** | `remnant.ts` `pulsarRadius` 1.1 pc at 1 kyr; `remnant.cpp:168` 1.7 pc | The Crab's own 4.4 pc length (READ by the first notes) needs about 1.7 | Use 1.7 t^1.2 |
| 10 | **Fronts slide round clumps with too short a memory once** `soft` **is high** | `remnant.cpp:31-34,103` | Minor. Their speed ~ density^-0.17 to -0.35 brackets our runs: -0.17 hot, -0.32 cooled. But it is random per object, not set by age | `laws.density_power(age)` |

**The three known doubts.**
- *Threads:* yes, the physics is a net. In the runs walls surround about 400 cells over the sphere. But most of the light sits in knots at the joints, and the walls between are faint, so a test on bright parts alone finds separate pieces, in the runs as in theirs. Counting connected pieces therefore does **not** tell the two apart; thread direction and depth do.
- *Wind bubbles:* age is the missing variable (row 4).
- *Round planetary nebulae:* a perfectly even slow wind still gives a mottled shell. Our round run (warm shell) had a front spread of 13 % with bulges to 1.3 of the mean radius. What should be added: clear layers (row 5), a bright rim inside a fainter shell in about half of round and elliptical ones (Chu 1987, ABSTRACT) whose brightness falls about linearly outward (ABSTRACT), and small knots in old ones.

## 2. Evidence

| Object | Result | Source, tag |
|---|---|---|
| Pulsar nebula | Threads fill a shell 0.3-0.7 pc thick, about a third of the radius. Magnetic tension does not stop the fingers; spacing is set by turbulence and by fingers merging | Porth 2014, 1405.4029, ABSTRACT |
| | Finger tips move as t^1.04-1.05, the shell as t^1.16 | Jun 1998, astro-ph/9712054, ABSTRACT |
| | Outline heart-shaped, threads a honeycomb whose cells shrink away from the centre | Martin 2021, 2101.02709, ABSTRACT |
| | Field from the thread spacing 540 uG; low ions in sharp cores, only about 10 % of [O III] in sharp features | Hester 1996, Sankrit 1998, ABSTRACT |
| Cas A | Rings are where plumes of ejecta cross the reverse shock | Orlando 2016, 1603.03690, ABSTRACT |
| Type Ia | Clumps in the explosion change only large scales; small ones are set by instability | 2023 study in the search list, ABSTRACT |
| Remnants in turbulent gas | More turbulent gas: stronger cooling, less momentum; X-rays differ up to 10 times | Zhang & Chevalier 1807.06603, ABSTRACT |
| Cygnus Loop, whole | Over H-beta = 100: [O III] both 298, H-alpha 379, [N II] both 443, [S II] 223 + 192. So [S II]/H-alpha 1.1 | LAMOST 2004.09030, ABSTRACT |
| Wind bubbles in clouds | Surface of dimension 2.5-2.7; radius ~ t^1/2; push only 1.2-4 times the wind's | Lancaster 2021, 2104.07691 and 07722, ABSTRACT |
| Wolf-Rayet rings | Phases: whole shell, then clumps within a few 10^4 yr, then mixed. A 35 Msun model fits NGC 6888 12,000 yr after the change of wind | 1210.3986; Garcia-Segura 1996 via 1310.2801, ABSTRACT, SECONDHAND |
| NGC 6888 | Clumps about 1000 per cm3; nitrogen 9 times Orion | astro-ph/0003053; Kwitter 1981, ABSTRACT |
| Planetary nebulae | Multiple shells in 45-50 % or more; rim about 30 km/s; ionised mass 0.005-3 Msun | Chu 1987; Schoenberner 2014; Frew & Parker 1002.1525, ABSTRACT |
| | Bipolar length/width 2 (MyCn 18) to 12 (M 2-9) | astro-ph/0609467, ABSTRACT |
| Helix knots | 3500 projected from 313; 1.5e-5 Msun, 1e15 cm, 1e6 per cm3. Another count is 23,000 | O'Dell & Handron 1996, ABSTRACT; `dying-stars.md` |
| Star-forming regions | Brightness spectra: [O III] -3.4, H-alpha -3, [N II] -2.7, [S II] -2.6; density -3.2 | Medina 2014, 1409.5838, ABSTRACT |
| | Velocity correlation length 2 % of the region | 2306.01703, ABSTRACT |
| Orion | [O III] 5007 / H-beta 3.84; t2 0.02-0.03 | Esteban 2004, ABSTRACT |
| Pillars | M16: loses 70 Msun/Myr of 200; lives about 3 Myr. Form best in strongly turbulent gas, by shell curvature and shadows | McLeod 1504.03323; Gritschneder 2010; Tremblin 1111.1522; Mackey & Lim 0912.1499, ABSTRACT |
| Discs near a hot star | Front in [O III] 1.22 +- 0.06 of the [O I] one; 1e-8 to 1e-6 Msun/yr | 2403.12604, ABSTRACT |
| Jets | First opening 7-8 degrees; knots 180-256 km/s; changes over 50-500 yr | 2106.04414; Eisloeffel 1992, ABSTRACT |

**Not found**, so no test uses them: power ratios of remnants as numbers, a fractal dimension of any nebula's optical outline, thread spacing of the Crab in arcseconds, measured [N II] and [S II] of Orion and the planetary nebulae, shock tables by speed.

## 3. Our runs

`sim/gas.hpp`: second-order gas code in 1, 2 or 3 dimensions. Shock tube, point blast (sphere and 3D) and growth of heavy over light gas all pass, within 1.5 %, 0.8 % and 4-10 % of the known answers.

| Question | Run | Answer |
|---|---|---|
| Pulsar shell | eighth of a sphere, 128^3 and 192^3, in coordinates that expand with the ejecta | Head-to-tip length / radius 0.02, 0.09, 0.19, 0.28, 0.34, 0.35 at 1.5, 2.9, 6, 13, 41, 156 start times. Starting lumps of 3 % instead of 20 %: 0.30 at the end. Densest tenth of directions holds 36 % of the gas and 74 % of the light |
| Wolf-Rayet bubble | 128^3, slow wind to 0.55 of the box, shell at Mach 7 | Correction 4 |
| Round planetary nebula | 128^3, shell at Mach 3 | Mottled, spread 13 %, few holes |
| Bipolar shapes | 2D, 8 winds | Correction 7 |
| One direction of a remnant | 1D, density 0.1 and 1 | Shell formation as Kim & Ostriker within 6 %; then radius ~ t^0.31 to 0.33 (2/7 is near enough); momentum 2.6e5 Msun km/s against their 2.8e5 |
| Remnant in lumpy gas | 144^3, rms ln density 0.5, 1, 1.5 | Radii spread 0.11, 0.20, 0.30; radius ~ (density met)^-0.17 hot, -0.32 cooled. Half of the light from 6-27 % of directions, so their 12-60 % cover is fair |
| Pillars | 2D, 6 clouds; one in 3D (256 x 128 x 128) to 0.2 Myr | 0.3-2.5 pc tall within 0.1-0.35 Myr, 0.05-0.3 pc wide, heads 1e4 to several 1e4 per cm3. Taller in lumpier gas. Loose globules 0.03-0.06 pc. The 3D one agrees: 1.4 pc tall, 2e4 per cm3, globules 0.04 pc |

**Light** (`light/`): a one-dimensional balance of ionisation and heat for H, He, C, N, O, Ne, S. Against the usual test nebulae (values PRIOR): star of 150,000 K, [O III] 18.0 for 15.6, He II 0.39 for about 0.33; star of 40,000 K, [O III] 1.47 for 2.18. So read any ratio as good to a factor of about 1.5. Orion's 3.84 falls between our 40,000 K (3.1) and 45,000 K (4.7) models. `tables/zones.json` holds lines against share of light left for 27 cases; `layers.json` holds layer radii.

## 4. Audit of the rest

**Right, or close enough**

| Rule | Where | Why |
|---|---|---|
| Blast radius and shell formation | `remnant.ts` | matches our 1D runs |
| Front speed by even pressure | `remnant.cpp:23-46` | sign and size right |
| Balmer light, no [O III] | `remnant.ts` `balmerHalpha` | READ by the first notes |
| Wind bubble H-alpha 7e35 erg/s | `remnants.ts:106` | 5 % of 1e49 photons/s gives 6.8e35 (DERIVED); the 5 % is a guess |
| Order of layers comes out of the photon count | `shape.ts:215-221` | right method; the edge formula is the fault (row 5) |
| Region growth, photons counted per direction | `front.ts` | standard law; walls from the scene's gas |
| Pillar density 15,000, width/length 0.15, up to about 7.5 pc | `crafted.ts:236-244` | inside the runs' range at 4 pc; longer ones not tested |
| Bright skin 0.12 of the head's radius | `crafted-front.ts:27` | standard for gas boiling off a ball (PRIOR); our cells are too coarse to test it |
| Jet knots about 0.024 pc apart | `young.ts:64` | 250 km/s x 100 yr = 0.026 pc |
| Teardrop size, growing as distance^0.6 | `young.ts:116` | about 190 au; theory gives power 2/3 (PRIOR) |

**Chosen by eye, or guesses**

| Rule | Where | Comment |
|---|---|---|
| Thread widths, layer weights, cell scales | `remnant-build.wgsl:292-305` | replaced by row 1 |
| Ejecta knots, cavity sizes, sulphur and oxygen patches | `remnant.cpp:143-166` | cavities follow the notes' Cas A figures; the rest by eye |
| `hydrogen gathers in creases` | `remnant.cpp:54-61` | right idea, strength by eye |
| Share of explosions outside cavities 0.45, warm gas 0.3 | `remnant.ts`, `remnants.ts:57` | drives their median diameter of 67 pc against 45-48; more gas round blasts would shrink it |
| Clumps, threads, warp, lump, fold | `shape.ts:147-148` | by eye |
| [N II] and [S II] strengths | `shape.ts:241` | totals land in range: [N II]/H-alpha 0.07-2.0, [S II]/H-alpha 0-0.26 |
| Ring spacing and strength in halos | `shape.ts:150` | 35 % and 0.12-0.25 by eye |
| Bend, rag and gain of the front | `hii-march.wgsl:26-30` | the gain 1.7 is measured, the others by eye |
| Pieces in 60 % of young regions, 35 % of swept gas | `crafted.ts:37-39` | by eye |
| Pillar feet at 0.18 of the head's density | `crafted.ts:149` | our runs show no such thinning |
| Hooks, arches, towers | `crafted.ts:247-259` | by eye |
| Time a piece has stood bare 0.05 Myr | `crafted-front.ts:25` | short: ours took 0.1-0.35 Myr to grow |
| Bubble round single stars | `young.ts:77-82` | sine waves, by eye |

Not checked: `cloud/nebulae` is the base of nebula-shapes and shares its rules. The brightness spectrum of whole regions was not measured, because only toned pictures were available.

## 5. Where our runs cannot be trusted

- **Number of cells.** Dense knots over the sphere: 1100-1300 with 64 cells across, 1000-1200 with 128, 960-1290 with 192. Steady, but knots are only a few cells wide and the start lumps are the same kind each time, so treat the count of a real nebula as free and take it from the Crab. Finger length has settled: head to tip 0.26 (64), 0.35 (128), 0.35 (192) at the end. The direction measure still rises: +0.45, +0.84, +0.92. A coarse shell without fingers yet scored -0.4, so the direction test is only for nebulae past about 10 start times.
- The replacement net is too regular beside a real nebula: it still needs uneven ejecta (cells of mixed size, some sides fainter) and the field's pull.
- Pulsar runs have no magnetic field, even ejecta and steady power. A field would stretch threads and widen the spacing, so real nebulae may score lower on the direction measure than our runs. The test therefore asks only for more than +0.1; no measured value of it exists.
- Runs that fill an eighth show false patches along the three mirror planes; ignore those in the pictures.
- Remnant light is all cooling light, not optical lines. The switch in row 2 is about cooling, and its strength in H-alpha alone is uncertain.
- Bipolar runs are 2D: spikes near the axis are exaggerated. One wind pattern family only, blown by a steady fast wind; jets and common-envelope ejecta were not run.
- Pillar runs have no gravity, field or starting turbulence, and gas light from one side.
- Shock [O III] above 120 km/s: the light-heated zone is not computed; the replacement there is a guess set to the Cygnus Loop.

## 6. Test for other jobs

```sh
python check_object.py pwn picture.npy lines=low,O3 R=1.6 age=1.0      # kinds: pwn wind_clean wind_broken remnant remnant_young pn_round pn_elliptical pn_bipolar hii
```
Give it **linear** light. `need` rows are required, `usual` rows are only typical. Ranges with their sources: `tables/ranges.json`. Today, from the CPU models: six of six pulsar nebulae fail on direction (the shader version was read, not measured); all nine round and elliptical planetary nebulae among seeds 1-24 fail on layers, one of them (seed 12, 1.049 against 1.05) only just. `ref/test_ref.py` tests the formulas.

## 7. Downloads to ask for

Open access to arxiv.org would turn most of section 2 into READ. Then: MAPPINGS III shock tables (0805.0204); Fesen & Kirshner 1982 (Crab spectra); Liu 2004 (planetary nebula spectra); Esteban 2004 full table.
