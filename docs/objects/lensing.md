# Lensing by galaxies and clusters (22 Dec 2026)

Scope: lensing only. Dark matter distribution and its view are in `3-dark-matter.md`; black holes are not covered here. This adds to the earlier lensing design (not in this repo) and does not repeat it.

Tags: **READ** = seen in the paper's web page through a page-extraction tool, not by eye in the PDF, so check a number against the paper before it becomes a test. **ABSTRACT** = abstract only. **SECONDHAND** = quoted by another source or a search result. **CALC** = worked out here on the CPU (flat universe, H0 70, Ωm 0.3). Nothing was run on the GPU. Bracketed numbers refer to section 6.

## Main findings

1. **Galaxy and cluster lensing cannot be seen at a normal flying field of view.** The bend never exceeds about 0.6″ for a Milky Way, 2.5″ for a giant elliptical and 43″ for a very rich cluster (CALC, mass models in 1.4). One pixel is 220″ at 60° and 1080 lines.
2. **A nearby galaxy makes no ring.** For all three models the Einstein radius is under 0.02″ at 10 Mpc. A ring grows only once the lens is about 100 Mpc away or more (CALC). Flying past or through a halo shows no arcs. This is correct physics, not a missing feature.
3. **So the curved volume march in DESIGN.md is not needed for galaxies and clusters.** March each object straight and change direction once between objects. Keep curved paths for black holes.
4. **Arc shimmer can be removed at one sample per pixel** by filtering the source with the lens's own stretch matrix. In a CPU test, flux error for a tiny source crossing a caustic fell from 20% rms (the existing four taps) to 0.3%.
5. **The seven cluster sub-lenses in the shader are too strong.** Each has 0.16–0.38 of the main Einstein radius. In Abell 1689 a typical bright member has about 0.01, and a 300 km/s galaxy about 0.06 (CALC from [7]).

## 1. The rules

### 1.1 Galaxy lenses
- Isothermal ring: θE = 4π(σ/c)² D_ls/D_s. With D_ls/D_s = 1 that is 0.74″, 1.40″ and 2.60″ for σ = 160, 220 and 300 km/s (CALC).
- Measured total density slope: 2.078 ± 0.027, scatter 0.16 ± 0.02, 73 early types (READ [1]). Stacked weak lensing stays close to isothermal over about 3–300 kpc/h, mean σ 248 km/s (READ [2]).
- 63 SLACS lenses: θE 0.69–1.78″, axis ratio 0.51–0.97 (READ [3]). BELLS: 25 grade A, θE 0.49–1.82″ (READ [4]).
- Abundance: dn = φ*(σ/σ*)^α exp[−(σ/σ*)^β] β/Γ(α/β) dσ/σ, with φ* 0.008 h³ Mpc⁻³, σ* 161 km/s, α 2.32, β 2.67. Flattening: 1−q is Rayleigh with scale 0.38 + 5.7×10⁻⁴σ (km/s), cut at q = 0.2 (READ [5]). Both signs are as printed, but they give a mean q of about 0.53 and flatter massive galaxies (CALC), unlike SLACS. A minus sign would give 0.65–0.74. Until settled, use the galaxy's own shape.
- External shear: log-normal, mean 0.05, scatter 0.2 dex, random angle (READ [6]). Use it only for neighbours that are not modelled.

### 1.2 Clusters
- Einstein radii at source z = 2 for about 10,000 SDSS clusters: log-normal, mean log₁₀θE 0.73, width 0.316 (READ [8]). That gives a median of 5.4″, with 3.5% above 20″ and 0.9% above 30″ (CALC). The famous clusters are the extreme tail.
- Member galaxies: σ = σ_ref (L/L_ref)^α with α 0.27–0.28 and scatter 27–45 km/s, and r_cut ∝ L^β with β 0.64–0.66. Equivalently r_cut ≈ 10.1 kpc (σ₀/220)^2.43 and M ≈ 3.5×10¹¹ M☉ (σ₀/220)^4.43 (READ [9]).
- Use several smooth clumps with cores plus all bright members. Abell 2744 needs five halos, 407–906 km/s, cores 2–67 kpc (READ [10]).

