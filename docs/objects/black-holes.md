# Black holes, accretion discs, microlensing: physics and rendering (22 Dec 2026)

Tags: READ = text or table seen in the paper · ABS = abstract only · SEARCH = search summary only · CALC = computed here on the CPU in double and single precision, no files saved · MEM = standard result from memory, check before use · EST = my estimate. Bracketed numbers are the sources in section 8. Lengths in r_g = GM/c² (1.477 km per solar mass), λ = L/L_Edd.

Builds on `universe/DESIGN.md` §11 (media, observers, validation list) and `lensing/DESIGN.md`, and does not repeat them. **Three changes to those plans:**
1. Kerr rays need about **14–20 steps, not 200–600** (§3.1). No 128–256 MB per-pixel cache and no 4D table is needed.
2. Seen in visible light, a real quasar or X-ray binary disc is **blue-white and only mildly lopsided** (§2). The strong g⁴ asymmetry belongs to total light and to cool discs.
3. A real-time frame is longer than an inner orbit for stellar black holes, so their inner discs must look **smooth**, not swirling (§2).

## 1. Rules: how many, how big, how bright

**Geometry** (CALC, Page–Thorne disc; T scales as (λ/m)^¼, m in solar masses; multiply by the colour correction f)

| spin a | ISCO | efficiency | peak T for m = 1, λ = 1 | peak at r | half the power inside r |
|---|---|---|---|---|---|
| 0 | 6.00 | 5.7% | 1.25×10⁷ K | 9.6 | 31 |
| 0.5 | 4.23 | 8.2% | 1.52×10⁷ K | 6.6 | 21 |
| 0.9 | 2.32 | 15.6% | 2.17×10⁷ K | 3.4 | 10 |
| 0.998 | 1.24 | 32% | 3.51×10⁷ K | 1.6 | 4.3 |

- f = 1.4–2 for λ = 0.01–1 (ABS [1]); fit f = 1.74 + 1.06(log T_eff − 7) − 0.14(log Q − 7) − 0.07(log m₀ − 5), cgs (READ [1]).
- Shadow diameter 9.6–10.4 r_g for any spin or view (READ [2]).
- Each further image of the flow is thinner by e^−γ: 4% for a = 0, up to 13% on one side at maximum spin (READ [3]). All rings n ≥ 1 together hold about 10–20% of the light at 1.3 mm (READ [3]).

**Flow type from λ**

| λ | Flow | Spectrum |
|---|---|---|
| < ~0.01 | hot, thick, transparent; any thin disc is cut off at a radius that grows as λ falls (READ [4]) | radio–mm synchrotron, weak X-rays, steady jet |
| ~0.01–0.3 | thin disc + warm layer + hot corona | UV bump; X-ray power about 0.02 L_Edd whatever λ is; corona 100 keV; warm layer 0.2 keV, Γ 2.5; X-ray Γ 1.8 at λ 0.05, 2.2 at λ 0.5 (READ [5]) |
| > ~0.3 | slim disc, strong wind | flattened peak. Solutions exist [6]; I did not extract numbers |

The 0.01 and 0.3 edges are conventions (MEM). They are soft and show hysteresis in X-ray binaries. X-ray binary states: thermal = disc over 75% of the 2–20 keV flux; hard = power law over 80%, Γ 1.4–2.1; steep power law = Γ > 2.4 (READ [7]).

**Mass from the galaxy**
- Classical bulge or elliptical: M = 0.49% (+0.06 −0.05) × 10¹¹ × (M_bulge/10¹¹)^1.16±0.08, scatter 0.29 dex (READ [8]).
- That sample contains held-out M81 and NGC 4594. I refitted its table with an approximate version of its cuts: dropping the two moves the normalisation by about +3.5% and the slope by under 0.01 (CALC). Use **0.50%, slope 1.15, scatter 0.30 dex**.
- Pseudobulge: no useful trend. log M = 6.9 ± 0.5 for 16 objects with NGC 1300 and 4736 dropped (CALC from [8]).
- Dwarfs: a high fraction of 10⁹–10¹⁰ M☉ galaxies host holes under 10⁵ M☉ (ABS [9]).
- Spin: many accreting holes spin fast; slower ones appear above 3×10⁷ M☉ (ABS [10]). X-ray selected, so biased to high spin.

**How often active** (z ≈ 0, per log λ): ξ = ξ* / [(λ/λ*)^δ1 + (λ/λ*)^δ2] (READ [11])

| Hosts | log λ* | δ1 | δ2 | log ξ* | share above λ (CALC) |
|---|---|---|---|---|---|
| blue + green, efficient | −1.84 | 0.47 | 2.53 | −1.65 | 5% > 10⁻³; 0.5% > 10⁻²; 0.003% > 0.1 |
| red, inefficient | −2.81 | 0.41 | 1.22 | −2.13 | 1.4% > 10⁻⁴; 0.25% > 10⁻³ |

