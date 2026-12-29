# Gas light tables: one form for atoms and molecules

23 Dec 2026. Tags: **SECONDHAND** (search extract), **DERIVED** (computed here, `tools/objects/molecules/measured.json`), **PRIOR** (memory). arXiv, LAMDA, NIST, CHIANTI, HITRAN and ExoMol could not be opened from this machine, so nothing is READ and all atomic and molecular data are typed from memory. The errors below compare a table with the full solver on the same data, so they do not depend on that data being right.

Colour difference means CIE 1976 dE, with every sample exposed by itself so its brightest band is at 60 % of white. That is harsher than a picture. A dE of 1 is about the least a person sees side by side.

## 1. Answer

**Use sheets: small 3D textures of band light per driver, built for one object, one composition and one filter set.**

```
light(band) = SUM over drivers k:  D_k x SHEET_k(held, log10 n, third)
```

1. **Driver `D_k`**: how much emitting matter there is. n² e^(s²) for ionised and hot gas, H2 pumpings per cm³, CO molecules per cm³. It is computed in 32 bits.
2. **Held coordinate**: the thing a clump shares with its surroundings. Ionising flux in a nebula, ultraviolet field in a cloud, pressure in hot gas. This choice is what makes the average over unresolved clumps exact and cheap: a clump moves along the density axis only.
3. **Third axis**: hardness of the light (nebulae), column per velocity (thick lines).
4. **Spread axis**: the variance s² of ln n inside the sample. Each layer is the true lognormal average, built like a mip level.
5. **Texels hold the square root** of light over the sheet's maximum, in `rgba16float`. One multiply undoes it. Sheets that fall exponentially or are thick (hot gas, warm H2, CO) hold the logarithm.

Behind it sits a **library**: the same sheet for every line separately. Filters, redshift and bulk velocity act there, by one small dispatch.

| Stage | When | Work (counted) | Memory |
|---|---|---|---|
| Solve: ion balance, temperature, levels | new composition or new kind of source, in a worker | 12,000 states x about 4e4 operations | none kept |
| Library: sqrt(light) per line | kept while the object is near | - | 49,400 texels x 2 bytes x lines in use (593 kB for 6 lines) |
| Palette: lines x filter weights | new filter, redshift, exposure bands | 49,400 texels x lines x 3 multiply-adds: 0.9 M for 6 lines, 6 M for 40 | 395 kB with 13 spreads, 30 kB without |
| Read | every sample | 1 filtered 3D read, about 25 operations; 2 reads where clumps are unresolved | - |

The rebuild fits a frame by count (6 M multiply-adds against about 1.4 M half-resolution rays each frame). It has not been timed on an M3.

## 2. Forms compared

Photoionised gas: 118 lines, flux/density from 10^-4.5 to 10^-1, density 3 to 3e5 cm⁻³, eight hardness steps, random states. All DERIVED.

| Form | Error (dE, 95 %) | Memory | Operations a sample | Verdict |
|---|---|---|---|---|
| Direct band sheet, 17 x 13 x 5 | 3.8 | 9 kB | 1 read | visible in flat areas |
| **Direct band sheet, 25 x 19 x 8** | **1.4** (99 %: 2.2) | **30 kB** | **1 read** | **choose** |
| Same, 33 x 25 x 8 | 1.3 | 53 kB | 1 read | no better: hardness is now the limit |
| Same, 49 x 37 x 12 | 0.7 | 174 kB | 1 read | the better version |
| Low rank, 8 factors over all lines | 10 to 29 | 107 kB | 8 reads or a rebuild | poor |
| Low rank, 40 factors | 0.3 to 0.7 | 537 kB | rebuild | saves only a factor 3 on the library |
| Elements mixed linearly from one normal gas | 34 to 101 for metals x 0.2 to x 2.2 | 8 sheets | 8 reads | wrong: metals set the temperature |
| Elements mixed from 4 metal mixes | 3.3 to 7.3; median 0.4 to 2.3 | 32 sheets | 16 reads | only for distant objects |
| Two-level closed form per line | strong optical lines 2 to 11 %; density-sensitive pairs 25 to 41 %; auroral 12 to 90 %; infrared pairs 17 % to a factor 5.7 | none | about 12 per line, and it still needs T and ions | only for lone lines |
| Three-level closed form, infrared triplets | 0.3 to 13 % | none | about 30 | use for C I, O I and in tests |
| Bands fixed first, velocity later | section 4 | - | - | broad filters only |

