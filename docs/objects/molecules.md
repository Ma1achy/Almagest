# Molecules: where they show, and the few we need

23 Dec 2026. Tags: **SECONDHAND** (search extract, source number), **DERIVED** (computed here), **PRIOR** (memory). No paper, line list or data site could be opened from this machine: **nothing is READ**. Atomic and molecular data are typed from memory. Code: `tools/objects/molecules/`. Companion: `gas-light-tables.md`, how the light is looked up. Element abundances are an input from `cloud/elements`.

## 1. Answer

**In visible light almost no molecule in space matters. In cool stars, planets and comets they make the colour. In the infrared, PAHs and H2 are the picture.**

Smallest set that keeps the error unseen, in build order:

1. **PAHs** (already in the engine as dust): destroy them in ionised gas, keep them in the skin of clouds.
2. **H2 lines**: glowing rims by ultraviolet pumping, shocks and dense edges by heat.
3. **Opacity in star spectra** (TiO, H-minus): already inside the measured star library. Do not add it twice. Needed as a rule only for resolved discs, spots and stars cooler than the library.
4. **Planet gases**: methane, water, CO2, ozone, sulphur dioxide, by three depths per band.
5. **CO** with thick lines: the radio view, and the 4.6 um light of young oxygen-rich ejecta.
6. **Ices**: water, CO2 and CO as three absorption bands on dust.
7. **C2 and CN** in comets.
8. **HCO+**, the one dense-gas tracer worth having; OH, H2O, SiO and CH3OH masers as point sources.

Everything else in the owner's list is left out below, each with its reason.

## 2. Ranking by object

"Error" is what is lost by leaving the molecule out.

