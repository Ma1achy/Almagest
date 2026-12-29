# 4. Star and planetary-system formation, from cloud to mature planets (22 Dec 2026)

**Labels.** R = READ in the full text, through a page reader that extracts numbers (I did not check tables by eye). A = ABSTRACT. S = SECONDHAND (search extract, or a paper quoting another). D = derived or measured here. C = read in our code. P = my prior, no source found. Source numbers [n] are listed in section 6. All evidence is Milky Way or Magellanic; no held-out galaxy is used.

**Main points**
1. A galaxy never draws discs. In a 50° view at 1080p, a 200 au disc is 1 px at 1.1 pc and 30 px at 0.04 pc; a 0.5 pc jet is 1 px at 580 pc; a 0.1 pc filament is 1 px at 116 pc (D). So the visible order on approach is dark filaments, then jets and glowing cavities, then discs. Only 0 to 2 discs normally need volume detail.
2. The present cluster clock hides star birth: `associationClock` gives weight 0 at age 0, rising to full only at 2 Myr (C). Protostars live in exactly that window. Fix this first.
3. Everything here can be a function of (seed, time) with no simulation, except gas turbulence and the detail of planetary instabilities.

## 1. Rules, from the galaxy's state and a seed

**One chain, each level drawn from the one above it.** Gas map → cloud → cluster (the one already drawn: its id, mass, age, [M/H]) → stars → each star's core, disc, jet and planets. A child never adds mass or light: the parent is debited.

| Step | Rule | Evidence |
|---|---|---|
| Galaxy total | Star formation rate from our existing gas depletion law; it stays the budget. Milky Way 2.0 ± 0.7 (or 1.65 ± 0.19) M☉/yr | S [1] |
| Where in a cloud | Σ_SFR = 0.026 Σ_gas/t_ff, cloud-to-cloud scatter 0.18 dex; about Σ_gas² if only column is known. Use as a **spatial weight only**. Applied to whole clouds it would beat the galactic depletion time by over 10× (D) | R [2] |
| Threshold | Cores appear sharply near A_V ≈ 7; core mass fraction levels off at ~15 % above A_V 15; 75 % of cores lie in filaments above 16 M☉/pc | R, A [3] |
| Filaments | Width 0.10 pc (quartile range 0.07); length ≳1 pc; ρ = ρc/[1+(r/R)²]^(p/2), p ≈ 2; hold >80 % of dense gas. Critical line mass 2c_s²/G | R, A [4,5] |
| Core spacing | Median ~0.08 pc in Aquila, 0.04 pc in Ophiuchus; not periodic | R, S [5] |
| Core masses | Log-normal, peak 0.6 ± 0.2 M☉, σ ≈ 0.5 dex, slope −1.33 above 1 M☉. Star/core ≈ 0.4 | R, A [3] |
| Core life | ~1.4 Myr at 10⁴ cm⁻³; 0.02 to 0.05 Myr at ≥10⁶; mean 1.2 ± 0.3 | R [3] |
| Clusters | dN/dM ∝ M⁻², 50 to 1000 M☉ locally; radius ≈ 1 pc (N/300)^½ (1 to 2 pc used); embedded 2 to 3 Myr, rarely gas-rich after 5 Myr; efficiency 10 to 30 % | R [6,7] |
| Multiples | 23 % at 0.2 M☉, 46 % at 1, 68 % at 2, 96 % for O stars; separation peak 25 au (M dwarf, σ 1.3 dex), 40 au (Sun-like, σ 1.5) | R [8] |

**Agreement with drawn clusters.** Draw stars from the one IMF in the cluster's own member list, then set core mass = m/0.4. Never draw cores separately. The most massive star comes from the same draw; whether nature samples randomly is disputed (S [9]). Our `mass` is a relative weight over two decades (C), not M☉. It needs a physical mass from light and age. The catalogue is also finite: for example, with 8,000 slots, 2 M☉/yr over the 72 Myr cycle implies a lightest cluster near 4,000 M☉ (D). Taurus-like groups (tens to hundreds of M☉) therefore need a second, cell-keyed draw below that cut, debited from the smooth young light.