### 1.3 Substructure, planes, microlensing
- Projected substructure fraction near the ring: median 2%, 90% range 0.6–7%, from 7 quads (READ [11]). Direct detections: 3.5×10⁹ M☉ in J0946 (READ [12]) and 10^8.96 M☉ in SDP.81 (READ [13]).
- Subhaloes: d²N/dm dA ∝ m^−1.9 with truncated NFW profiles, r_t ≈ 1.4 kpc (M/10⁷)^⅓ (r/50 kpc)^⅔ (READ [14]). They change point-image fluxes and barely move arcs, so include only those above about 10⁸ M☉.
- Line-of-sight planes: treat massive ones exactly and the rest as fixed shear matrices computed once (READ [15]). In simulation, foreground and background matter adds only a few percent on average for strongly lensed rays (READ [16]).
- About one strong lens in 40–80 should have a second source plane (READ [17]).
- Milky Way bulge microlensing: optical depth 1.36×10⁻⁶ exp[0.39(3°−|b|)], rate 13.4×10⁻⁶ per star per year at |b| = 3° (READ [18]). At any moment about one star in a million is clearly brightened. The ring is about 0.7 mas for half a solar mass (CALC), so only the brightness change shows.
- Einstein Cross images A–D changed by 0.50, 0.15, 0.65 and 0.35 mag in the 1999 season (SECONDHAND [19]). Apply this to the quasar, not to extended arcs.

### 1.4 Where lensing appears (CALC, distant source)
Einstein radius against distance to the lens:

| Lens model | Largest bend | 10 Mpc | 100 Mpc | 300 Mpc | 1 Gpc |
|---|---:|---:|---:|---:|---:|
| Milky Way type (halo 1.2×10¹², stars 6×10¹⁰ M☉) | 0.57″ | <0.02″ | 0.29″ | 0.39″ | 0.49″ |
| Giant elliptical (halo 2×10¹³, stars 3×10¹¹) | 2.5″ | <0.02″ | 0.61″ | 1.4″ | 1.7″ |
| Rich cluster (1.3×10¹⁵, central galaxy 10¹²) | 43″ | <0.02″ | 0.84″ | 15″ | 40″ |

Spherical NFW halos, face-on disc, Hernquist bulge; not run through the project's TypeScript. The shift of a source is bend × D_ls/D_s. For a galaxy's own stars 10 kpc behind its mid-plane seen from 300 kpc, that is 0.02″ for the Milky Way model.

### 1.5 How common lenses are

| Survey | Count | Per deg² | Tag |
|---|---|---:|---|
| All lenses, σ > 100 km/s, source i < 27 (model) | 11 million, whole sky | ~270 | READ [5], density CALC |
| COSMOS-Web, JWST | over 100 in 0.54 deg² | ~185 | READ [20], density CALC |
| Euclid Q1, grades A+B | 497 in 63 deg² | 7.9 | READ [21], density CALC |
| Euclid Q1, grade A | 250 | 4.0 | READ [21], density CALC |
| Giant arcs, length/width > 10, 1σ / 3σ | 1275 / 346 in 15,000 deg² (model) | 0.085 / 0.023 | ABSTRACT [22], density CALC |
| Lensed quasars, 1–20″ separation | 26 of 50,836 quasars | – | READ [23] |

- Euclid forecasts disagree: 170,000 in Collett's abstract, 280,000 in the same paper's conclusion, and over 100,000 from the Q1 team.
- 56% of modelled Q1 lenses have θE between 0.5″ and 1.0″ (READ [21]). Most COSMOS-Web candidates are below 1″ (READ [20]).
- At JWST depth, a Hubble-Ultra-Deep-Field-sized frame (11 arcmin²) should hold a lens about half the time (CALC).
- **Never place lenses by hand.** Give every galaxy its mass and bend whatever lies behind it. The chance that a source sits inside a ring is n π θE²: about 4% for θE = 1″ and 50 sources per arcmin² (CALC). Matching the table is then a test of the whole universe model.

## 2. The shapes, and what goes wrong