| Object | Molecule | Band | What it does | Error from leaving it out | Tag | Keep |
|---|---|---|---|---|---|---|
| **Cloud edges, star-forming regions** | PAH | 3.3, 6 to 13 um | lights the skin of every cloud | 77 to 91 % of the edge's light in F335M, 77 to 90 % in F770W: 1.6 to 2.6 mag. Observed near Orion: 50 to 80 % of F335M [1] | DERIVED, SECONDHAND | yes |
| | H2 | 2.12 um and others; 5 to 28 um | thin glowing rim behind the ionised skin | 43 to 97 % of the edge's light in F212N: 0.6 to 3.7 mag; 1 to 16 % of F335M; under 2 % of F770W | DERIVED | yes |
| | H2 | cooling | sets the temperature of dense, strongly lit edges | 8 to 61 % of line cooling | DERIVED | yes, in the temperature rule |
| | CO | 2.6 mm and shorter | the cold cloud itself | the whole radio line picture; 56 % of line cooling in a dark cloud, under 5 % at lit edges | DERIVED | yes |
| | HCO+, HCN, CS | 3 mm | dense clumps only | invisible unless that line is chosen | PRIOR | HCO+ |
| | NH3 | 1.3 cm | cold cores | same | PRIOR | later |
| | H2O, CO2, CO, CH3OH ice | 3.05, 4.27, 4.67 um, 15 um | dark bands against stars and warm dust | depth 0.6, 1.2 and 0.2 behind 12 magnitudes: 0.7 mag at 3 um, but 4.27 um is a narrow band | DERIVED | 3 species |
| | CH, CN, C2, OH | 0.31 to 0.88 um | sharp lines on starlight | 4 to 14 mA per visual magnitude: at most 0.003 % of a broad filter | DERIVED | no |
| | OH, H2O, CH3OH, SiO masers | cm | points brighter than all else | only in that line; points of up to 10^15 K | PRIOR | as points |
| **Jets, shocks** | H2 | 2.12 um, 5 to 28 um | bow shocks | often all the light outside [Fe II] | PRIOR | yes, same sheet by heat |
| | CO, SiO | mm | outflow shells, jet knots | radio only | PRIOR | CO |
| **Planetary nebulae** | H2 | 2.12 um, 5 to 28 um | globules, outer rings, bipolar waists | Ring Nebula: some 20,000 globules, about 0.1 solar mass, up to half of all its mass [2] | SECONDHAND | yes |
| | PAH | 3 to 13 um | rings outside the clumps, carbon-rich objects | mid-infrared colour | SECONDHAND [2] | yes, by C/O |
| | CO | mm | molecular shell | radio only | PRIOR | with CO |
| **Supernova ejecta** | CO | 4.6 um | knots after the reverse shock; years 1 to 3 after the blast | over 99 % of F444W light in knots of Cas A, near 1080 K [3] | SECONDHAND | yes |
| | CO, SiO | mm | cold inner ejecta | SN 1987A: 0.02 to 1 solar mass of CO, 4e-5 to 2e-3 of SiO [4] | SECONDHAND | CO |
| | dust precursors | - | holds carbon and oxygen | taken from the gas | PRIOR | in the atom budget |
| **Remnants meeting clouds** | H2, OH 1720 MHz | 2.12 um, 18 cm | shocked wall | one side's near-infrared light | PRIOR | H2 |
| **Star-forming discs** | CO | 4.7 um, mm | rotation pattern, gaps | radio picture | PRIOR | yes |
| | H2O, OH, HCN, CO2, C2H2 | 10 to 30 um | dense line forest from the inner disc | some percent of a broad band | PRIOR | no |
| | CO snow line | mm | CO vanishes below about 20 K | outer disc shape in the line | PRIOR | by the ice rule |
| **Active nuclei, tori** | H2, CO | 2.12 um, mm | torus and inflow | radio and narrow near-infrared only | PRIOR | same sheets |
| | silicates (not a molecule) | 9.7 um | - | in the dust model | - | - |
| | H2O maser | 1.3 cm | spots in the disc | points | PRIOR | as points |
| **Starburst winds** | PAH, H2, CO | 3 to 13 um; mm | cold filaments in the wind | mid-infrared wind is otherwise dark | PRIOR | same drivers |
| **Cool stars** | H-minus | visible to 1.6 um | the ordinary opacity of stars like the Sun | 99.6 % of opacity at 0.55 um at 5800 K, over 99.9 % at 4500 K, 61 % at 7500 K, 3 % at 9500 K. Without it a star has no right edge darkening | DERIVED | in star spectra; in the disc model |
| | TiO | 0.45 to 0.9 um | carves the red | about 0.4 mag in g, 0.5 in r, 0.3 in i, 0.1 in z at 3200 K, from band depths we assumed. Models with weak TiO lists gave colours off by up to 1 mag [5] | DERIVED from PRIOR, SECONDHAND | yes, from the library |
| | VO, H2O, CaH, FeH | 0.7 to 3 um | latest M dwarfs, giants, brown dwarfs | tenths of a magnitude near 1 um, steam dominates 1.4 and 1.9 um | PRIOR | with TiO |
| | C2, CN, CH | 0.4 to 0.8 um | carbon stars go deep red, G band | large for carbon stars only | PRIOR | carbon star spectrum |
| **Brown dwarfs** | H2O, CH4, NH3; Na, K | 0.6 to 5 um | T dwarfs turn blue in the near infrared | over 1 mag in H and K | PRIOR | yes, by 3 depths |
| **Giant planets** | CH4 | 0.54 to 1 um, 2.3, 3.3 um | Uranus and Neptune blue-green | Neptune would be near white | PRIOR | yes |
| | NH3, PH3, hazes | 0.2 to 0.6 um, 10 um | tan and red colours | the colour of Jupiter's belts; carrier unknown | PRIOR | as haze colour |
| **Rocky planets** | O3 | below 0.31 um; 0.5 to 0.7 um | ultraviolet edge, blue twilight | twilight loses its blue | PRIOR | yes |
| | H2O, O2 | 0.69, 0.76, 0.94 um and on | dark bands | under 3 % in visible bands, over half beyond 1 um | PRIOR | H2O; O2 only in narrow bands |
| | CO2 | 2, 2.7, 4.3, 15 um | Venus, Mars, Earth's thermal glow | infrared only | PRIOR | yes |
| | SO2 and an unknown absorber | 0.2 to 0.4 um | Venus's ultraviolet streaks | near ultraviolet only | PRIOR | as haze |
| | N2, O2 | visible | Rayleigh light, not bands; auroral N2+ blue and violet | sky colour is in the scattering already | PRIOR | aurora only |
| **Comets** | C2, CN, C3 | 0.36 to 0.56 um | green head | visible colour of the gas head. One dusty comet: under 10 % of g and r [6]; more in gassy ones and away from the nucleus | SECONDHAND | yes |
| | CO+, H2O+ | 0.40 to 0.62 um | blue straight tail | the ion tail itself | PRIOR | yes |

**Totals over a whole galaxy.** [C II] is about 0.3 % of the Milky Way's far-infrared light (SECONDHAND [7]), and CO rotation less. No molecule but the PAHs changes a galaxy's broad-band colour, apart from those inside its star spectra.