**Birth times.** Cluster clock T starts at first collapse. Star i is born at t_i = T_form·g(u_i), with T_form ≈ 2 to 3 Myr (from the embedded lifetime) and slightly accelerating g (P). Its age is T − t_i, so one cluster shows all classes at once, as seen. At fixed T, stars with t_i > T are still cores.

**Classes** (Gould Belt: 2,966 objects; 11 % 0+I, 7 % flat, 42 % II, 40 % III, the last badly contaminated; A [10]):

| | Class 0 | Class I | Flat | Class II | Class III |
|---|---|---|---|---|---|
| Duration, Myr | 0.15 (0.13–0.26) | 0.35 (0.27–0.52) | 0.4 (0.26–0.50) | half-life 2 **assumed** | then debris |
| Alive in Milky Way (D: 4 stars/yr) | 0.6 M | 1.4 M | 1.6 M | 12–28 M | – |
| Median L, Orion (R [12]) | 2.3 L☉ | 0.87 | – | star's track | star's track |
| Mean dust disc (Orion) | 26 M⊕, 45 au | 15 M⊕, 37 au | 12 M⊕, 29 au | table below | <1 M⊕ (P) |
| Cavity full angle | 20–50° | 80–120° | – | 100–160° | – |

*Sources disagree.* Early durations scale with the assumed Class II life. If low-mass discs really last 5 to 10 Myr [11], Class 0 to flat stretch by up to ~2.5× (D). Keep one shared `clockStretch`, default 1. Orion envelope fits give half-lives of only 0.05–0.07 Myr (R [12]), shorter than the Class 0 count suggests.

**Discs at Class II** (R [13], 105 discs): log L_mm(Jy, 340 GHz, 140 pc) = −0.69 + 1.51 log M★, scatter 0.46 dex; log R_eff(au) = 2.10 + 0.49 log L_mm, scatter 0.20. With 20 K and 3.5 cm²/g (D):

| M★ (M☉) | 0.1 | 0.3 | 1 | 2 |
|---|---|---|---|---|
| Dust, M⊕ (lower limits: rings are partly opaque) | 1.2 | 6.4 | 40 | 113 |
| mm radius, au | 11 | 24 | 58 | 97 |

- Gas = 100 × dust by default; CO radius ≈ 2.5 × mm radius (R [14]).
- Close binaries: mm light 3–4× lower, radius halved, truncation at 0.2–0.5 of the separation (R [14]).
- **Lifetime:** t_d = −τ ln u, once per star. τ = 7 Myr for low mass (R [11]); half of high-mass stars lose discs by ~2 Myr (R [11]), so τ ≈ 3 Myr above 2 M☉ (D). In rich clusters τ ≲ 1 Myr (R [15]).
- **Ultraviolet:** F_FUV ≈ 1400 G₀ (ρ★/10³ M☉ pc⁻³)^½ as fallback (R [15]); better, sum over the cluster's O and B stars with 1/d² and dust. Local median without dust is log G₀ = 3.2, width 1.1 dex; dust can lower it to 0.4–2.4 (R [7]).
- **Metallicity:** outer-Galaxy clusters show 2.6× fewer discs at low metallicity; NGC 346 in the SMC shows discs surviving 20–30 Myr (S [16]). Opposite signs, so **no lifetime dependence by default**. Dust mass scales with Z (P).
- **X-rays:** log L_X = 30.37 + 1.44 log M★ (scatter 0.65 dex); accretors 2–3× fainter; plasma ~10 MK plus ≳20 MK (R [17]).