- **Do not extend the blue law below ~10⁻⁴**: it passes 100% near 10⁻⁵·⁵. Put the remainder in a quiet lognormal (Sgr A* is at about 1.5×10⁻⁹, from [12]).
- Radio-loud (L₁.₄ > 10²³ W/Hz): fraction ∝ M*^2.5, near zero below 10¹⁰ M☉, over 30% at 5×10¹¹ (ABS [13]).
- Flicker: damped random walk, τ = 107 (+11 −12) d × (M/10⁸)^0.38 (READ [14]).
- Tidal disruptions: 3.2×10⁻⁵ per galaxy per year at 10¹⁰ M☉; red, green, blue hosts 3.7, 7.4, 1.6×10⁻⁵; cut off above ~10^7.5 M☉ (ABS [15]).

**Structure**

| Part | Rule |
|---|---|
| Broad lines | log(R_Hβ / light-day) = 1.527 + 0.533 log(λL_5100/10⁴⁴), scatter 0.19 dex (READ/ABS [16]). 3C 273 resolved: thick rotating disc, half-opening 45°, mean radius 0.12 pc, inner 0.03 pc (READ [17]) |
| Dust edge | R_d = 0.4 pc × L₄₅^½ at 1500 K (READ [18]) |
| Torus | 5–15 clouds along an equatorial ray, each τ_V 30–100, density as 1/r to 1/r², outer/inner 5–10, soft edges (ABS [19]) |
| Covered sky | ~85% for λ < 10^−1.5, ~40% above (READ [20]). BAT-selected sample; I have not checked it for held-out members, so treat as provisional |
| Winds | > 10⁴ km/s in ≥ 35% of Seyferts (SEARCH [21]) |
| Jet | M87: z ∝ r^1.73 out to 2.5×10⁵ Schwarzschild radii, then a cone (READ [22]); angle < 18.6° from the fastest knots (READ [23]) |
| Lobes | Cen A: ~5 kpc inner, ~500–650 kpc outer, jet ~10⁴³ erg/s; sources differ (SEARCH [24]) |

**Stellar holes.** Milky Way model: 1.2×10⁸ single (mean 14 M☉) and 9.3×10⁶ in binaries (ABS [25]). Only ~1300 are X-ray transients (ABS), scale height 0.12 kpc near the Sun (READ [26]). Above 2×10³⁵ erg/s: ~135 low-mass and ~55 high-mass X-ray binaries of all kinds, heights 410 and 150 pc; low-mass follow the bulge, high-mass follow the arms (READ [27]). The 5–10 brightest set the Galaxy's X-ray look (ABS). So: remnants from star cells, active binaries as a seeded list of a few hundred.

## 2. What it looks like, and what films get wrong

| Object | M (M☉) | r_g | Shadow (CALC) | One orbit at 6 r_g |
|---|---|---|---|---|
| Cygnus X-1 | 21.2 ± 2.2, 2.22 kpc (ABS [28]) | 31 km | 0.001 µas | 9.6 ms |
| Sgr A* | ~4.3×10⁶ | 0.042 AU | 53 µas | 33 min |
| Cen A | 5.5 ± 3 ×10⁷ (READ [29]) | 0.54 AU | 1.5 µas | 7 h |
| 3C 273 | 3×10⁸ (READ [17]) | 3 AU | 0.06 µas | 38 h |
| M87* | 6.5 ± 0.7 ×10⁹ (ABS [30]) | 64 AU | 40 µas | 34 d |

- **Colour.** Disc peaks (λ 0.1, a 0, before f): 10 M☉ 4×10⁶ K; 10⁸ M☉ 7×10⁴ K. Visible light sits on the blue tail of all of these, so the hue is one fixed blue-white. Orange discs are film choices. Interstellar used 4500 K, a = 0.6, and left out the Doppler shifts (READ [31]).
- **Beaming in visible light.** On that tail I_ν ∝ g T, so brightness follows g, not g⁴. Edge-on ring at 6 r_g, bright side over dim side at 550 nm (CALC): total light **81**; at 4500 K **3800**; at 10⁵ K **3.7**; at 10⁶ K **3.1**. Integrating the real band spectrum gives this for free. An RGB × g⁴ shortcut is badly wrong.
- **Glare.** Visible surface brightness is 66× the Sun's at 3×10⁴ K and 3500× at 10⁶ K (CALC). At an exposure that shows the disc, stars and galaxy vanish. The existing lens PSF should then dominate the picture.
- **Motion.** For Cyg X-1 a 1/60 s frame exceeds an orbit inside 8.7 r_g (CALC). Average the noise over the exposure. M87* is frozen without a time slider.
- **Quiet holes** (nearly all) show only a lensed star field. Sgr A* at 1.3 mm is a thick ring with a dim centre; in visible light it is almost nothing, plus dust from Earth. Its infrared flares circle at 6–10 r_g in about 45 ± 15 min (ABS [32]).
- **EHT pictures are blurred to ~20 µas.** A sharp thin ring is a simulation, not a photograph.
- **NGC 1068 is disputed:** a thin 0.24 pc ring that cannot hide the nucleus (ABS [33]) against a thick, nearly edge-on disc plus polar dust (ABS [34]). Use disc plus polar wind, not a smooth doughnut.