## 3. Where each one lives: cheap rules

All in `chem.py`, steady state, computed along the ray from the lighting star and **cached per octree cell**; the march only reads shares. `G` is the ultraviolet field in Habing units already dimmed by dust, `A` the extinction in magnitudes, `n` hydrogen nuclei per cm³.

| Species | Rule | Good to | Basis |
|---|---|---|---|
| H2 | `share = 1 / (1 + 3.4e-11 G f(N_H2) / (6e-17 d n))`; `d` dust relative to normal; `f` the Draine & Bertoldi 1996 shielding | front depth 20 to 30 % | formula PRIOR; its two-term form confirmed SECONDHAND [8] |
| H2 front without a ray | optical depth `0.7 ln((aG/2)^1.43 + 1)` | dust 0.1 to 10 x normal | Bialy & Sternberg 2016, SECONDHAND [9] |
| H2 light | pumped: 9 pumpings per split, 0.06 photons of 1-0 S(1) each, fixed ratios, quenched above about 1e5 per cm³ when warm; plus thermal | factor 2; ratios 30 % | PRIOR; 1-0/2-1 S(1) of 1.7 to 2 confirmed [10] |
| C+, C, CO | Nelson & Langer 1997 balance, with shielding of CO by itself and by H2 | CO front depth 0.5 magnitudes; atomic carbon a factor 3 | simple networks agree on conversion to a factor of a few and make too little atomic carbon (SECONDHAND [11]) |
| Ices | sticking against ultraviolet and heat: `stick = n x_O v / 4`, `off = 1e-3 x 1e8 G / 4 + 1e10 exp(-4800/T_d + 11.5)` | onset depth 0.5 to 1 magnitude | Hollenbach et al. 2009 balance; yield and `exp(-1.8 A)` SECONDHAND [12] |
| CO ice | the above and dust below about 19 K | 2 K | PRIOR |
| OH, H2O gas | small fixed shares, largest at the edge | factor 10 | PRIOR; use for masers and 18 cm only |
| HCO+ | 2e-5 of CO | factor 5 | OURS |
| PAH | carbon share by metals (`makers/galaxy/physics/dust/composition.ts:99`); a tenth in ionised gas | factor 2 | engine, PRIOR |
| Temperature | photoelectric and cosmic-ray heat against C+, O, CO, dust and H2 | 30 % | Bakes & Tielens 1994, Tielens & Hollenbach 1985 forms, PRIOR |
| Masers | seeded points where the parent (young star, giant, nucleus disc) and column allow; bright only in their line | statistical | OURS |
| CO in ejecta | oxygen-carbon layer, below 4000 K, after a few hundred days; again behind the reverse shock where gas has cooled below 2000 K | mass a factor 10 | SECONDHAND [3, 4], PRIOR |
| Stars | TiO, VO below 4000 K, steam below 3500 K, methane below 1300 K; carbon species instead when C/O is above 1 | - | PRIOR |
| Planets | mixing ratios constant below a freeze-out height, cut by saturation; ozone and haze layers from starlight | - | `cloud/planet-atmospheres` |

At n = 1e4 and G = 1000 the order with depth is: H2 passes half at about 0.7 magnitudes, carbon turns to CO at about 3, ice begins at 3 to 4, all as in the usual picture of such edges (DERIVED; tested).

## 4. Atoms are conserved

`partition` puts every carbon and oxygen atom in exactly one of C+, C, CO, O, OH, H2O or five ices, and every hydrogen in H or H2. The test holds the sums to one part in 10^9 at every depth.

**Order of debits.** Silicate and carbon grains first (`abundances.ts:122`, already done), then CO, then ices, and atomic oxygen last. Ices take at most 40 % of the gas-phase oxygen with their CO2 and CO, and carbon ices never more than 80 % of the CO present. PAH carbon belongs to the solid share that the engine already debits: do not debit it twice.

**In ejecta** the smaller of carbon and oxygen goes to CO first. What is left decides silicate or carbon dust.

## 5. Drivers for the tables

