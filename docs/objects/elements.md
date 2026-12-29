# Elements: one chemistry from the galaxy to a knot of a remnant

23 Dec 2026. Tags: **READ** full text, **ABSTRACT**, **SECONDHAND** (search extract), **DERIVED** (computed here), **PRIOR** (memory).

**Read this first.** arxiv.org and the data archives could not be opened from this machine. Nothing is READ. Measured values below are SECONDHAND where a source number is given, else PRIOR. The yields, atomic data and dust shares were typed from memory; a bulk download of astronomy packages was refused and not retried. The solver built from them was then tested against published benchmarks, also remembered (section 6). Replace the tables before calling any of this calibrated.

Code: `tools/objects/elements/` (reference, 19 tests), `src/makers/galaxy/physics/elements.ts` with `makers/galaxy/physics/data/elements.json` (engine side, 5 tests). Pictures: branch `cloud/elements-images`.

## 1. Are ten elements enough?

**Mostly, but not for young supernova debris or cool stars.** The ten are He, C, N, O, Ne, Mg, Si, S, Ar, Fe (hydrogen is implied). Limits used: colour difference dE < 1 (CIELAB, one exposure, L* = 70) and < 0.05 mag in every band that holds over 0.1 % of the light. All DERIVED with `importance.py`, which rebuilds each object without the element, so ionisation and temperature respond.

| Object | Error with today's ten | Smallest list that stays invisible (error) |
|---|---|---|
| Star-forming region | dE 0.2, 0.00 mag | H He N O Ne S Ar (0.2, 0.01) |
| Planetary nebula | 0.1, 0.01 | H He C N O Ne S Ar (0.7, 0.01) |
| Old remnant, 130 km/s shock | 0.5, 0.01 | H He C N O Ne Mg Si S Fe (0.5, 0.03) |
| Oxygen-rich knot | **1.6**, 0.02 | O Ne Mg Si S Ar **Ca** Fe (0.2, 0.04) |
| Crab filament | 0.2, 0.00 | H He C N O Ne S Fe (0.6, 0.03) |
| Core-collapse debris, X-ray | 0.7, 0.03 | H He C O Ne Mg Si S Ar **Ca** Fe (0.8, 0.03) |
| Ia debris, X-ray | **4.2, 0.11** | C O Mg Si S Ar **Ca Cr** Fe **Ni** (0.5, 0.01) |
| Swept-up shell, X-ray | 0.0, 0.02 | H He O Ne Mg Si S Fe (0.4, 0.03) |
| Hot bubble or halo | 0.0, 0.00 | H He C N O Ne Fe (0.1, 0.03) |
| Ia debris, day 250 | **33, 0.91** | O Mg S Ar **Ca** Fe **Co Ni** (0.3, 0.02) |
| Core-collapse debris, day 300 | **13, 1.47** | He O Ne **Na** Mg S Ar **Ca** Fe **Ni** (0.2, 0.04) |
| Stars | cool stars fail, see below | already in the spectral library |
| Dust | 0.03 mag per magnitude of extinction | C O Mg Si Fe |

**Recommendation.** One list of 15 in the light-table bake: H, He, C, N, O, Ne, **Na**, Mg, Si, S, Ar, **Ca**, Fe, **Co**, **Ni**. Tried whole on all eleven gas objects (`setcheck.py`) it leaves dE at most 0.4 and 0.03 mag, except 1.05 in the faint visible light of X-ray Ia debris, which nobody will see beside its X-rays. Add **Ti** as a tracer for 44Ti and for cool stars. **Storage does not grow**: a place keeps source amounts, not elements (section 3), so the other 15-odd elements cost nothing and are there when asked for.

The whole table is `ranking.png` on the images branch.

### Who makes the light, by band (share of the band, DERIVED)