**Planets** (drawn before the disc, because they place some gaps):
- *Small, inner:* 30 ± 3 % of Sun-like stars have ~3 planets each within 400 d (R [18]); another model gives 56 (+18/−15) % for >0.5 R⊕, 3–300 d (A [19]). Draw 1 to 2 clusters per system, 2 to 4 planets per cluster, radius slope −1.3 below 3 R⊕ and −5 above, sizes alike within σ 0.3 (ln), at least 8 mutual Hill radii apart (R [19]); median spacing ~20 (R [18]). M dwarfs: ~2.5 planets each at 1–4 R⊕ (S [20]).
- *Giants:* dN/dlogP is a broken power law, +0.65/−0.65 about ~1,600 d, mass index −0.45; 27 % of stars for 0.1–20 M_J at 0.1–100 au, only 6 % above 1 M_J (R [21]). Second count: 14 per 100 stars at 2–8 au, 9 at 8–32 au (A [22]). Multiply by 10^(2[Fe/H]); small planets by 10^(0.5[Fe/H]) (R [18]).
- *Linked:* P(cold giant | inner small) ≈ 0.3; P(inner small | cold giant) ≈ 0.9 (R [18]).
- *Orbits:* e ≈ 0.05 and i ~1–2° in multis; e ≈ 0.3 and i ≳ 10° in sparse systems. Hot Jupiters 0.6 to 1 % (R [18]).

**Debris:** Sun-like detection 17 % (A [23]), but all stars may be born with a belt. M(t) = M₀/(1+t/t_c), radii dN/dr ∝ r^−1.7, M₀ log-normal with 1.14 dex width, T = 278 L^¼ r^−½ K (R [23]). Always optically thin, f < 8×10⁻³; h/r 0.02–0.12, median 0.06 (R [24]).

## 2. What is really seen

| Object | Optical | Near-IR (1–5 µm) | Mid-IR (5–30 µm) | mm | X-ray |
|---|---|---|---|---|---|
| Filament, starless core | Black against stars or nebula | Dark, faint "coreshine" rim (P) | Dark against PAH glow | Cold glow, 10 K | Absorbs soft X-rays |
| Class 0 (HH 211, L1527) | Nothing | Scattered-light hourglass or fan; H₂ and CO bow shocks; source hidden | Shocks, warm cavity walls, ices | Bright compact disc, envelope, CO shells | Mostly absorbed |
| Class I / flat | Reflection fan, HH knots | Fan plus red star | Bright star and disc | Disc and thin envelope | Hard, absorbed |
| Class II face-on (TW Hya) | Star; faint blue-grey scattered rings | Scattered rings, spirals, shadows; hot inner rim | Warm surface, silicate feature | Sharp narrow rings | Star, flaring |
| Class II edge-on (HH 30) | Two cups, dark lane, thin jet | Lane narrows; H₂ cone | Lane still present; jet in [Ne II] | Thin bright line, no lane | Star hidden, soft jet possible |
| Evaporating disc (Orion) | Teardrop: bright rim towards the O star, tail away, sometimes a black disc inside | Same in Paα; H₂ skin; PAH | PAH and dust | Compact disc, free-free halo | Star |
| Debris (Beta Pic) | Thin needle or ring, star far brighter | Same | Warm dust; "cat's tail" | Smooth narrow belt, CO clump | – |

*Table: HH 30, HH 211, L1527, Orion and Beta Pic entries follow [24,27,33–38] and NASA's L1527 page; the other cells, and all X-ray cells except star brightness, are general knowledge from memory (P).*