| Driver | Per cm³ | Sheet | Bands that need it |
|---|---|---|---|
| Warm H2 | H nuclei | (field or temperature, n, H2 share), log | 1.9 to 28 um |
| H2 pumpings | `9 x 3e-17 n² (1 - share)` | (temperature, n, share), sqrt | 1.9 to 3.5 um |
| CO | CO molecules | (temperature, n, column per velocity) | 2.6 mm to 0.3 mm |
| Hot CO | CO molecules | temperature only; 3 depths when thick | 2.3, 4.6 um |
| PAH and dust | existing dust emission | existing | 3 to 1000 um |
| Ices | water ice molecules | 3 fixed depths | 3, 4.3, 4.7 um |

The scene uses the first three with total errors given in `gas-light-tables.md` section 9.

## 6. How others draw it, and what goes wrong

No rendering paper could be opened; this section is PRIOR but for the numbers cited.

- Simulation pictures usually colour gas by density or temperature. The H2 rim then has no fixed place. **It must sit behind the ionised skin, at a depth set by columns, and be thin**: about 0.02 pc at n = 1e4.
- Real-time engines paint a rim by view angle. A real rim follows the side facing the star.
- Synthetic observations use post-processing codes with full level solves, minutes to hours a picture. A table per molecule gives the same light where columns are known.
- Procedural clouds show CO wherever density is high. Part of the molecular gas has no CO (about a quarter in the Milky Way, SECONDHAND [7]).
- Drawing thick CO as if thin makes cores far too bright. True CO pictures are flat, edges as bright as middles.
- Press pictures map F212N or F470N to a pure colour. That light is only partly H2: the rest is small grains, starlight and helium.

**Target list for our pictures**

| Feature | Shown |
|---|---|
| Ionised skin, then H2, then PAH, then CO, in that order | partly: skin first and CO last are clear; H2 and PAH overlap in projection |
| [S II] tight on the front, [O III] nearer the star | yes |
| Thin H2 rim facing the star | partly: brightest on the lit side, but broad, because the skin is seen through many folds |
| PAH brightest at the edge and fading inward | yes |
| Flat CO interior, HCO+ picking out dense gas | yes |
| Dark cloud body in visible light with stars behind dimmed and reddened | yes |
| Pillars and shadows pointing away from the star | yes, short ones |
| Free-free light only outside the cloud | yes, with the skin in front of the cloud |
| Dark ice bands on stars | not shown |
| Shocked H2 bows | not shown |

## 7. What we must build

| Piece | Exists (checked at 52648514) | Missing | Inputs, seed | Memory | Cost | Distance | Depends on | Cheapest / better |
|---|---|---|---|---|---|---|---|---|
| PAH in ionised gas | `qPAH(oh, ionised)` `makers/galaxy/physics/dust/composition.ts:99`, `dust-composition.wgsl:51` | pass the real ionised share | front position | none | none | all | nebula fronts | tenth inside / size-dependent |
| Shares per cell | - | H2, C+, CO, ice from columns to the star | density, field, dust | 2 x 8 bit pairs a cell | one ray sum per cell when built, about 60 operations a step | near, middle | field per cell | local rule with a mean column / ray sums |
| Mean shares from afar | H2 column in the gas maps `makers/galaxy/physics/gas/gas-field.ts` | CO-dark share, PDR light per area | metals, pressure | a 32 x 32 table | 1 read | far | above | - |
| H2 sheets | - | warm and pumped | - | 2 x 65 x 17 x 5 | 1 to 2 reads, infrared bands only | near, middle | `gas-light-tables.md` | pumped only / both |
| CO, HCO+ sheets | - | thick rotors | velocity gradient | 39 kB each | 1 read, radio only | all | same | CO / plus 13CO, HCO+ |
| Radio bands | registry ends at 0.8 mm (`filter-curves.json`) | 3 mm, 1.3 mm, 21 cm, 10 GHz | - | small | - | all | filters | boxes / real beams |
| Star molecules | TiO in the star library `spectra.ts:30` (measured red spectra) | spectra below about 3200 K, carbon stars, spots | T, gravity, C/O | about 20 spectra | none in the march | all | stars job, downloads | black body x band depths / library |
| Disc edge darkening | stars-close job | H-minus rule | T, pressure | none | about 15 operations | near | stars job | as is |
| Planet bands | methane and ozone cross-sections in `cloud/planet-atmospheres` | H2O, CO2, SO2; 3 depths per band | gas columns | 24 floats a gas | 6 exponentials | near | downloads | methane, ozone, water / all |
| Ice bands | - | 3 depths on dust | ice column | 3 floats | 3 multiply-adds | near, middle | shares | water / five |
| CO in ejecta | remnants job | hot CO light | layer, temperature, age | 1 KiB | 1 read | near, middle | elements job | fixed 1100 K / cooling |
| Comet gases | - | C2, CN, ions around a nucleus | production rate, distance to star | none | closed form, about 20 operations | near | small-bodies job | C2 and dust / all |
| Masers | point-source pass | seeded points with one line | parent, seed | 16 bytes each | as stars | all, one line | - | none / full |