| Object | X-ray | UV | Visible | Near IR | Mid IR | Far IR |
|---|---|---|---|---|---|---|
| Star-forming region | - | H 92 O 8 | H 81 N 8 O 5 S 2 He 2 | H 86 S 11 | S 66 Ne 23 Ar 6 | O 75 N 21 |
| Planetary nebula | - | H 70 C 17 O 6 He 4 | O 44 H 34 N 9 Ne 8 | H 71 S 20 | Ne 45 S 30 O 17 Ar 4 | O 79 N 15 |
| Old remnant | - | C 40 H 32 O 12 N 6 Si 5 | H 41 O 22 S 13 N 9 Fe 4 Ne 4 Mg 3 | H 44 Fe 23 C 18 | Si 45 Fe 27 Ne 14 S 7 | O 58 C 29 N 7 |
| Oxygen-rich knot | - | O 76 S 12 Si 7 | O 67 Fe 20 Ne 6 Ar 3 Ca 2 | - | Si 75 S 13 Fe 8 | O 92 Si 8 |
| Crab filament | - | C 54 O 24 He 9 | O 31 Fe 28 He 20 H 18 | H 50 He 38 S 11 | Ne 83 O 8 | He 47 O 41 |
| Core-collapse, hot | soft: Fe 55 Si 13 O 11 Mg 7 Ne 5; hard: S 42 Si 34 O 9 Ar 4 | O 42 He 17 | - | - | - | - |
| Ia, hot | soft: Fe 95 Si 3; hard: S 41 Si 32 Fe 15 Ar 5 Ca 3 | - | - | - | - | - |
| Swept-up shell | soft: H 40 Fe 24 He 13 Ne 7; hard: H 60 He 20 S 9 Si 6 | H 74 He 21 | H 71 He 23 | - | - | - |
| Hot halo | soft: O 38 H 23 Fe 20 He 7 Ne 5 | H 52 O 32 | H 52 Fe 31 | H 74 | H 74 | - |
| Ia, day 250 | - | Fe 80 Mg 15 | Ca 44 Fe 42 S 10 Co 3 | Fe 35 Ca 35 S 18 Ni 6 | Co 34 Fe 26 Ar 20 Ni 19 | - |
| Core collapse, day 300 | - | Mg 81 Fe 12 | Ca 55 Fe 24 O 13 S 3 | Ca 77 Fe 12 | Fe 44 Ne 27 Ni 18 | - |

- **Cooling** is the same list weighted by energy. In balanced gas: C and O at 1e5 K, O 81 % at 3e5 K, Fe with Mg and Si at 1e6 K, Fe 70 % at 3e6 K, free electrons above 2e7 K.
- **Radio:** free electrons of H and He, plus synchrotron, which no element controls; cold gas adds H 21 cm and CO. Radio is under 0.1 % of the light in every object here.
- **X-ray absorption**, share by element: below 0.28 keV H and He; 0.6 keV O 60 %, He 15, H 10, C 10; 1 keV O 41, Ne 24, Fe 9; 2 keV O 28, Si 20, Ne 16, Mg 11; 8 keV Fe 69.
- **Dust mass:** O 31 %, Fe 24, C 16, Mg 12, Si 12, S 2, Ca 1, Ni 1, Al 1. No Si or no O means no silicate: 0.6 of each magnitude of V extinction goes; no C, 0.4; no Fe, 0.22; no Mg, 0.18; Al, Ca, Ni under 0.01 each. These shares are PRIOR.

### Elements the owner asked about that are not in the list

| Element | Largest effect found | Verdict |
|---|---|---|
| Al | dE 0.2 (knot, X-ray debris); 0.007 mag per magnitude of dust | carried by the mix |
| P, K, Li, Be, B, F, Sc, V, Cu, Zn | below 0.1 in gas; K 0.4 and V 3.0 in the coolest giants, already in star spectra. Li, Be, B, F, Sc, V, Cu and Zn have no gas lines in the solver, so for them "below 0.1" rests on their abundance | carried or ignored |
| Cl | 0.2 | carried |
| Cr, Mn | 0.5 each (Ia X-ray, at 5.5-6 keV) | carried; add to the bake if hard X-ray spectra are shown |
| Ti | gas under 0.1; **cool giants dE 51** through TiO; 44Ti below | in the star library; tracer for gamma rays |
| Kr, Se | below 0.1 (planetary nebulae, s-process rich) | carried |
| Sr, Ba, Eu | stars: 0.1, 0.4 at most (carbon star), 0.03 | carried; **needed only for a neutron-star merger's glow**, not modelled here (Sr absorption near 0.8-1 um, PRIOR) |

**Stars** (typed estimates of line blocking, the weakest numbers here). Left out: Sun-like Fe 3.8, C 1.0, Ca 0.5; red giant Fe 6.5, C 2.8, Ca 1.8, Mg 1.5, Ti 1.2, N 1.1, Cr 1.0; cool giant Ti and O 51, Fe 10, Ca 4.7, V 3.0; carbon star C 45, N 15, Na 4, Si 3.6. The engine's star spectra already contain every element. What they lack is a response to [alpha/Fe] and C/O, so pass those two.

### Radioactive isotopes