**Causes and measured shapes**
- *Grain sorting makes the picture.* Small grains ride high: visible surface h = 16.2 au (r/100 au)^1.219 (R [25]). Gas H ≈ 10 au at 100 au with r^1.15 (HL Tau, R [26]) to 15 au with r^1.3 (HH 30, R [27]). Millimetre grains: ~1 au in HL Tau; ≥1.5, best 4.7 au in HH 30.
- *Rings:* in all 18 DSHARP single discs (bright, large sample); 5–155 au; mostly <10 au wide, width/radius 0.05–0.2; typical contrast <20 %, extremes 97–99 %. Spirals in 3 of 18, arcs in 2 of 18 (R [28]). Two-armed spirals pitch 10–20° (R [14]). Rings start early (some Class 0/I, A [29]).
- *HL Tau:* gaps at 13, 32, 42, 50, 64, 74, 91 au, depths 4–18×. *TW Hya:* gaps at 1, 22, 37, 43 au, only 5–30 % deep (R [26,30]). *PDS 70:* planets at 22 and 34 au in the cavity, ring at 45–100 au, moon-forming disc <1.2 au (R [31]).
- *Shadows:* TW Hya's one shadow split into two, from inner rings tilted 5–7° (S [32]).
- *Jets:* 100–1000 km/s; 10–30° at launch, a few degrees beyond 50–100 au; mass flux ~10 % of accretion; knots every 2.5–5 yr close in, plus cycles of tens to thousands of years; many exceed 1 pc (R [33]). HH 211 is molecular, ~100 km/s, S-symmetric wiggle (R [34]). HH 30: 121 km/s, H₂ cone half-angle 14°, CO ~35° (R [27]).
- *Evaporating discs:* Orion atlas 178 ionised, 28 silhouettes (S/R [35]). Front radius 80–700 au, peak n_e 10⁵–10⁶ cm⁻³, wind ~13 km/s (R [36]). Within 0.2 pc of θ¹ Ori C ~90 % have a bright front; beyond it ~70 % have none. Disc radius ≈ 109 au (d/pc)^0.30 (R [37]).
- *Beta Pic:* edge-on, second disc tilted 5–6°, cat's tail ~125–265 au, bluer in mid-IR (R [38]).

**What procedural versions get wrong:** discs too thick in mm light and too thin in visible light; evenly spaced, equally deep rings; jets as smooth neon beams instead of knots and bows; envelopes that glow by themselves instead of being lit through the cavity; teardrops pointing at random; star, disc and envelope each adding full brightness; a disc on every star whatever its age.

## 3. Recommended model

All shapes are **primitives in the existing tree** (`VtPrim`), feeding the same absorption, scattering and emission terms as other dust and gas. Costs are operation counts, **not timings**.

**a. Filament and core.** Capsule along a seeded curved spine: ρ = ρc/(1+s²/R²), R ≈ 0.03 pc. The infinite-line column is closed: N ∝ ρc R/√(1+b²/R²)/sin i. Cores: Plummer spheres (p = 2, truncated), arctan column. Steer spines by the existing noise; debit the smooth cloud.

**b. Envelope.** Rotating infall (R [39]), with μ = cos θ and μ₀ the streamline's start:
ρ = ρ₀ (r/r_c)^(−3/2) (1+μ/μ₀)^(−½) [1+(3μ₀²−1) r_c/r]^(−1); μ₀ from the cubic r/r_c = μ₀(1−μ₀²)/(μ₀−μ).
Store the angular factor in one shared 2D table (r/r_c, μ): one lookup, clamped at the r = r_c singularity. Inside 2,500 au, mass follows M_env = M₀·2^(−t/t_H), infall Ṁ = M_env (M_env+M★)^½ / 2.2×10⁴ yr (R [12]). *Cavity:* multiply by a smooth step across z = C R² (the wind-shell shape, S [40]), with C set by class angle.

**c. Disc.** Two dust populations, small (scattering) and large (mm), sharing Σ(r) with different heights:
- Σ = Σ₀ (r_c/r) exp(−r/r_c) × rings; ρ = Σ/(√(2π) H) exp(−z²/2H²); H_gas = 10 au (r/100)^1.2 (T/T_ref)^½.
- H_dust(a) = H_gas·min[1, (a/a_mix)^−½], floor 0.01 r (R [27]). Turbulence sets a_mix.
- Rings: sum of 0–8 Gaussian dips in log r. Neighbour spacing Δr/r 0.2–0.5, width ≈ H, depth log-uniform but mostly shallow. Mark some dips with a planet, not all: giants are too rare to explain every ring (A [21]).
- Temperature: midplane T ≈ 150 K (r/au)^−½ L^¼ (P; gives H/r 0.024, 0.043, 0.077 at 1, 10, 100 au, D), warmer surface layer. Emission = κB(T).
- Starlight: direct star × exp(−τ★) × phase function. For smooth discs, τ★ on a cone of fixed z/r is a radial integral, stored in a shared 64×64 table: one fetch, no shadow rays. A tilted inner disc adds one analytic shadow factor in azimuth. Deep layers also need the renderer's multiple-scattering solution.