## 3. Rendering the curved light

### 3.1 The integrator (derived and tested here)
With u = 1/r, n = unit direction (x, y, cos θ), Mino time τ, photon energy 1, constants λ_z and η:

    k  = η + (λ_z − a)²,  q = η + λ_z²
    u″ = u [ (a² − λ_z² − η) + 3k u − 2a²η u² ]
    n″ = −(q + 2a² n_z²) n + a² n_z ẑ
    φ′ = a [1 + u²(a² − aλ_z)] / (1 − 2u + a²u²) − a      then rotate n by φ about the spin axis

- **Why it is cheap:** no square roots, no turning-point logic, no pole singularity. Infinity is a finite distance away (u = 0). a = 0 is the same code. Position is r·n, so a disc crossing is n_z = 0 and any octree lookup works.
- **Method:** Nyström RK4, 3 evaluations a step, h = (2/N)/√(1 + q/4 + 4.5 k u). End with 3 Newton corrections onto u = 0. Capture when u nears the horizon.

30,000 random rays within ±15 r_g, (a, i) = (0.9, 60°), (0.998, 85°), (0.5, 20°). Error is in screen units (CALC):

| N | mean steps | 99% of rays | median error | 99% error | shadow edge error |
|---|---|---|---|---|---|
| 10 | 13.5 | ≤ 35 | 0.0033 r_g | 0.008 | 0.0005 |
| 15 | 20 | ≤ 52 | 0.0006 | 0.0015 | not run |
| 20 | 27 | ≤ 70 | 0.0002 | 0.0005 | 0.00002 |

- With a 600-pixel shadow one pixel is 0.017 r_g: N = 10 is within half a pixel for 99% of rays, N = 15 within 0.1. **f32 matched f64** down to about 10⁻⁵ r_g.
- Checks: six rays agree to 1.5×10⁻⁵ with an independent Kerr–Schild integration (142–188 steps at tight tolerance); a = 0, b = 10 gives the exact 0.590396; the edge matches `compact.ts` `kerrBoundary`.
- **Two traps.** (1) A backward ray needs the spin sign, or screen x, flipped relative to the photon's own constants. The wrong sign mirrors the shadow. (2) At a = 0.998 the edge was off by 0.003 r_g at every N, I think because my capture test sat 2% outside the horizon. Test closer.
- Only φ′ is singular at the horizon. A camera that crosses it needs the Kerr–Schild angle (add a dr/Δ).

**Alternatives**

| Method | Finding |
|---|---|
| Two small tables, a = 0 only | 512² + 64×32 texels, ~150 fps at 1080p on a GTX 960; plain Euler needed up to 1000 steps for equal accuracy (READ [35]). Kerr would need 4D tables, which its author calls hard |
| Elliptic functions | exact and complete [36]; good as the CPU reference. Branches and special functions suit GPUs less |
| Kerr–Schild RK4 | 0.30–0.42 ns per ray-step on 2013 desktop GPUs in f32 (READ [37]); keep for inside the horizon |
| Adaptive grid | ~20 ms a frame, sky interpolated between traced points (SEARCH [38]); a thesis adds a disc and up to 8× faster grids (READ [39]) |
| Neural geodesics | ~15× faster than its own baseline, not real time (SEARCH [40]) |

### 3.2 Joining the octree march
- **Outside** ~7300 r_g the bend 4/b is under one pixel (60° across 1920). For 0.05 px accuracy a point-mass kick is needed out to ~1.5×10⁵ r_g (CALC). There: straight march, one kick at closest approach.
- **Inside** a sphere of ~10³–10⁴ r_g: the integrator supplies knots (position, direction). Between knots use the cubic Hermite curve and sample the same octree and media functions. Media steps subdivide a knot interval; geometry steps never follow noise.
- **On exit:** hand position, direction, frequency ratio, transmittance and delay back to the march. Never add the kick to an integrated ray.
- **One local node per hole**, in units of r_g with its own origin. Galaxy to r_g spans 6×10¹⁶ for a 10 M☉ hole; f32 holds 1.7×10⁷. Camera-to-hole offset in f64 on the CPU, or two floats.