- **Doubles, quads, rings, arcs.** Source position against the caustic decides. Quads are about 15% of lensed quasars and 30% of lensed supernovae (READ [6]). SQLS found 4 of 26 (READ [23]).
- **Arcs are not brighter per pixel than their source.** Lensing changes area, not surface brightness. For an isothermal lens an arc is as thick as the source and only longer.
- **The lens hides the arcs.** Its own light covers them, and its dust reddens them slightly: median difference between images E(B−V) 0.04–0.06 mag, but 0.9 and 3.0 mag in two gas-rich spirals (READ [24]). In clusters, diffuse starlight is roughly 5–20% of the stars (SECONDHAND [25]) and belongs in front of the arcs.
- **Individual stars.** Over 40 magnified stars were seen in Abell 370's Dragon Arc at z = 0.725 (ABSTRACT [26]). Near a cluster critical curve the mean magnification is about 155/θ(″), and intracluster stars break it into peaks of 10³–10⁴ (READ [27]).
- **Common mistakes in renderers:** magnification applied to surface brightness; stars smeared into arcs; one strength for sources at every distance; the lens bending its own light; rings around nearby galaxies; warping the finished image, which also bends the foreground.

## 3. Recommended model

### 3.1 Mass to deflection

| Part | Formula | Work per evaluation (estimate) |
|---|---|---|
| Galaxy, near-isothermal ellipse | Existing NIE: one square root, one atan, one log | ~60 operations |
| Galaxy, free slope | α = (2b/(1+q)) (b/R)^(t−1) Ω. Ω₀ = e^{iφ}; Ωₙ = −f (2n−(2−t))/(2n+(2−t)) e^{2iφ} Ωₙ₋₁; f = (1−q)/(1+q) (READ [28]) | ~12 per term, plus a power |
| Cluster member | Truncated isothermal (dPIE): f(R) = [√(a²+R²) − a − √(s²+R²) + s]/R, times a constant (READ [29]) | ~45, two square roots |
| Elliptical NFW or Hernquist | Sum of cored ellipsoids: 16 and 13 terms for 1%, 44 and 41 for 10⁻⁴ (READ [30]). Bake it to a map | ~300–700 |
| Existing spherical halo, bulge, disc | `fields.ts`, `mass.ts`: the exact reference | Bake it |

- Power-law terms for an error below 10⁻³ in Ω in 32-bit arithmetic: 1 at q = 0.9, 2–3 at 0.7, 4–5 at 0.5, 6–7 at 0.35 (CALC).
- `fields.ts` has only circular profiles. Do not take ellipticity from `halo.q`: its own comment says that potential can imply negative density. **An elliptical mass profile is the main gap in the existing code.**
- dPIE papers differ on what σ means. In the Limousin/Elíasdóttir convention, measured σ ≈ 0.85 σ_dPIE (READ [29]); in Bergamini's, σ₀ = √1.5 σ_LT (READ [9]). Store mass and radii, not σ.

### 3.2 Many cluster members cheaply
Split the lens plane into tiles. Evaluate nearby members exactly and replace the rest with one fitted polynomial per tile. CPU test: 225 members, 1080p, 0.1″ pixels, 16×16 tiles (CALC):

| Exact radius (tile half-diagonals) | Exact members, mean / max | Max error, linear | Quadratic | Cubic |
|---:|---:|---:|---:|---:|
| 2 | 0.2 / 6 | 1.0 px | 0.22 px | 0.068 px |
| **4** | **0.8 / 11** | 0.40 px | **0.037 px** | 0.006 px |
| 8 | 3.2 / 26 | 0.12 px | 0.007 px | 0.0004 px |

Use the bold row. It meets DESIGN.md's 0.05 px limit with 12 numbers per tile and under one exact member per pixel on average, instead of 225. Smooth clumps are evaluated separately. Fix the tiles to the lens plane, not the screen, so they survive camera moves and are rebuilt only when the mass or viewing direction changes. The test did not check continuity at tile borders; share edge samples or overlap the tiles.

### 3.3 Arcs without shimmer
Compute the 2×2 stretch matrix A = ∂β/∂θ analytically with the bend. Store source galaxies as a few Gaussians, and widen each by the pixel seen through A:

**C = C_source + σ_pixel² A Aᵀ, value = I₀ √(det C_source/det C) exp(−½ dᵀC⁻¹d)**

One evaluation per Gaussian, no extra rays, finite on the critical curve because C_source is never zero. For picture-based sources, use the same ellipse for anisotropic lookup; this extends ray differentials (READ [31]).

CPU test, flux error rms, elliptical lens with 60 px ring, pixel filter σ 0.5 px (CALC):

| Case | 1 tap | Existing 4 taps | One stretched Gaussian |
|---|---:|---:|---:|
| Source σ 0.3 px, crossing a caustic | 2.0% | 0.4% | 0.1% |
| Source σ 0.1 px, crossing a caustic | 55% | 20% | 0.3% |
| Source σ 0.1 px, inside the caustic | 32% | 12% | 0.07% |

- At σ 0.1 px, the frame-to-frame pixel change (relative to peak) fell from 1.1 to 0.01 at the crossing.
- Splitting into 4 or 16 stretched taps was worse (12% and 7%), because they no longer sum to the same pixel filter.
- Limits: one lens, Gaussian sources, two crossing paths. Test cusps, clusters and two-plane lenses next.
- **Temporal reuse:** a lensed image moves by A⁻¹ times the source motion. Reprojection using the lens's depth is wrong for the background. Give it its own motion vector, and reject history where |det A| is small.

### 3.4 Point sources
- At lensing distances ordinary stars are not resolved. The real list is short: quasars, supernovae, compact star clusters and rare magnified stars, probably under a few hundred per view (estimate). **Solve them on the CPU or in one small compute pass.** DESIGN.md's rebuild of the whole star raster is not needed for galaxy lenses.
- Method: map a triangle mesh to the source plane, keep triangles containing the source, split those where det A changes sign, then refine (READ [32]). CPU test, 1500 sources: 9% had a wrong image count with 4 cells across θE, 0.7% with 8, none with 15 (CALC). Start at 16.
- Flux = |μ| × source flux × that path's dust. Cap μ by the source's physical size, never by a fixed number.
- Microlensing: a seeded random brightness curve per image from a small library of maps. Map codes take about 0.8 s for 2000² pixels on an A100 (READ [33]), so bake them.
- Time delay: Δt = (1+z_l) D_l D_s/(c D_ls) × [½|θ−β|² − ψ]. The factor is 141 days per arcsec² for J1004 and 106 for Refsdal (CALC). Variable images must not flicker in step.

### 3.5 In the octree, with a moving camera
1. **Gate.** Skip the lens if (largest bend × D_ls/D_s) / pixel angle is below 0.05. At 60° and 1080 lines the limit is 11″, so every galaxy is skipped and only massive clusters can pass. No visible pop, because the shift is subpixel at the switch.
2. **March each object straight,** front to back, with the usual octree traversal. A lens galaxy's stars, gas and dust use the unbent ray.
3. **Bend once** as the ray leaves the object, then continue with the new origin and direction. Later lenses use the already displaced ray, as `planes.ts` does. Carry A along.
4. **Everything behind uses the same ray:** octree galaxies, distant catalogue galaxies, sky. Choose octree level from the smaller axis of the stretched footprint. Highly magnified sources need finer data than their distance suggests, so prefetch by magnification.
5. **Camera inside a halo:** use only the mass in front. The gate normally removes it.
6. **Precision.** 32-bit direction components near 1 step by 0.012–0.025″ (CALC), a quarter to half of a 0.05″ pixel. Keep angles as small offsets from the lens centre, never as absolute unit vectors.
7. **Any "stronger lensing" slider must be labelled as exaggerated** and off by default.

### 3.6 Cost at 1080p
Estimates from operation counts at an assumed useful rate of 1 trillion operations per second, **not measurements**.