| Isotope | Rules | Share |
|---|---|---|
| 56Ni | light and heat, days 0-20 | 43 % of the heat at day 20 |
| 56Co | day 20 to about 3 years | 95-100 % of heat, 79-99 % of gamma lines |
| 57Co | years 2-5 | 20 % of core-collapse gamma photons at day 600, 86 % at day 1500; about half the core-collapse heat then, 92 % of the Ia heat |
| 44Ti | 5 to about 1000 years | all of the gamma lines at 20 and 340 years |
| 26Al | 1e4 to 1e7 years, and the whole galaxy | 92-96 % |
| 60Fe | same | 4-8 % of photons; 1173 keV over 1809 keV 0.22, measured 0.184 +- 0.042 (SECONDHAND, Wang+2020) |

All six matter in gamma rays and none needs storage: age and the iron or titanium already in the layer give them in closed form (`nickelChain`). Leaving out 56Co removes a supernova's light entirely after two months.

### The other error: real variety

Elements that ride on the mix get average ratios. Real objects scatter. With every element scattered independently by 0.10 dex the light moves by dE 3.5 (region), 15 (planetary nebula), 7 (old remnant); at 0.20 dex inside debris by 17-48. That is **real variety between objects, not a fault of the short list**, but one fixed composition per class would look cloned. Oxygen, helium, iron and nitrogen carry most of it: draw those per object from the seed.

## 2. What was there, checked

- `makers/galaxy/physics/abundances.ts`: ten elements from O/H, secondary N and C, Jenkins depletion. Confirmed. `alphaFePrior` (line 86) is a placeholder by its own comment.
- `makers/galaxy/physics/gas/metallicity.ts:18` `oh12`: straight gradient, flat past 1.2 R25. Confirmed. No scatter.
- **Correction to the brief:** stars do have a chemistry-by-place link, total metals only: `makers/galaxy/subsystems/diffuse-stellar.ts:1005` and `star-clusters.ts:413`. No [alpha/Fe], and no agreement with the gas law.
- `makers/galaxy/physics/gas/nebula.ts`: lines from a grid tied to O/H alone; nitrogen or helium cannot be raised separately.
- Planetary (`cloud/planetary`): a random nitrogen factor, 1.2-3.5 for bipolars, not tied to star mass, helium or carbon. Remnants (`cloud/remnants`): "sulphur-rich and oxygen-rich patches" are noise, not layers.

## 3. Few numbers per place

**Sources, not elements.** Four amounts, each 1 at the Sun's birth: core collapse, Type Ia, dying low-mass stars, r-process. H and He follow. One bend: most nitrogen needs the C and O a star was born with, so its dying-star part is scaled by oxygen, a fixed rule and not a fifth number.

| Stored | rms error N, Fe, Ba (dex) | Region colour, worst dE | Worst band |
|---|---|---|---|
| O/H only, everything else in solar ratio | 0.22, 0.08, 0.24 | 6.5 | 0.13 mag |
| + Fe | 0.09, 0, 0.17 | 1.8 | 0.06 |
| all four | 0.03, 0, 0 | **0.9** | 0.03 |

**Caution:** the test gas was made from the same four sources, so the zeros are built in; only nitrogen is a real test. Two-process fits of disc stars leave about 0.02-0.05 dex (PRIOR), below the region's visible limit for all but S, N and He. Metal-dependent yields of Na, Al, Mn are not modelled.

**Objects.** Debris: one layer coordinate m (share of ejecta mass outside a point) and the seven layer edges. Mixing, plumes and jets change only which m is read, so no element is made or lost (tested to 2 %, limited by edge smoothing). A sampled table is worse than edges: 64 rows misplace up to 40 % of an element locally. Planetary nebulae: birth mass and birth metals.

**Memory and cost (counted, not timed)**

| Item | Size | Operations |
|---|---|---|
| Galaxy history, 64 radii x 32 ages x 4 amounts, half floats | 16 kB per galaxy | 1 bilinear read |
| Gas voxel | nothing new: O/H is already in `neb.w`; the other three amounts are read by radius | 1 read |
| Debris light, 7 layers x 4 bands, per class and age step | 112 B each | about 100, no texture read |
| Nebula light, 64 shares of spent photons x 4 bands | 512 B per class | 1 read |
| `elements.json` | 9.6 kB, on the CPU only | - |

```wgsl
struct Chem { cc: f32, ia: f32, agb: f32, r: f32 }           // amounts, solar = 1
// Birth mass, age and depletion are folded into rows when the CPU bakes them; the shader never sees an element.
fn debris_light(row: u32, m: f32, mix: f32) -> vec4f {         // rows: 7 lights, then 7 edges in two vec4
  var above = 1.0; var sum = vec4f(0.0);
  for (var l = 0u; l < 7u; l++) {
    let e = vt_tables[row + 7u + l / 4u][l % 4u];              // last edge is 1
    let below = select(0.5 + 0.5 * tanh((m - e) / (mix * min(e, 1.0 - e) + 1e-6)), 0.0, l == 6u);
    sum += max(above - below, 0.0) * vt_tables[row + l]; above = below;
  }
  return sum;
}
```