### 3.3 The surrounding galaxy as a stored sphere of light
**When it is valid**
- Content at distance R moves by under a pixel while the camera moves less than p·R (p = 5.5×10⁻⁴ rad): 112 AU per parsec of R (CALC). Use nested shells, each re-rendered when the camera leaves its own p·R_inner. Hold each shell's colour **and transmittance**, composited front to back.
- It holds near a star or planet too: nothing here is special to black holes. A hole only changes the lookup direction.
- Error from the ray's bent exit position is b/R, negligible beyond ~10⁴ b.
- **Not in the map:** disc, corona, broad-line gas, torus, companion star, nearby gas, anything inside R_inner, and the disc's light on that gas. March those along the bent ray, then multiply the map by the transmittance. Light the hole casts on the galaxy (ionisation cone, dust echo) belongs to the galaxy state and forces a re-render when λ changes.
- Fast noise and variable stars must not be baked in.

**Filtering**
- Use the footprint of the *bent* direction: d(direction)/d(pixel), differentiated on the direction and then projected to the cube face, so face edges do not seam (READ [35]). Films used an elliptical filter on the traced ray bundle (READ [31]).
- **Near the shadow edge the map is minified without limit**: each winding squeezes the whole sky into a ring e^−γ thinner. Take the coarsest mips, and use the sky mean once the footprint passes ~1 sr. Trace 4–16 subsamples only in pixels that straddle the edge or the n ≥ 1 bands; those bands can be computed in advance [41]. At a 600 px shadow n = 1 is a few pixels wide and n = 2 about 0.1 px (EST), so stop at n = 2 and add the remainder as a mean.
- **Near the Einstein ring the map is magnified tangentially only**, by about N/(4δ) at δ pixels from a ring of radius N pixels; radially it is squeezed 2×. For N = 300 that is 75× at 1 px. Area with total magnification over m is π N²/m: at N = 300, m = 4, about 71,000 px, 3.4% of 1080p (CALC). **March those pixels through the galaxy directly** instead of storing a finer map. A map alone shows its texels as arcs there.
- **Size:** a full sphere at pixel scale is 42 M texels, 0.7 GB with 8 half-float bands. Use a tiled virtual map driven by footprint feedback: 2–4 M live texels, 32–64 MB (CALC).

**Stars stay exact points.** Stars in a stretched map smear, as both [31] and [35] say.
- *Forward (recommended):* store the direction map on a coarse screen mesh, bin stars into its mapped triangles, refine each image with 2–3 Newton steps on the integrator, draw one PSF point per image with flux × 1/|det J|. Costs per star image, exact, no flicker. An earlier forward method drew 120,000 stars from a 4096² table, and slowed inside the ring from overdraw (READ [35]).
- *Backward:* a star cube map whose mips store colour **sums** and mean positions, with 9×9 fetches (READ [35]). Its author reports some flicker. Fallback for millions of faint stars.
- Never magnify the map's surface brightness. Only point flux gains 1/|det J|. Cap by the star's size (§6).

**Fast observers**
- D = ν_obs/ν_emitted. Surface brightness I_ν(ν) = D³ I(ν/D). Point flux per frequency gains D, total point flux D². The map shrinks ahead by D² in solid angle, so behind the observer, where D < 1, it needs 1/D finer texels.
- D at common places: circular orbit at 6 r_g: 0.58–1.73; at 50 r_g: 0.86–1.16; at 1000 r_g: ±3%. These are from speed alone. Hovering deep in the well adds a blueshift of the whole sky: 1.22 at r = 6, 1.73 at r = 3 (CALC).
- Bands needed, worst error over B, V, R for smooth spectra (CALC):

| Speed | Wavelengths the eye's bands draw on | bands per octave | bands | error |
|---|---|---|---|---|
| 0.1c | 0.33–0.83 µm | 3 | 4 | 1–3% |
| 0.5c | 0.21–1.3 µm | 4.5 | 12 | 1–6% |
| 0.9c | 0.08–3.3 µm | 4.5 | 24 | 8%; far worse for old stars' UV tail |

- **Emission lines fail in any band set** (20–200% error). Store 3–6 line strengths beside the continuum and place them at λ/D. Default: **8 log-spaced bands from 0.2 to 1.3 µm plus lines**, good to ~0.5c at 2–13% for smooth spectra. Three RGB values cannot be shifted.
- I found no published band count. This is my test on blackbody mixes; repeat on real spectra.

## 4. Models to draw at each scale

| Scale | Drawn | Cost |
|---|---|---|
| Whole galaxy | **nucleus = one point** through the star pass: band table by (M, λ, a, inclination), × damped random walk, × clumpy escape chance exp(−N₀ e^(−β²/σ²)) (β = angle from the equator), with polar dust | 1 star |
| Same, wider | ionisation cone and narrow lines through the existing `makers/galaxy/physics/gas/agn.ts`, with Q from the spectrum; jet and lobes as octree emission | ordinary march |
| 0.01–100 pc | torus as ordinary clumpy dust from R_d outward; broad lines as an unresolved ring source, line width from v = √(GM/R) | march, 1 local node |
| 10³–10⁶ r_g | outer disc as a thin sheet: analytic crossing, limb darkening | 1–2 hits per ray |
| < 10³ r_g | Kerr rays; thin sheet at n_z = 0 (up to 3 hits); hot flow and jet base as media | below |
| Shadow under 1 px (beyond ~1.9×10⁴ r_g) | back to the point | 1 star |