**Integration test (D, CPU, one smooth disc with one gap, 120 rays per case, thin columns only).** Closed-form segments did **not** beat well-placed points. Placement: half the samples spread by asinh distance from the star, half within ±5H of the plane crossing.

| Column error, median / worst 5 % of rays | 45° | 80° | 88° | 90° |
|---|---|---|---|---|
| 16 placed points, gas (H = 10 au) | 0.7 / 3 % | 1.3 / 6 % | 2.5 / 15 % | 3.5 / 22 % |
| 32 placed points, gas | 0.1 / 0 | 0.4 / 1 | 0.7 / 2 | 1.0 / 8 |
| 16 segments, gas | 0.3 / 1 | 1.7 / 4 | 7.5 / 49 | 10.7 / 56 |
| 16 placed points, mm dust (H = 1 au) | 0 / 1 | 0.1 / 1 | 0.7 / 6 | 3.3 / 23 |

So: treat the disc as a thin sheet (one crossing) when H is below a pixel and inclination is under ~80°; otherwise 16 placed samples, 32 edge-on. The disc must give the march its own sample positions; ordinary steps would miss it.

**d. Jet.** Ballistic knots: ejected at t_k with speed v_k along axis n(t_k), now at x = v_k (t−t_k) n(t_k), radius growing by a few degrees. A slow turn of n gives the S-wiggle; orbital motion gives mirror wiggle. Each knot is an ellipsoid with a closed Gaussian column plus a paraboloid bow at large distance. Keep 8–24 knots per lobe. Emission from the shock line tables, chosen by class: H₂, CO, SiO, [Fe II] for Class 0; Hα, [S II], [O I], [Fe II] later.

**e. Evaporating disc.** Front radius from balance (R [15]): R_IF = 1200 au (Ṁ/10⁻⁸)^⅔ (d/pc)^⅔ (Φ/10⁴⁵ s⁻¹)^−⅓. With Ṁ = 10⁻⁷ to 5×10⁻⁷, d = 0.05–0.3 pc and Φ = 10⁴⁹ this gives 56–340 au, inside the measured range (D). Ionised shell: n = n₀ cos^½θ (R_IF/r)² on the lit side (R [36]); tail: tapering cylinder pointing away from the source. Only stars with a drawn O star near enough get this. FUV-only (no front) discs get a neutral skin.

**f. Debris belt and planets.** Belt: thin torus, Gaussian in r and z; optically thin, so single scattering with a forward-peaked phase function plus thermal emission; 8 placed samples. Planets: points until they exceed a pixel, then the future planet renderer.

**Nesting in the one tree**

| Range | Frame | What appears | Made when |
|---|---|---|---|
| Galaxy to L15 (0.23 pc cell) | Galaxy, as now | Clouds, clusters, filaments | Always / by cell |
| 2 pc to 1,000 au | Star frame, same tree continued | Cores, envelopes, jets, teardrops | Within ~100–500 pc |
| 1,000 to 0.01 au | Star frame, ~10 more halvings | Disc, rings, gaps, belts | Within ~1–5 pc (0.05″ telescope view: ~4 kpc) |
| Below 0.01 au | Planet frame | Moons, rings, surface | Near planet only |