## 4. The chemistry

**Galaxy** (`galaxy.py`). Rings with inflow of primordial gas, outflow, and delayed sources; outflow is solved so each ring ends on the wanted O/H; stars then spread in radius by 3.6 kpc (age/8 Gyr)^0.5. Every element is booked: made + fallen in = gas + stars + outflow to 1e-9.
- Gradient -0.037 dex/kpc (Milky Way H II regions, in the engine's own notes), 0.35 of that inside 3.5 kpc, 0.3 beyond 14 kpc (PRIOR). Scatter 0.05 dex over about 1 kpc, small swing across arms (PRIOR); search extracts say scatter is no larger than the errors.
- LMC 8.37, SMC 8.01; M33 centre 8.36, -0.027 +- 0.012 dex/kpc; M31 log N/O -0.81 +- 0.12 and flat ratios of Ne, Ar, S to O (all SECONDHAND).
- Bulge, halo, clusters, thick disc, dwarfs, ellipticals: mean, spread and [alpha/Fe] only (`KINDS`, PRIOR). Not evolved.

**Planetary nebulae** (`planetary.py`, `yields.dying`). Carbon-rich from about 2 to 4 solar masses, nitrogen- and helium-rich above 4.5, with both shifted at low metals; 12 % of stars above 1.3 made nitrogen-rich by a companion (PRIOR). Bipolar odds rise with N/O but are never forced. Halo keeps older surface gas; hydrogen-poor knots have their own mix.

**Debris** (`remnant.py`, `yields.py`). Core collapse: envelope, He, C/O, O/Ne/Mg, O/Si, Si/S/Ar/Ca, Ni, by star mass and lost envelope. Ia: near-Chandrasekhar and lighter. Reverse-shock radius decides what glows; the rest coasts and shows only in infrared and 44Ti. **Not modelled:** pair-instability, electron capture, novae, luminous blue variables, Wolf-Rayet winds, neutron-star mergers.

**Hydrogen-free gas.** The usual tables fail there: they scale to H-beta, and oxygen supplies the electrons. `plasma.py` follows ions of 24 elements in time at constant pressure for any mix. Oxygen gas cools so fast that most of its light leaves in UV and far infrared; visible is 0.2 %.

## 5. What we must build

| Piece | Exists | Missing | Memory, cost | Needed at | Depends on | Cheapest / better |
|---|---|---|---|---|---|---|
| Elements from sources | `makers/galaxy/physics/elements.ts` (new, unused by the renderer) | wiring | 9.6 kB CPU | bake time | - | done / measured yields |
| Source amounts by place | O/H, `makers/galaxy/physics/gas/metallicity.ts:18` | Ia, dying, r by radius and age | 16 kB, 1 read | all | enrichment run at load | O/H + [alpha/Fe] / four amounts |
| Star spectra by [alpha/Fe] | total metals, `diffuse-stellar.ts:1005` | alpha axis in the library | doubles the star table | galaxy to star | library | metals from the shared table / alpha axis |
| Region lines by element | grid on O/H, `makers/galaxy/physics/gas/nebula.ts:82` | N, He, S response | none on GPU | under 2 kpc | solver bake | scale [N II] by N/O / own grid |
| Planetary composition | random factor, `shape.ts:150` | birth mass drives lines and shape | 512 B per class | under 500 pc | `dyingStar` | line factors / solver rows |
| Debris layers | noise patches, `remnant-build.wgsl` | layer coordinate and light rows | 144 B per remnant | under 5 kpc | `layerMasses` | 7 rows / plus ionisation age |
| Gamma and heat | none | `nickelChain`, 44Ti | none | supernovae | layers | closed form |

**Order:** 1 share one metals law between gas and stars; 2 planetary composition; 3 debris layers; 4 regions; 5 [alpha/Fe] in stars; 6 gamma.

**Exact changes** (branch files, not made there because this job pushes only to its own branch):
- `cloud/planetary` `makers/galaxy/physics/planetary/shape.ts:150`: draw birth mass from the seed, then nitrogen = (N/O from `dyingStar`) / 0.14. Line 241: factor 0.9 of He II times (He/H)/0.10. Also `population.ts:69`, and `tools/planetary/pn.cpp:190, 236`. Bipolar odds from N/O at the kind draw.
- `cloud/remnants` `volume/remnant-build.wgsl:296` and `tools/remnants/remnant.cpp:157`: replace the patch noise by m from the plume field, and the two mix factors by `debris_light`. `volume/remnants.ts:63`: ejecta mass 5 becomes the sum of `layerMasses`. Line 114: Ia rate from old stars, so ellipticals get some.
- `cloud/pillars` `kinds/nebula/shaders/hii-march.wgsl:136`: rows for the line groups by share of photons left come from `plasma.nebula` at the region's own mix.
- Base `makers/galaxy/physics/abundances.ts:86`: swap `alphaFePrior` for the stored amounts; add Na, Ca, Co, Ni to `ELEMENTS` (line 20). **Not done:** it changes dust mass by about 3 % and every golden picture.

Done here because it is safe: the new module, its data and tests. The renderer does not read them yet.

## 6. Tests against data

| Check | Result | Target |
|---|---|---|
| Oxygen thermometer, sulphur density limits | within 5 %; 1.45 and 2.3 | PRIOR formulae |
| Cooling curve, 1e5 to 1e8 K | within 0.25 dex | PRIOR, Sutherland & Dopita; Gnat & Ferland |
| Standard H II region (40,000 K) | H-beta +2 %; He I, [N II], [O II], [N III], [Ne II] within 20 %; [O III] -34 %, [S II] and [S III] +37 to +62 %; **[Ne III] and [S IV] low by 2-3** | PRIOR medians |
| Standard planetary nebula (150,000 K) | most lines within 45 %; He II +64 %, He I -24 %; **[S III] 2.3 times high** | PRIOR medians |
| 150 km/s shock, H-beta | +1 % | law in `dying-stars.md` |
| [O/Fe] at [Fe/H] = -1 | 0.24 | 0.2-0.35 PRIOR |
| Bright planetary nebulae | He/H 0.112; 13 % with N/O > 0.8; 24 % carbon-rich | type I share 18-25 % SECONDHAND |
| Cas A | 2.8 pc; reverse/forward 0.74; Fe 0.10, S 0.07, Mg 0.07 Msun | 2.5; 0.67; X-ray-visible 0.13, 0.03, 0.01 SECONDHAND |
| Tycho reverse/forward | 0.74 | 0.71 SECONDHAND |
| SN 1006, N132D radius | 8.4, 7.1 pc | 9.6; **11.5** (cavity) |

One zone chemistry has no separate thick disc: the high-alpha branch above [Fe/H] = -0.4 is missed.

## 7. Sources

SECONDHAND through search extracts, arXiv numbers: 2005.11372, 2112.12600 (Milky Way gradients); 2210.07460, 1702.01120 (Magellanic Clouds); 0711.4351 (M33); 1209.2251 (M31); 1911.01981 (N/O of M31; the paper also covers a held-out galaxy, which was not used); astro-ph/0610206; 1604.02178, 1712.08582 (dying stars); 1111.7316, 2010.07718 (Cas A); astro-ph/0507478 (Tycho); 1912.07874 (60Fe/26Al); 2004.12688 (44Ti); 1510.04643 (core collapse); 1111.6980 (cooling); astro-ph/0209378, 2204.00250 (benchmarks); 0812.1563 (star colours by element); 1205.5737 (Crab).

PRIOR: Asplund+2021; Osterbrock & Ferland 2006; Lotz 1967; Seaton 1959; Burgess 1965; Kingdon & Ferland 1996; Truelove & McKee 1999; Woosley & Weaver 1995; Iwamoto+1999; Weinberg+2019; Griffith+2019; Bisterzo+2014; Jenkins 2009; Wyman+2013.

**Downloads to ask for:** network access to arxiv.org; CHIANTI or PyNeb atomic data; the VICE or NuGrid yield tables; Karakas & Lugaro surface tables; Hwang & Laming Cas A masses.

## 8. Report

- **Pictures:** light comes only from the solver's tables, on marched volumes. Three rounds, not the five asked for picture-led jobs, and no close-up views beyond the full-size frames. Relative strength of the display channels in the remnant views is set for legibility, not measured; so are the X-ray and infrared colours. Knot light in the visible remnant views follows the oxygen, sulphur and argon present, not a shock solution.
- **Weakest points:** every table is from memory; star blocking is estimated; [Ne III], [S IV] and planetary [S III] are off by 2-3 against the benchmarks; the source basis is tested on gas made from itself; no thick-disc branch; several rare object types are missing (section 4).