- **Thin disc:** T(r) from a 1D Page–Thorne table per spin, f from [1], band colour from a 2D table (log gT, band). No volume needed for H/R under ~0.05: that replaces 20–40 media samples with 1–3 lookups. Go volumetric only above λ ~0.3 or for grazing close-ups.
- **Hot flow:** n ∝ r^−1.1, T_e ∝ r^−1, B from fixed plasma β (starting slopes, MEM), thermal synchrotron. Sgr A* one-zone check: n_e 10⁶ cm⁻³, B 29 G, optical depth 0.4 (READ [12]).
- **Jet:** paraboloid then cone, limb-brightened, δ = 1/[Γ(1 − β cos θ)]; flux × δ^(2+α) for a steady jet, δ^(3+α) for a blob (MEM). Closed-form ray–cone chords.
- **Shift for orbiting gas:** g = √(1 − 3/r)/(1 − Ωλ_z) for a = 0 circular orbits (Ω = r^−1.5); the Kerr form from the circular four-velocity.
- **Delay:** accumulate coordinate time with the ray, sample noise at t − Δt. It matters when Δt exceeds the flow time: always inside ~20 r_g.

**Cost per pixel (EST, not measured on the M3).** From the published 0.17–0.31 ns per heavier RK4 step on a GTX 780 [37], 14–20 steps is about 2.5–6 ns, or **5–12 ms for every pixel of 1080p**. One traced ray per 4×4 block, refined at the shadow edge, disc edge and n ≥ 1 bands, is about 10–15% of rays: **~1 ms**. For a hovering camera, geometry can be kept while nothing moves. Map lookup, about 1 anisotropic fetch per band group and shell. This breaks the 60 fps budget only for an ungridded full-screen close-up.

## 5. Checks

| Check | Target |
|---|---|
| Analytic images, observer code test | total flux, tests 1–5: **1.6465, 1.4360, 0.4418, 0.2710, 0.0255**. (absorption A, index α, height h, l₀, a) = (0, −3, 0, 0, 0.9); (0, −2, 0, 1, 0); (0, 0, 10/3, 1, 0.9); (10⁵, 0, 10/3, 1, 0.9); (10⁶, 0, 100/3, 1, 0.9). Field ±15 r_g, 128². Codes agree to ~0.6% (READ [42]). Test 2 must look circular. Take the emissivity formula from its §3.2 |
| Disc | table in §1; efficiency = 1 − E_ISCO; 81:1 and 3.7:1 contrast in §2 |
| M87* | ring 42 ± 3 µas, centre ≥ 10× darker (ABS [30]) after a 20 µas blur, bright side as observed |
| Sgr A* | ring 51.8 ± 2.3 µas, low inclination favoured (ABS [43]); 0.68–0.92×10³⁶ erg/s (ABS [12]) |
| 3C 273 | broad-line radius 0.12 pc from its own luminosity; jet and broad-line axes aligned [17] |
| Cen A | jet edge-brightened with a faint counter-jet at ~500 r_g (ABS [29]) |
| Cyg X-1 | visible light is the companion star; hard and soft states switch the disc share |
| Stored sphere | bent lookup against bent full march at 3 shell radii; star count and total flux against the point solver |

## 6. Microlensing by stars, remnants, planets and black holes

`2-lensing-dark-matter.md` holds the bulge optical depth and rate against latitude, and quasar microlensing maps. Those are not repeated.

### 6.1 Formulas (standard, MEM; numbers CALC)
- θ_E = √(κ M π_rel), κ = 8.14 mas/M☉, π_rel = AU(1/D_L − 1/D_S). t_E = θ_E/μ_rel. u² = u₀² + ((t − t₀)/t_E)².
- A = (u² + 2)/(u√(u² + 4)). Images at θ_E (u ± √(u² + 4))/2 on the lens–source line, fluxes (A ± 1)/2. At large u, A − 1 ≈ 2/u⁴.
- **Centroid shift** θ_E u/(u² + 2), largest 0.354 θ_E at u = √2. It falls as 1/u, so it outlasts the brightening.
- **Finite source** ρ = θ_*/θ_E: uniform disc on axis gives A = √(1 + 4/ρ²). Otherwise A(u)·B₀(u/ρ) for ρ ≪ 1 from a 1D table, and a second table for linear limb darkening S = 1 − Γ(1 − 1.5 cos ϑ). Per band Γ makes the peak slightly coloured. Use a 2D table (u, ρ) when ρ > 0.1.
- **Parallax** π_E = π_rel/θ_E: use the camera's true position each frame, so Earth's orbit gives it for free. Mass = θ_E/(κ π_E).
- **Binary lens** ζ = z − ε₁/(z̄ − z̄₁) − ε₂/(z̄ − z̄₂): a 5th-order polynomial with 3 or 5 images. Two appear or vanish at a caustic, with A ∝ 1/√distance just inside. Finite sources by contour integration, only where a cheap test asks [44]. A few hundred can run on the CPU each frame (EST).
- **Wave limit** w = 4π r_s/λ. Peak on-axis gain πw/(1 − e^−πw) (READ [45]). At 550 nm: w = 6.7 at 10⁻¹⁰ M☉, 0.67 at 10⁻¹¹, 0.07 at 10⁻¹² (gain gone). For M31 giants the source size already kills events between 10⁻¹¹ and 10⁻¹⁰ (ABS [45]). Apply the gain cap; skip fringes.