![curves](https://raw.githubusercontent.com/ma1achy/rosse/cloud/molecules-images/curves-error-memory.png)

**Low rank loses here.** Lines differ in ion, critical density and excitation at once, over 10 orders of magnitude. A few shared factors spend themselves on the bright lines, and any filter that catches a faint one fails: with 40 factors the mid-infrared set still had a 95 % error of 34 to 87. Compress by leaving lines out instead: only lines with a filter weight need to be on the graphics card, 6 for three narrow filters, 20 to 40 for three broad ones. Published opacity work does report useful compression with principal components, with the warning that it fails where values jump (SECONDHAND [1]).

**Composition must go through the solver.** Light per atom depends on temperature, and temperature on all the metals. Nitrogen alone at three times normal gives dE 3.7 median. So the worker solves each composition. Inside an object with layers, keep a palette per layer and blend two.

**Square root or logarithm.** Square root wins slightly for nebulae and costs one multiply. Hot gas needs the logarithm: a square root in 65 steps leaves dE 25 in the X-ray set, the logarithm 1.8, because light falls exponentially at the cold end.

## 3. Thick lines

A line that absorbs itself has its light set by the chance to escape, `beta(tau)`, which also changes the levels. We solve levels and escape together when the sheet is built, on (temperature, density, molecules per cm² per km/s).

Errors with square-root storage; section 9 shows why the logarithm is better for real clouds.

| Sheet | Error, 95 % | Memory |
|---|---|---|
| CO 13³ | 4.7 % | 18 kB |
| **CO 17³** | **2.6 %** | **39 kB** |
| CO 25³ | 1.2 % | 125 kB |
| HCN 17³ | 16 % | 39 kB |
| HCN 25³ | 6 % | 125 kB |

Treating CO as thin is right to 4 % in half of random states and wrong by up to a factor 170 in the rest. HCN and HCO+ sheets have larger relative errors where a line turns from emission to absorption and is faint; the 99 % error there is 60 to 90 %.

**How honest is escape probability?** Against an exact slab with a Doppler profile (`slab.py`, stable to about 1 %), for eps = share of excitations lost to collisions:

| Line-centre depth | eps 0.1 | eps 0.01 | eps 0.001 | eps 0.0001 |
|---|---|---|---|---|
| 1 | +4 % | 0 | 0 | 0 |
| 10 | +8 % | +2 % | 0 | 0 |
| 100 | +4 % | +21 % | +5 % | 0 |
| 1000 | -13 % | +26 % | +39 % | +8 % |

Published comparisons agree in kind: a RADEX comparison found sphere and expanding-sphere forms close to full transfer (SECONDHAND [2]), other work calls the method unreliable at large CO columns (SECONDHAND [3]). In the march a thick line's own light is not absorbed again by gas at other velocities. That overstates light where two clouds share a velocity. Ly-alpha and other resonance lines at depths above 1000 need a scattering treatment; this form does not cover them.

## 4. Velocity and filters: what must stay a line

| Case | Largest velocity | Do |
|---|---|---|
| Broad filters | 300 km/s | nothing: dE 0.4 (1.3 at 1000 km/s) |
| Broad filters | 3000 km/s | one extra sheet holding the slope in velocity: dE 1.1 (95 %) |
| Broad filters | 10,000 km/s | 9 velocity layers: dE 0.9 |
| Narrow filters | 300 km/s | nothing: dE 0.4 |
| Narrow filters | 1000 km/s | 33 layers, 60 km/s apart: dE 0.2 |
| Narrow filters | above | keep each line apart |

**Rule.** Redshift and an object's bulk velocity move the filter weights in the rebuild, exactly, at no cost in the march. Internal velocity matters when it moves a line across a filter edge. For ejecta through narrow filters keep the few lines in reach as separate one-channel sheets and compute each weight in the march from the sample's velocity: 3 to 9 lines, one read for each four, one 1D filter read each. At 3000 km/s even 33 layers fail there (dE 13).

Always separate, at any setting: 21 cm and radio lines when the picture is a velocity channel, and Ly-alpha.

## 5. Clumps below a sample's size

For a lognormal density with variance s² the light from density squared is

```
<n² f(n)> = nbar² e^(s²) E[f],   ln n shifted up by 3/2 s²,   the field held fixed
```

so the average is a blur of the sheet along the density axis. It is exact for lognormal gas and is made at build time.

| s inside a sample | Mean density only | Mean density x e^(s²) | Spread axis, 13 layers |
|---|---|---|---|
| 0.25 | 16 % | 11 % | 2.5 % |
| 0.75 | 73 % | 77 % | 2 % |
| 1.25 | 94 % | x 3.6 | 2 % |
| 1.75 | 99 % | x 22 | 3 % |
| 2.25 | 100 % | x 87 | 3 % |

(Median error, narrow filters.) The clumping factor alone goes wrong because dense clumps are less ionised, cooler and above the critical density. Seven layers give dE 2.5 to 5.7 between s = 0.75 and 1.25; keep 13, evenly spaced in s² from 0 to 6.

Tested on a field that is *not* the ideal case (`clumps.py`): fractal gas in samples 32 pixels wide, s 0.4 to 0.9. Total light by band is 0.96 to 1.10 of the truth, against 0.39 to 0.91 for the mean density. The worst block-by-block error is 20 % in the [S II] band.

**Our engine already has the input**: the noise returns the variance it could not resolve (0 to 13.7, `half-precision/README.md` on `cloud/f16-march`). It uses a fitted power instead today, `vt_ion_clumps`, density^0.4 (`vt-sample.wgsl:553`). Not covered: clumps thick enough to shadow their own backs, and gas whose spread is not lognormal.

## 6. Dense bands: absorption by molecules

For light passing a molecular band, `exp(-mean depth)` is wrong by up to 80 % of the light: gaps between lines let light through.

| Per band and sample | CO band, 4.7 um | Random dense band |
|---|---|---|
| one mean depth | 0.80 | 0.21 |
| correlated-k, 4 sorted depths | 0.054 | 0.016 |
| correlated-k, 8 | 0.011 | 0.005 |
| **fitted sum of 3 exponentials** | **0.026** | **0.002** |
| fitted sum of 4 | 0.011 | 0.0004 |
| two unrelated gases multiplied | 0.002 | 0.001 |
| cool layer over hot layer, sorted depths (4 to 16) | 0.03 to 0.05 | - |
| same, layers multiplied | 0.07 | - |

(Largest error in the share of light passed, any column.) **Use a sum of three exponentials per band and gas.** It is three optical depths where the march now carries one. Build: keep 16 sorted depths per narrow wavelength bin (about 100 bins over the engine's range), weight by the filter, refit; only the refit depends on the user's filter. Different gases multiply. Published correlated-k with random overlap shows errors of a few percent (SECONDHAND [4]). Our dense band is a random stand-in for TiO or steam, not a real list.

## 7. 16-bit behaviour

| Value | 16 bits? | Why |
|---|---|---|
| Texel, square root of light / sheet maximum | yes | error no different from 32 bits to the second decimal of dE at every size tried |
| Texel, log2 of light / maximum | yes | step 0.4 to 1.6 % at values of 8 to 32 below the maximum; worse only where black |
| Coordinates before scaling to texels | 32 | log flux near 21 has steps of 0.016, a tenth of a texel |
| n², e^(s²), driver | 32 | 10^12 overflows 65504 |
| Library | yes | read as pairs with `unpack2x16float` |

Values under 6.1e-5 are treated as zero in the tests, as drivers may do. With a square root that is a light of 4e-9 of the maximum.

## 8. The same form for every object

| Object | Held x density | Third axis | Drivers | Encoding | dE 95 % (narrow) |
|---|---|---|---|---|---|
| Star-forming region | ionising flux x n | share of light left | n² | sqrt | 1.4 |
| Planetary nebula, 120 kK | same | same | n² | sqrt | 1.5 |
| Active nucleus | same | same | n² | sqrt | 2.2; 1.7 at 33 x 25 |
| Cloud edge, neutral | ultraviolet field x n | H2 share | n x C+, O; warm H2; pumpings | log, sqrt | 1.2 at 33 x 33 x 9 |
| Cold molecules | temperature x n | column per velocity | molecules per cm³ | log | 4.7 % of light at 99 % |
| Hot gas, shocks at one age | pressure x n (temperature alone when thin) | time since shock or layer | n² | log | 1.8 at 65 steps, 0.5 at 129 (X-ray) |
| Planet or star atmosphere | pressure x temperature | gas | column | 3 depths per band | section 6 |

Hot gas used the solver on `cloud/elements` at commit ee56815b, solar mix, equilibrium. That job's document has the ions the full solver should follow; our own solver has H, He, C, N, O, Ne, S and Ar. **The tables take any solver's output**, so theirs should feed the engine and ours stays as the test.

A star's or planet's atmosphere sheet was not tested as a whole, only its band absorption. Shocks out of ionisation balance need a third axis of time and were not tested.

## 9. Whole-picture check

One volume, 2.4 pc wide, 1024 x 576 x 72 cells: a cloud edge lit by a hot star. Every cell was computed twice from the same gas, once by the solvers and once from sheets in 16 bits (25 x 19 x 8 for nebula, 17³ for CO and HCO+, 65 x 17 x 5 for H2).

| Picture | dE median | dE 99 % | dE largest | Light, 99 % within | Total light |
|---|---|---|---|---|---|
| Visible, narrow filters | 0.04 | 0.77 | 1.67 | 2.9 % | +0.14 % |
| Near infrared (F335M, F212N, F187N) | 0.03 | 0.11 | 0.48 | 0.3 % | -0.05 % |
| Radio (CO, HCO+, free-free) | 0.00 | 2.10 | 2.51 | 5.6 % | +1.92 % |

**The recommended nebula and H2 sheets cannot be told from the exact picture.** Even raised 30 times the difference is faint. The first two rows are far better than section 2 suggests, because errors along a ray partly cancel and light is weighted to common states.

**CO in this run was too coarse, and we changed the recommendation.** Its square-root sheet reads high everywhere in the cloud, so nothing cancels. On the gas of the scene's middle plane (`co_table.py`):

| CO 1-0 sheet | Total light | 99 % within | Memory |
|---|---|---|---|
| 17³, square root (used in the pictures) | +3.8 % | 7.0 % | 39 kB |
| **17³, logarithm** | **-1.2 %** | **4.7 %** | **39 kB** |
| 25³, logarithm | -0.5 % | 2.1 % | 125 kB |

The pictures were not rendered again with the logarithm.

Both versions read the same H2 share, CO share and light left, so this tests the tables and not the placement rules. The exact version took 19 minutes on two of four processor threads; that is no guide to the engine.

## 10. WGSL

`tools/objects/molecules/gaslight.wgsl` holds the reader, the rebuild and the band function. `wgsl_check.mjs` runs reader and rebuild on the browser's software WebGPU against `sheets.py`: 4096 random samples agree to 6e-7 median and 3e-4 at most. Portable: one `rgba16float` 3D texture, one linear sampler, no optional feature. Hardware filters may use 8-bit blend weights; the step that makes is 1/256 of the difference between neighbouring texels.

**In the octree.** Store per cell only what is not local: ionising flux and share left, ultraviolet field, H2 and CO shares, field direction already present. Density and its unresolved variance come from the noise. Then every sample is one read per driver whose palette has any light in the three bands. In visible bands the neutral drivers are all zero and are skipped by a mask, so a visible frame costs one read.

## 11. What we must build

| Piece | Exists (checked at 52648514) | Missing | Inputs | Memory | Cost | Distance | Depends on | Cheapest / better |
|---|---|---|---|---|---|---|---|---|
| Line list | 7 H lines and the Byler grid's lines `makers/galaxy/physics/gas/nebula.ts:25`; nucleus grid `makers/galaxy/physics/gas/agn.ts:12` | one list with ion, wavelength, source | elements job | 5 kB | - | all | - | 118 lines here / elements job's list |
| Solver in a worker | `electronTemperature` is a straight line in O/H `makers/galaxy/physics/gas/nebula.ts:53` | ion and heat balance for any mix | composition, source | - | 12,000 states per palette | near and middle | elements job | port `solve.py` / their solver |
| Filter weights | `lineFilterWeight` `makers/galaxy/physics/gas/lines.ts:83` | nothing | filters, redshift | - | - | all | - | as is |
| Rebuild pass | nucleus table is rebuilt on the CPU each frame `makers/galaxy/physics/gas/agn.ts:62` | the dispatch in `gaslight.wgsl` | library, weights | 0.6 MB per object near | 0.9 to 6 M multiply-adds | near and middle | library | 6 lines / all lines |
| Palette pool | - | an atlas of 3D blocks, one per palette | - | 0.4 MB each; 16 = 6.3 MB | - | all | - | shared by similar objects / one each |
| Read in the march | three line groups in layers on nebula branches (`hii-march.wgsl`, `hii_layers`) | `gas_light` | flux, n, share left, s² | - | 1 to 2 reads | all | octree fields | no spread / with |
| Spread input | variance in the noise; `vt_ion_clumps` `vt-sample.wgsl:553` | pass s², drop the fitted power | noise | - | saves a `pow` | middle and far | - | - |
| Cold-molecule sheets | - | CO, 13CO, HCO+ | CO share, velocity gradient | 39 kB a molecule | 1 read | radio bands only | molecules.md rules | CO / plus dense tracers |
| Band absorption | one depth per band | three depths per band where a molecule is present | column, gas | 24 floats per gas | 6 exponentials more | planets, cool stars, ices | line lists | methane, water / all |
| Velocity | bulk only | slope sheet; separate lines for ejecta | velocity field | +1 sheet; 1 to 3 sheets | +1 to 3 reads | remnants, winds | - | - |

**Build order.** 1. Line list and weights. 2. Rebuild pass and reader with today's grids as the library: no solver yet. 3. Spread axis in place of `vt_ion_clumps`. 4. Worker solver with real composition. 5. Neutral-edge sheets (H2, then C+ and O). 6. CO. 7. Three-exponential bands. 8. Velocity.

## 12. Sources

All SECONDHAND, from search extracts.
[1] cortecs, arXiv 2402.07047; Cue (nebular emulator, about 1 %) came from the same search without its own link. [2] RADEX for CO against Monte Carlo transfer, arXiv 0704.0155 (its extract was not named clearly). [3] Coupled escape probability, arXiv 1806.02611 and related. [4] Amundsen et al. 2017, arXiv 1610.01389.
PRIOR: Osterbrock & Ferland 2006; Storey & Hummer 1995 (read from the engine's own `case-b.json`); Draine & Li 2007 (engine's `dust-ir.json`).

Pictures: branch `cloud/molecules-images`.

## 13. Report

**Found.** One table form serves every kind of gas light we tested. The key is the choice of axes: put the thing a clump shares with its surroundings on one axis and density on the other. Unresolved clumps then cost one more read. Low rank and mixing of elements, the two savings we expected to win, both failed.

**Built.** Solver, table generator, reader, clump average, exact slab transfer, 14 passing tests, WGSL checked on software WebGPU, one full-picture check.

**Weakest points.** All data are from memory. Shocks out of balance, full atmospheres and resonance scattering are untested. The spread axis assumes lognormal gas and no shadowing inside clumps. No timing on the target laptop.