**Build order.** 1. PAH share in ionised gas. 2. Shares per cell. 3. H2 sheets. 4. Water and methane bands. 5. Radio bands with CO. 6. Ices. 7. Comets, ejecta CO, masers.

## 8. Downloads to ask for

| What | For | Size |
|---|---|---|
| Network access to arxiv.org and `home.strw.leidenuniv.nl/~moldata` (LAMDA): CO, 13CO, C18O, HCO+, HCN, SiO, OH, H2O, NH3, C, C+, O | true collision rates | under 5 MB (PRIOR) |
| CHIANTI or PyNeb atomic data | all ions | tens of MB (PRIOR) |
| H2 full line list (Roueff et al. 2019) | every H2 line | small |
| ExoMol: TiO (Toto), VO, H2O (POKAZATEL), CH4, NH3 (CoYuTe), CO2, SO2, HCN | cool stars, planets | GB each; ask for ready cross-sections at R near 1000 instead |
| HITRAN and HITEMP: CO, CO2, H2O, O2, O3 | planets, ejecta | MB to GB |
| MoLLIST: C2, CN, CH, CaH, FeH | comets, carbon stars, M dwarfs | MB |
| Karkoschka methane table | outer planets | under 1 MB |
| Leiden ice database (LIDA) | ice band shapes | MB |
| Cool-star spectra (PHOENIX or BT-Settl below 4000 K) | red stars, brown dwarfs | ask for a low-resolution subset |

## 9. Sources

SECONDHAND, from search extracts only: [1] PDRs4All XIII, arXiv 2411.06061 (PAH 50 to 70 % of F335M near the stars, 70 to 80 % elsewhere). [2] Ring Nebula with JWST, arXiv 2308.09027, and its PAH study by Clark et al. 2025. [3] CO in Cas A, arXiv 2406.03685. [4] SN 1987A with ALMA, arXiv 1704.02324. [5] TiO and H2O in cool stars, arXiv astro-ph/0008465 (colours to 1 magnitude in the older models). [6] Comet 67P colours, arXiv 2607.20038. [7] [C II] share, arXiv 1504.03745; gas without CO, from the search that returned arXiv 1607.03488. [8] Shielding form, arXiv 1406.4129; original astro-ph/9603032. [9] arXiv 1601.02608. [10] H2 line ratios, arXiv 1405.5778 and 2205.09425. [11] Glover & Clark 2012, arXiv 1102.0670; Gong et al. 2017, arXiv 1610.09023. [12] Hollenbach et al. 2009, arXiv 0809.1642.

The search extracts mention averages over samples of other galaxies. None is used here.

## 10. Report

**Found.** Two molecules carry most of what is seen in space: PAHs and H2, and only in the infrared. Without them a cloud edge loses 0.6 to 3.7 magnitudes in the filters made for it. In visible light, molecules matter inside stars, planets and comets, where the engine should take them from spectra and band depths and not from the march. Diffuse-gas molecules (CH, CN, C2) change a broad filter by less than 0.01 % and are dropped.

**Built.** Placement rules for H2, C+, C, CO, ices and gas temperature, with every atom counted once; H2 and rotor light; the lit cloud edge in visible, H2, PAH, CO and radio; a computed ranking for edges and stars (`rank.py`).

**To build next.** The ionised share for PAHs, then molecule shares per octree cell, then H2 sheets.

**Weakest points.**
- Nothing here is READ. Rates, line strengths and most rows of the ranking marked PRIOR rest on memory.
- H2 pumping yields are good to a factor 2, HCO+ and OH shares to a factor 5 to 10.
- The scene is a still, not a flow. Star columns are followed in planes. Hydrogen fronts are in balance, which real fronts with moving gas are not.
- Four picture rounds, not five. Fine contour lines still show in the visible view, where the skin crosses the planes the volume is cut into. The near view is a crop, not a new render.
- TiO depths are assumed, not taken from a line list.
- Discs, tori, winds, ejecta, comets and planets have rules but no picture.
- Rendering research was not possible: no paper on drawing molecules could be opened.