| Lens (assumed distances, speed) | θ_E | t_E | peak limit, Sun-size source |
|---|---|---|---|
| Earth-mass planet, 6 → 8 kpc, 200 km/s | 1.0 µas | 1.3 h | 3.6 |
| Jupiter mass | 18 µas | 0.9 d | 62 |
| 0.3 M☉ star | 0.32 mas | 17 d | 1100 |
| 1.4 M☉ neutron star, 5 kpc, 250 km/s | 0.93 mas | 32 d | 3200 |
| 10 M☉ hole, 4 kpc | 3.2 mas | 110 d | 11,000 |
| 30 M☉ halo hole, 12 kpc → LMC, 220 km/s | 3.9 mas | 1.0 yr | — |

### 6.2 Counts to match

| Survey | Result |
|---|---|
| OGLE-IV bulge | 8000 events in 8 years (ABS [46]) |
| KMTNet | 1856 clear + 307 possible in 2016; later "order 3000 a year" (SEARCH [47]) |
| MOA-II | 6 events with t_E < 0.5 d; 21 (+23 −13) free or very wide planets per star (ABS [48]). KMTNet: gap in θ_E at 9–26 µas (ABS [49]). Jupiter-mass free planets < 0.25 per star (ABS [50]) |
| OGLE LMC, 20 yr, 78.7 M stars | 16 events, all < 1 yr; τ = (0.121 ± 0.037)×10⁻⁷; Γ = (0.74 ± 0.25)×10⁻⁷ /star/yr (ABS [51]); 13 used, 12.7 or 20.4 predicted from known stars (READ [52]) |
| OGLE SMC | 6 events; τ = (0.32 ± 0.18)×10⁻⁷ (ABS [53]) |
| EROS-2 | 1 event where ~39 were expected for a full 0.4 M☉ halo; τ < 0.36×10⁻⁷ (ABS [54]) |
| MACHO | 13–17 events, τ = 1.2 (+0.4 −0.3)×10⁻⁷ (ABS [55]). **Conflicts with EROS and OGLE; use OGLE** |
| Black-hole lenses | ~1% of all events; ~40% of those with t_E > 120 d; ~85% with π_E < 0.08 too (READ/ABS, a model [56]) |
| OGLE-2011-BLG-0462 | 7.15 ± 0.83 M☉ at 1.52 kpc, 51 km/s (ABS [57]); θ_E 5.50 ± 0.31 mas, t_E 273 d, A ≈ 400 (READ). An early 1.6–4.4 M☉ claim was later revised to 6.0 by the same group (SEARCH) |

My formulas with its published mass, distance and speed and a source at 5.9 kpc give 5.3 mas and 275 d (CALC). Good unit test.

### 6.3 Primordial black holes (HYPOTHETICAL; none has been found)
Default share f = 0. One mass, or lognormal (M_c, σ). For a broad function require ∫ψ/f_max dM ≤ 1 (already in DESIGN 5.6).

| Mass (M☉) | Largest allowed share | Source |
|---|---|---|
| 10⁻¹⁶–10⁻¹¹ | **100%, no accepted limit** | review [58] SEARCH, agrees with [59] |
| 10⁻¹¹–10⁻⁶ | strong limit from M31, one candidate; read values off the figure | ABS [60] |
| 1.4×10⁻⁸–0.013 | 1% | ABS [61] |
| 1.8×10⁻⁴–6.3 | 1% | ABS [52] |
| 1.3×10⁻⁵–860 | 10% | ABS [52] |
| > ~10³ | accretion seen in the CMB, dynamics; model-dependent, values not extracted | READ figure list [59] |
| ~1–100 | mergers seen by gravitational waves also limit; depends on binary formation | READ [59] |

**Rate for a full halo (f = 1), perfect detection** (CALC: NFW, r_s 16 kpc, local 0.0079 M☉/pc³, v_c 220 km/s). Optical depth does not depend on mass: 4.0×10⁻⁷ to the LMC, 5.8×10⁻⁷ to the SMC, 1.3–2.4×10⁻⁷ to the bulge depending on the core.