- *Precision (D):* at 0.23 pc from an origin f32 resolves 420,000 km, useless for a planet; in a star frame, 9 km at 1 au. Even f64 galaxy coordinates resolve only ~100 km at 30 kpc. Hence integer cell plus local offset, re-centred at star and planet.
- *Still one tree:* a star node is a normal child whose key continues the parent's integer path; only the origin used for GPU numbers changes. Today `encodeCellKey53` packs exactly only for levels below 16 and then falls back to hashes (C), so deeper levels need a path key (anchor id + local level + local cell).
- *No bricks* for discs or jets: the primitive is the data.
- *Fading:* weight each part by projected size, 1 to 3 px. Replace it by its own band flux in the star's point source, and by its mean column in the parent dust. Disc-reprocessed light is taken **from** the star: a surface at h/r ≈ 0.16 catches at most ~16 % (D).
- *Whole galaxy:* zero objects. All 2 million Class 0+I protostars at a mean 4–14 L☉ total only ~1–3×10⁷ L☉ (D), so put this in the cluster's infrared spectrum.
- *Generated only when near:* star frames, planet lists, rings, knots, shadows. *Always known:* cluster mass, age, total light, O stars and their ionising flux.
- *Memory:* one 96 B record per filament, core or jet group; ~200–300 B per disc including rings (estimate). A 2,000-star cluster costs about 1 MB if every star is expanded, which is never needed.

**Time: snapshot or evolution**

| Needs only the age (exact random access) | Formula |
|---|---|
| Star mass, envelope, infall | M★ = M_f(1−2^(−t/t_H)); envelope as in b |
| Brightness | Isochrone + 0.8 G M★ Ṁ/R★ (R [12]) |
| Disc mass and size | Class means early; then decline to zero at t_d; inner hole opens in the last few % of life (a photoevaporating hole clears fast once 20–40 au wide, A [41]) |
| Cavity, class, spectrum | Interpolate class table |
| Planet orbits, disc patterns | φ = φ₀ + Ω(r)t; spirals rotate rigidly with their planet |
| Jets | Knots from t_k above |
| Outbursts | Seeded slots like `associationClock`: every ~2,400 yr (Class 0), 8,000 yr (Class I) (R [42]), ~10⁵ yr (Class II, S); 2.5–6 mag; rise ~1 yr, fade decades. A burst also brightens cavity and disc |
| Belts | M₀/(1+t/t_c) |

*Needs real evolution, so approximate it and say so:* migration (smooth curve from birth radius to the final radius drawn above, finishing by t_d); giant impacts and resonance breaking (young close pairs are 70 % near resonance, 24 % at 0.1–1 Gyr, 15 % when older, A [43]: draw a break time per pair and ease between two stable layouts); turbulence and cloud collapse (blend noise states).

*Slider:* logarithmic time, −1 Myr to 10 Gyr, with separate play speeds for years (orbits, knots) and Myr (classes). It can jump and reverse. Two traps: differential rotation winds noise up without limit, so use two overlapping noise phases that reset; and at Myr-per-second speeds, orbits must blur to rings rather than flicker. `stellarTimeMyr` is the right input, but its 72 Myr cycle resets a site; let the old cluster carry on dispersing.

## 4. Checks

| Model | Must match |
|---|---|
| Census | In a synthetic Gould Belt: (0+I):flat ≈ 326:210, a third of 0+I being Class 0; protostar surface density ∝ gas² |
| Taurus vs Ophiuchus | Disc fraction 0.49 and 0.62 at 1–2 Myr; Upper Sco ~0.2 at 10–12 Myr (R [11]) |
| Orion | N ≈ 2,000; ionised fronts dominate inside 0.2 pc; front 80–700 au; tails point away from θ¹ Ori C |
| HL Tau, TW Hya | Radial mm profile: deep gaps at 13 and 32 au; shallow ones, r^−0.7 to 50 au then ~r^−6 |
| HH 30 | Cup separation 0.88″ at 0.6 µm, 0.57″ at 1.6, 0.42″ at 4.4, ~0.45″ at 7.7; mm line 0.22″ thick (R [27]). **Best single test of grain sorting** |
| L1527, HH 211 | Hourglass with dark lane and no visible star; disc radius 75–125 au by method; molecular jet, ~100 km/s knots |
| PDS 70 | Cavity with planets at 22 and 34 au, ring 45–100 au |
| Beta Pic | Needle, second plane 5–6° off, f < 8×10⁻³ |
| Planets | Kepler multiplicity, period and size histograms through a simple transit filter; giants 14 and 9 per 100 stars |
| Conservation | Total light and dust unchanged within 1 % as each part fades in |