| Work | Per affected pixel | Full screen |
|---|---:|---:|
| Gated off | none (one test per object) | ~0 |
| One galaxy lens with stretch matrix | ~100–120 ops | ~0.2 ms |
| Cluster, 225 members, direct | ~10,000 ops | ~21 ms, too slow |
| Cluster, tiled, plus 5 clumps | ~400–600 ops | ~1 ms |
| Rebuild cluster tiles (only on change) | – | ~1.3 ms |
| Lensed source, 6 Gaussians | ~150 ops | ~0.3 ms |

Galaxy lenses cover few pixels, so their true cost is far lower. A full-screen cluster may exceed DESIGN.md's 0.65 ms allowance for plane transport; measure it first.

## 4. Checks

SLACS, BELLS and the named lenses are all more than 2.6° from every held-out galaxy (CALC, all 96 positions).

| System | Published | Quick check here (CALC) |
|---|---|---|
| J0946+1006, z 0.222 / 0.609 | σ_SIE 287 ± 5 km/s; rings 1.43 ± 0.01″ and 2.07 ± 0.02″ (READ [17]) | 1.42″; second ring 2.04″ for source z = 3.1 |
| Einstein Cross, z 0.0394 / 1.695 | θE 0.89″, M 1.54×10¹⁰ M☉ (READ [34]). Image positions in CASTLES (READ [35]) | 1.61×10¹⁰; image radii 0.94, 0.97, 0.76, 0.89″ |
| Cosmic Horseshoe, z 0.444 / 2.379 | θE 5.08″, M 5.45×10¹² M☉, σ_e 366 ± 6 km/s (READ [36]); ring spans about 300° (READ [37]) | 5.33×10¹² |
| Abell 2744, source z = 2 | 23.2 ± 2.3″ holds 7.7 ± 1.1×10¹³ M☉; whole cluster 27.7″, 1.07 ± 0.15×10¹⁴ (READ [10]) | 8.1×10¹³; 1.15×10¹⁴ |
| Abell 1689, z 0.18 | about 45″, 1.91 ± 0.27×10¹⁴ M☉; clumps 1213 and 543 km/s (READ [7]) | 1.75–1.84×10¹⁴ for source z 2–5 |
| Abell 370, z 0.375 | 39″ at source z ≈ 2; giant arc z = 0.725; best models still miss by 0.66–0.78″ (READ [38]) | Ring at the arc's redshift about 0.60 of that at z = 2, isothermal |
| SDSS J1004+4112, z 0.68 / 1.734 | Delays A–C 825.23 ± 0.46, B–C 782.20 ± 0.43, D–C 2458.47 ± 1.02 days (ABSTRACT [39]). Magnifications 29.7, 19.6, 11.6, 5.8, 0.16 (READ [40]) | An older model predicted A–D 1218 days; the measured delays imply 1633 |
| MACS J1149 / SN Refsdal, z 0.542 / 1.489 | Measured SX–S1 376.0 (+5.6/−5.5) days, flux ratio 0.30 (ABSTRACT [41]). A model gave 361 (+20/−27) (READ [42]) | Tests delay and magnification together |
| SDP.81, z 0.299 / 3.042 | Ring 1.55″, magnification about 11 (READ [43]) | σ 257 km/s. The mass in [13] did not match a simple isothermal scaling; settle its definition first |

Order of tests:
1. Closed forms against `fields.ts`, plus curl and divergence.
2. Mass inside the ring (table above).
3. Einstein Cross image positions. Positions only: optical fluxes are microlensed.
4. J0946 with two planes.
5. A bent uniform sky stays uniform.
6. A tiny source crossing a caustic in motion: flux error below 1%.
7. A fly-through at 60° looks the same with lensing on and off.
8. Lens counts per deg² against 1.5.

## 5. What to build first

1. **Physical galaxy lens for the background sky.** Bend from the galaxy's own mass, real distances, the gate, small-offset angles. Extends `mass.ts` and `planes.ts`, and replaces the pixel-space Einstein-radius slider and its distance floors.
2. **Stretch-matrix filter for lensed galaxies.** Largest visible gain for the cost: it removes shimmer and three of four taps.
3. **Elliptical profiles** in `fields.ts`: NIE, power law, dPIE. Test against numerical integration.
4. **Real clusters:** clumps plus members by the scaling rules, tiled. Replaces the seven fixed sub-lenses. Abell 2744 first.
5. **Bend between octree objects** (3.5), with motion vectors for lensed background.
6. **Short point-source list** with several images, delays and microlensing.
7. **Later:** subhaloes, magnified stars in arcs, second source planes.