| Mass | LMC events /star/yr | mean t_E | with the allowed share |
|---|---|---|---|
| 10⁻⁷ | 4.4×10⁻³ | 31 min | 1%: 4.4×10⁻⁵ |
| 10⁻³ | 4.4×10⁻⁵ | 2.1 d | 1%: 4.4×10⁻⁷ |
| 0.5 | 2.0×10⁻⁶ | 48 d | 1%: 2×10⁻⁸ |
| 10 | 4.4×10⁻⁷ | 214 d | 10%: 4.4×10⁻⁸ |
| 30 | 2.5×10⁻⁷ | 370 d | 10%: 2.5×10⁻⁸ |
| 1000 | 4.4×10⁻⁸ | 5.9 yr | — |

- Rate ∝ f/√M, duration ∝ √M. Known stars give 7×10⁻⁸ toward the LMC, so **any allowed share adds less than or about what is already there, except below ~0.01 M☉**, where the events last hours to minutes.
- In the open window the optical signal is erased by source size and wave optics, so 100% is allowed *and shows nothing*. The UI should say so.
- Checks: EROS equates τ 0.36×10⁻⁷ with 8% of the halo, so a full halo is 4.5×10⁻⁷ (mine 4.0). OGLE expects 554, 258 and 99 detections for 1, 10 and 100 M☉ and means of 70 d at 1 M☉ and 600 d at 100 M☉ (READ [52]); my 10 M☉ rate gives ~650 before detection losses.
- Toward the bulge, 30 M☉ holes at f = 1 give ~3.6× the ordinary black-hole events, mean peak t_E ~92 d (ABS [62]).

### 6.4 Making rates come out by themselves
**Lenses.** Use the masses already in the model: star cells (all masses, not just drawn stars), remnants from the initial mass function and age with a birth kick, planets at 21 per star with the MOA slope, PBHs as f × halo density with halo velocities. Each has position, velocity and mass from the seed. No tuned rate. Then compare τ, Γ and the t_E histogram with §6.2.

**Finding events without testing pairs.** At any time only ~10⁻⁶ of bulge stars lie inside θ_E and ~2×10⁻⁵ within u = 4.5, where A − 1 = 0.5%. So 10⁷ drawn stars mean ~10 strong and ~200 faintly changed ones.
1. **Event-first, for the unresolved lens crowd.** For each drawn star tabulate Γ(direction, D_S) and draw events per time bin from a Poisson stream seeded by star ID. Draw D_L, M, v from the rate-weighted integrand and u₀ uniformly. Rates are exact, and cost scales with events: ~130 a year for 10⁷ bulge stars. Create the lens as a real object, so zoom, picking and image splitting work.
2. **Explicit pairs, for catalogued or nearby lenses** (remnants in resolved cells, named objects, any hole near the camera). Sweep each lens's disc u_max θ_E along its motion over the time window into a sky hash of star positions; only shared cells are tested.
3. Keep one **active list** (hundreds), evaluated each frame before the star pass: multiply flux, move the point by the centroid shift, or emit 2–5 points once the images are over ~0.3 px apart.

**Limit of event-first:** the pattern belongs to one observer. Moving a few AU, the projected Einstein radius, changes every event. Hold the list while the camera is within ~0.01 of that, and re-seed otherwise. In fast flight, events are shorter than a frame and average to 1 + O(τ), so switch the unresolved crowd off. Explicit lenses stay exact.

**Time slider.** Needs time: proper motions of lens, source and observer; Earth's orbit; binary-lens orbits; planets (hours) to holes (years); disc flicker, state changes, tidal flares, light-travel delay. The slider must run from minutes to decades per second, and evaluate in closed form at any t. Keep t − t₀ in f64 on the CPU.

### 6.5 Flying close to a stellar black hole (10 M☉, no disc, 60° view, 1080p; CALC)

| Distance | Einstein ring radius | Shadow |
|---|---|---|
| 1 AU | 2.2′, 1 px | invisible |
| 0.01 AU | 22′, 11 px | invisible |
| 280,000 km | 0.8°, 26 px | 1 px |
| 100,000 km | 1.4°, 44 px | 3 px |
| 10,000 km | 4.4°, 140 px | 0.9°, 28 px |
| 1000 km | 14° (small-angle) | 9° |

- **No black disc from afar.** The first sign is stars sliding away from an empty point, each with a faint partner opposite, near the hole. A star passing behind flares into two arcs or a ring.
- Only ~1 naked-eye star falls inside a 1.4° ring at a time; the Milky Way band makes the effect obvious.
- Star images on opposite sides move in opposite senses. Close to the ring they rush round it, so exposure streaks are real.
- An isolated hole emits almost nothing: draw no glow. In a binary, the companion star and disc dominate.
- Use the same code path: §3.1 rays near the hole, §3.3 map for the galaxy, exact points for stars. Below ~10⁵ r_g the ring is resolved and point formulas hand over to rays; compare fluxes in the overlap.