## 5. Build order (gain per frame cost)

1. **Fix birth** (no frame cost): embedded phase in the cluster clock, physical cluster mass, per-star birth times. Young clusters start dark in visible light and bright in infrared.
2. **Filaments and cores** in clouds: large visible gain from inside the galaxy, cheap columns.
3. **Jets, bow shocks and lit cavities**: visible at 100–500 pc, few objects, strongest new "star birth" look.
4. **Evaporating discs in Orion-like regions**: small, few, striking; reuses H II physics.
5. **Star frame plus one volumetric disc** with placed samples; test on HH 30, then HL Tau.
6. **Time slider** for steps 1–5 (formulas already there).
7. **Planet lists and debris belts**, then planet frames.

Risk to test first: a disc's private sample positions inside the shared march, and deep-layer scattering edge-on. Neither was tested here.

## 6. Sources and requests

arXiv numbers. 1: Elia+22 (2211.05573), 2501.14471. 2: Pokhrel+21 (2104.04551). 3: Könyves+15 (1507.05926). 4: Arzoumanian+19 (1810.00721). 5: André+14 (1312.6232); Ophiuchus and Taurus spacing from a search extract (2001.11036, 2205.03935). 6: Lada & Lada 03 (astro-ph/0301540). 7: Fatuzzo & Adams 08 (0712.3487). 8: Offner+22 (2203.10066). 9: Weidner+ (0909.1555, 1306.1229). 10: Dunham+14, 15 (1401.1809, 1508.03199); Tobin+20 discs (2001.04468); cavity angles from 33. 11: Pfalzner+22 (2210.02420). 12: Fischer+17 (1704.05847). 13: Andrews+18 (1808.10510). 14: Andrews 20 (2001.05007). 15: Winter & Haworth 22 (2206.11910). 16: Patra+24, Guarcello+21 (2104.05840), De Marchi+24 (2412.10361). 17: Preibisch+05 (astro-ph/0506526). 18: Zhu & Dong 21 (2103.02127). 19: He+19 (1907.07773). 20: Dressing & Charbonneau 15 (1501.01623). 21: Fernandes+19 (1812.05569). 22: Fulton+21 (2105.11584). 23: Sibthorpe+18 (1803.00072). 24: Hughes+18 (1802.04313). 25: Avenhaus+18 (1803.10882). 26: Pinte+16 (1508.00584). 27: Tazaki+24 (2412.07523). 28: Huang+18 (1812.04041). 29: Sheehan+20 (2010.00606). 30: Andrews+16 (1603.09352). 31: Benisty+21 (2108.07123). 32: Debes+23 (2305.03611). 33: Frank+14 (1402.3553). 34: Ray+23 (PMC10550818). 35: Ricci+08 (0808.3336). 36: Henney & O'Dell 99 (astro-ph/9908018). 37: PDRs4All XXI, 2026 (2602.16262). 38: Rebollido+24 (2401.05271). 39: Ulrich form as given in 1804.09204. 40: Lee+00 model as quoted in 1304.0674. 41: Owen+13 (1309.0508). 42: Fischer+22 (2203.11257). 43: Dai+24 (2406.06885). L1527 radius: 1707.08697, 2306.15407, 1305.3604.

**Downloads to approve** (sizes and licences **not checked**): Orion proplyd atlas table (CDS J/AJ/136/2136); DSHARP images and profiles; Tobin+20 Orion disc table; Gould Belt YSO table (Dunham+15); Aquila core catalogue; NASA Exoplanet Archive table; JWST/HST release images of HH 30, HH 211, L1527, Beta Pic, TW Hya.

**Notes.** The page reader stored one paper PDF (Avenhaus, 5 MB) in its own session cache; I saved nothing else. Some of our cloud parameters (`clouds.json`: 20 Myr lifetime, virial values, arm ratio) are already flagged there as coming from samples with held-out galaxies; the rules above do not use them.