Drop from the earlier plan: curved marching for galaxy and cluster halos, and the full star-raster rebuild for galaxy lenses. Both remain relevant for black holes.

**Open:** the sign in Collett's flattening rule; the GPU timings; filter behaviour at cusps and across two planes; whether the project's own mass model reproduces the SLACS slope of 2.08 (not tested).

## 6. Sources

arXiv numbers open at arxiv.org/abs/.

**1** Auger 2010, 1007.2880 · **2** Gavazzi 2007, astro-ph/0701589 · **3** Bolton 2008, 0805.1931 · **4** Brownstein 2012, 1112.3683 · **5** Collett 2015, 1507.02657 · **6** Oguri & Marshall 2010, 1001.2037 · **7** Limousin 2007, astro-ph/0612165 · **8** Zitrin 2012, 1105.2295 · **9** Bergamini 2019, 1905.13236 · **10** Furtak 2023, 2212.04381 · **11** Dalal & Kochanek 2002, astro-ph/0111456 · **12** Vegetti 2010, 0910.0760 · **13** Hezaveh 2016, 1601.01388 · **14** Gilman 2020, 1908.06983 · **15** McCully 2014, 1401.0197 · **16** Hilbert 2007, astro-ph/0703803 · **17** Gavazzi 2008, 0801.1555 · **18** Mróz 2019, 1906.02210 · **19** Woźniak (OGLE), astro-ph/9904329, via search · **20** COWLS 2025, 2503.08777 · **21** Euclid Q1 2025, 2503.15324 · **22** Boldrin 2012, 1209.2709 · **23** Inada 2012, 1203.1087 · **24** Falco 1999, astro-ph/9901037 · **25** Montes & Trujillo, search summary of 1710.03240 and follow-up · **26** Fudamoto 2024, 2404.08045 · **27** Kelly 2018, 1706.10279 · **28** Tessore & Metcalf 2015, 1507.01819 · **29** Elíasdóttir 2007, 0710.5636 · **30** Oguri 2021, 2106.11464 · **31** Igehy 1999, graphics.stanford.edu/papers/trd · **32** Keeton 2001, astro-ph/0102340 · **33** GPU microlensing code 2025, 2506.02114 · **34** van de Ven 2010, 0807.4175 · **35** CASTLES, lweb.cfa.harvard.edu/castles/Individual/Q2237.html · **36** Horseshoe black hole paper 2025, 2502.13788 · **37** Belokurov 2007, 0706.2326 · **38** Lagattuta 2019, 1904.02158 · **39** Muñoz 2022, 2206.08597 · **40** Oguri 2010, 1005.3103 · **41** Kelly 2023, 2305.06377 · **42** Grillo 2016, 1511.04093 · **43** ALMA SDP.81 2015, 1503.02652

Rendering background: the *Interstellar* renderer kept stars as points and traced a beam twice the pixel spacing, with brightness varying by at most about 2% (READ, 1502.03808). Bruneton's real-time black hole used a 512×512 bend table, 2.6–4.1 ms for stars at 1080p on a GTX 960, with some flicker left (READ, 2010.08735). Neither is a galaxy lens. One search found no published real-time galaxy-lens renderer with this filtering, which is weak evidence of novelty.

**Downloads to ask for** (none requested; sizes and licences not checked): CASTLES positions and fluxes; the Abell 2744 model of [10] and its image list; the Euclid Q1 and COWLS catalogues; public Hubble Frontier Fields lens maps for Abell 370, Abell 2744 and MACS J1149.

**Dark matter sources met on the way:** [2], [11]–[14], and Robertson 2020, 2002.01479 (halos of 10¹²–10¹⁴ M☉ dominate high magnification for sources at z = 2; ABSTRACT).

**Process note:** nine early requests went to PDF links. Seven of those PDFs were saved automatically in the session's tool-results folder, against the no-download rule. They were not used; the web versions were read instead.