## 7. Build order (gain against frame cost)
1. **Nucleus as a point** with the M–bulge and λ rules, clumpy obscuration and flicker. One star of cost, visible in every galaxy and band.
2. **Microlensing active list** on the star pass and time slider: near-zero cost, with OGLE-2011-BLG-0462 as its test.
3. **Mino-time Kerr rays + exact star images + stored sphere** for quiet holes; includes flights near Sgr A* and stellar holes. ~1 ms gridded (EST).
4. **Thin disc sheet** with full band spectra, exposure-averaged noise, glare through the existing PSF.
5. Jet and lobes, torus as clumpy dust with polar wind; then hot flow in radio and mm.
6. PBH option, binary lenses, slim disc, inside-horizon camera.

**Open:** M3 timings; hot-flow slopes, corona height, narrow-line cone angle and slim-disc structure were not verified; the review figure of PBH limits must be digitised; samples behind [11], [13], [16] and [20] need a held-out cross-match before any object-level use.

## 8. Sources and downloads to ask for
All arXiv unless stated. **1** Davis & El-Abd 2018, 1809.05134 · **2** EHT M87 VI 2019, 1906.11243 · **3** Johnson 2019, 1907.04329 · **4** Yuan & Narayan 2014, 1401.0586 · **5** Kubota & Done 2018, 1804.00171 · **6** Sądowski 2009, 0906.0355 · **7** Remillard & McClintock 2006, astro-ph/0606352 · **8** Kormendy & Ho 2013, 1304.7762 · **9** Greene 2019, 1911.09678 · **10** Reynolds 2020, 2011.08948 · **11** Weigel 2017, 1707.05323 · **12** EHT Sgr A* V, 2311.09478 · **13** Best 2005, astro-ph/0506269 · **14** Burke 2021, 2108.05389 · **15** Yao 2023, 2303.06523 · **16** Bentz 2013, 1303.1742 · **17** GRAVITY 2018, 1811.11195 · **18** Nenkova 2008a, 0806.0511 · **19** Nenkova 2008b, 0806.0512 · **20** Ricci 2017, 1709.09651 · **21** Tombesi 2010, 1006.2858 · **22** Asada & Nakamura 2011, 1110.1793 · **23** Walker 2018, 1802.06166 · **24** McKinley 2021, 2111.02683 and others · **25** Olejak 2019, 1908.08775 · **26** BlackCAT 2015, 1510.08869 · **27** Grimm 2001, astro-ph/0109239 · **28** Miller-Jones 2021, 2102.09091 · **29** EHT Cen A 2021, 2111.03356 · **30** EHT M87 I 2019, 1906.11238 · **31** James 2015, 1502.03808 · **32** GRAVITY 2018, 1810.12641 · **33** GRAVITY 2019, 1912.01361 · **34** Gámez Rosas 2021, 2112.13694 · **35** Bruneton 2020, 2010.08735 · **36** Gralla & Lupsasca 2019, 1910.12881, 1910.12873 · **37** GRay2 2017, 1706.07062 · **38** Verbraeck & Eisemann 2021, IEEE TVCG 27, 796 · **39** Zeilstra, Delft MSc thesis · **40** Sun 2025, 2507.15775 · **41** AART 2022, 2211.07469 · **42** Gold 2020, ApJ 897, 148, [NSF copy](https://par.nsf.gov/servlets/purl/10188490) · **43** EHT Sgr A* I, 2311.08680 · **44** Bozza 2018, 1805.05653 · **45** Sugiyama 2019, 1905.06066 · **46** Mróz 2019, 1906.02210 · **47** KMTNet 2016 release, 1804.03352 · **48** Sumi 2023, 2303.08280 · **49** Gould 2022, 2204.03269 · **50** Mróz 2017, 1707.07634 · **51** Mróz 2024, 2403.02398 · **52** Mróz 2024, 2403.02386 · **53** OGLE SMC 2025, 2507.13794 · **54** Tisserand 2006, astro-ph/0607207 · **55** Alcock 2000, astro-ph/0001272 · **56** PopSyCLE 2019, 1912.04510 · **57** Sahu 2025, 2503.07820 · **58** Oncins 2022, 2205.14722 · **59** Carr 2026, 2601.06024 · **60** Niikura 2017, 1701.02151 · **61** Mróz 2024, 2410.06251 · **62** PopSyCLE PBH 2022, 2211.06771

**To ask for** (nothing was downloaded; sizes and licences not checked): OGLE-IV bulge event and rate maps [46]; OGLE LMC/SMC event tables [51, 53]; PBH limit curves [59]; BlackCAT table [26]; EHT M87* and Sgr A* public images (ESO, EHT); Gold 2020 test definitions and reference images [42]; Kormendy & Ho machine-readable tables [8], to be re-cut before use.
