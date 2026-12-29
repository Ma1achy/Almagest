# Compact objects: neutron stars, pulsars, black holes, explosions (23 Dec 2026)

Extends `black-holes.md` (discs, masses, activity, microlensing) and `lensing.md`; section numbers there are cited as BH and LE. Reference code: `tools/objects/compact-objects/`. Pictures: branch `cloud/compact-objects-images`.

**Labels.** READ full text · ABSTRACT · SECONDHAND = seen in a search extract or another paper · DERIVED = worked out or measured by the reference code · PRIOR = from memory, check before it becomes a test. **No paper could be opened in this session** (arxiv.org is outside the machine's network), so nothing here is READ. Published numbers are SECONDHAND or PRIOR; the DERIVED ones can be re-run.

## Main results

1. **One ray integrator serves every hole and is checked.** It gives exact bend angles, Bardeen's shadow edge, and all five published totals of the EHT code comparison to better than 0.8% (DERIVED). Mean cost inside a sphere of 100 r_g is **4.5 to 7 steps**.
2. **Bending can be dropped early.** On the way out of a hole the bend still to come falls as (3/4b)(b/r)⁴, not as 1/r. A small sphere, two closed-form corrections and one closed-form kick for rays that miss it are enough (section 3).
3. **Several holes: one exact turn each, in order, plus a sideways shift.** Without the shift the error never falls, however far apart the holes are. With it the median error is under a pixel beyond about 500 r_g. Closer pairs need one march with multiplied refractive indices (section 3.4).
4. **A 30 ms pulsar must be shown as steady light.** Even an exact exposure flips by more than a third every frame at 60 Hz. Average the pulse exactly in closed form, then fade it to its mean between 3 and 8 Hz (section 2.2).
5. **By eye, hot objects are blue-white and mild.** Visible brightness follows T, not T⁴: neutron star caps and disc asymmetry are gentle in visible light and strong in X-rays.
6. **Compact objects are nearly all invisible.** Of about 10⁹ neutron stars and 2×10⁸ black holes, a few hundred are bright at any time. Draw those from a seeded list and count the rest as mass only.
7. **Primordial black holes are HYPOTHETICAL and would show nothing.** The best case for the eye, near 3×10²² g, is a 6th-magnitude star from about 33 metres away (DERIVED).

## 1. Neutron stars

| Rule | Value | Label |
|---|---|---|
| Radius | J0030: 1.43 (+0.20 −0.17) M☉, 12.68 (+1.31 −1.04) km. J0437: 1.418 ± 0.044 M☉, 11.9–15.5 km. J0740: 2.08 ± 0.07 M☉, 12.4 or 13.7 km by two teams | SECONDHAND [1][2][3] |
| Surface seen | 74.3% at R = 3 r_s (published exact value 74.2%); 75.5% for 1.4 M☉ and 12 km | DERIVED; SECONDHAND [4] |
| Looks wider by 1+z | 1.235 for 1.4 M☉, 12 km | DERIVED |
| Cosine rule | 1 − cos α = (1 − cos ψ)(1 − r_s/R): under 1° error for ψ < 90°, R = 3 r_s | DERIVED; rule [4] |
| Two equal opposite caps, slow star | pulsed fraction at most (R − 2r_s)/(R + 2r_s) | SECONDHAND [4], tested |
| Atmosphere | hydrogen or helium spectra look 1.6–1.9 times hotter than T_eff; range 1–1.8 overall | SECONDHAND [5][6] |
| Middle-aged stars | kT 40–110 eV, 10³⁰–10³² erg/s, V > 25, periods 3–12 s | SECONDHAND [7] |
| Eye brightness | M_V = 19.6 at 10⁶ K and 12 km | DERIVED |
| Shape | oblateness is the main spin effect beyond Doppler; the oblate model is good to 0.1% up to 300 Hz | SECONDHAND [8][9] |
| Polar cap | sin θ = √(2πR/cP): 0.83° at 1 s, 4.6° at 33 ms | DERIVED |

- **Surface pattern.** Heat follows the magnetic field: T⁴ = T_p⁴(cos²Θ + k⁴ sin²Θ), tan Θ = ½ tan θ (PRIOR). Add seeded caps. Measured caps do not fit a centred dipole, and may have temperature gradients (SECONDHAND [1][2]), so allow an offset and unequal caps.
- **Cooling curve** in `neutron.py` is a hand-drawn smooth curve (PRIOR). It needs the published table of ages and temperatures [10].
- **What renderers get wrong.** A flat-space sphere: only half the surface seen, size too small, far cap missing. Orange or red glow: at 10⁶ K the colour is fixed blue-white.
- **Not covered:** magnetised atmospheres, polarisation, condensed iron surfaces.

## 2. Pulsars and magnetars

### 2.1 Rules

| Rule | Value | Label |
|---|---|---|
| Birth | 2.8 ± 0.5 per century; mean speed 380 (+40 −60) km/s; radio luminosity ∝ Ė^½; no field decay in ~100 Myr | SECONDHAND [11] |
| Birth period, field | 0.30 ± 0.15 s; log B 12.65 ± 0.55 | PRIOR [11] |
| Slowing | P = P₀(1 + t/τ)^(1/(n−1)), exact at any t | DERIVED |
| Alive now | about 7×10⁵ from these laws at our own birth rate; about a tenth beam at us | DERIVED; tenth PRIOR |
| Radio beam | outer cone 5.75° P^−½, inner 4.3°, core 2.45° full width, at 1 GHz | SECONDHAND [12][13] |
| Gamma rays | 294 known; efficiency falls as Ė^−½ with wide scatter; none below ~10³³ erg/s; cutoffs at a few GeV | SECONDHAND [14][15] |
| Crab, optical | main pulse 50% of the light, width 4.5% of a turn; second 30%, 0.40 later; bridge 20%; off-pulse 1.2% of peak; flat spectrum | SECONDHAND [16][17] |
| Millisecond pulsars | ~30,000, height 500 pc, radial σ 7.5 kpc, periods peaking at 3 ms | SECONDHAND [18] |
| Magnetars | ~30 known; bursts ms to s, 10³⁶–10⁴³ erg/s; three giant flares, spike ~0.2 s up to ~10⁴⁷ erg/s, tails ~10⁴⁴ erg over minutes | SECONDHAND [19][20] |
| Bow shock | R(θ) = R₀√(3(1 − θ cot θ))/sin θ; R₀ = √(Ė/4πcρv²); about 9 Hα ones known | SECONDHAND [21]; R₀ DERIVED |

**Millisecond pulsars** use the same code: larger caps, strong Doppler, and nearly every one has a companion (PRIOR). **Pulsar nebulae** are in `dying-stars.md`, model B; the bow shock is its wrinkled sheet (model A) with the shape above and no root search.

**Beams.** One geometry gives all bands: radio from the cone above the pole, gamma rays from the last open field lines out to 0.9 light-cylinder radii, X-ray caps from section 1. Aberration and flight time bunch the gamma rays into bright folds; two peaks and their lag behind the radio appear unforced. It uses a static dipole, so pulse shapes are plausible and not a fit. Bake the sky map (phase × angle, 64 × 64) for 8 tilts: 32 kB. A pulsar then needs one lookup per frame.

Beams are not visible from the side: there is almost nothing in empty space to scatter them. **Do not draw light cones.**

### 2.2 Showing it at true speed
A frame at time t covers phases φ to φ + fT, T being the shutter. Its light is the running integral of the pulse at two places:

    F = mean + [I(φ + fT) − I(φ)] / (fT)

I is one 256-entry table, 2 reads. It is exact for any fT and never samples (tested against 400,000-point sums to 10⁻⁵).

**Exact is not enough.** 29.95 Hz against 60 frames is half a turn a frame, so successive frames catch different peaks and the picture flashes at 30 Hz, with a slow beat. A display cannot show such a pulse, and flashes between about 3 and 30 Hz can harm people with photosensitive epilepsy (PRIOR). So:

| Pulse rate | Show |
|---|---|
| under 3 Hz | real pulse, exposure-averaged |
| 3 to 8 Hz | smooth fade to the mean |
| above 8 Hz | the mean, always |
| time slowed by the user | apply the rule to the *displayed* rate, so a slowed Crab pulses |
| still camera with a fast shutter | exact exposure: one image cannot flicker |

Total light is conserved in every row. For the *surface* seen close up, do the same per ring of latitude: a star turning faster than the display shows the average over longitude, which needs only the zeroth harmonic of the cap map (one 1D table).

## 3. Curved rays in the engine

### 3.1 The path of one ray
1. **March as now** until the ray enters a hole's sphere of radius R_h (100 r_g, or larger if the disc is). Spheres are found like any octree primitive.
2. **Entry kick:** turn the ray by tail(b, R_h) toward the hole. b is its impact parameter in r_g.
3. **Integrate** with the Mino-time steps of BH 3.1. Each step gives two end points and directions; the curve between them is a cubic. Discs are crossings n_z = 0 on that cubic. Gas (hot flow, jet base, companion wind) takes 2 or 3 samples per step from the same media functions as the main march, scaled to local units.
4. **Exit:** at r = R_h going outwards, apply the exit kick and return position, direction, frequency ratio, transmittance and delay to **the same march**. It goes on through the octree with a new origin and direction. There is no second renderer.
5. **Distant sky** (sky shell, galaxies, stored light) is looked up with the final direction. Captured rays stop and are black.
6. **Stars** are points and are never looked up: find their images from a table (3.5).
7. **Missed sphere:** one kick at closest approach, 4/b + 15π/4b².

The cost for a ray that passes no hole is the sphere test the primitive walk already does.

### 3.2 When bending may stop (DERIVED)

    tail(b, r) = (3/b) [2/3 − c + c³/3],  c = √(1 − b²/r²)   →   (3/4b)(b/r)⁴ for b ≪ r

r is the areal (Schwarzschild) radius; in other radial coordinates the tail looks longer.

| Sphere R_h | Worst error, no tail kicks | with tail kicks | Error of the missed-ray kick |
|---|---|---|---|
| 30 r_g | 0.081 rad | 0.015 | 0.0018 |
| 100 | 0.027 | 0.0017 | 4×10⁻⁵ |
| 300 | 0.0094 | 2×10⁻⁴ | 2×10⁻⁶ |
| 1000 | 0.0029 | 2×10⁻⁵ | 4×10⁻⁸ |

One pixel is 5.5×10⁻⁴ rad (60°, 1920 across). The worst error is for rays grazing the sphere, so **R_h = 100 r_g with kicks is right almost everywhere and 300 r_g everywhere.** The kick assumes no spin; frame dragging adds about 4a/b² (PRIOR), 4×10⁻⁴ rad at b = 100. The missed-ray kick is dropped when 4/b is under 0.05 pixel, about 1.5×10⁵ r_g (0.015 AU for 10 M☉, 6000 AU for Sgr A*).

### 3.3 How many steps (DERIVED, spin 0.9, 20,000 random rays aimed at the sphere)

| R_h | N = 10: mean / 99% | N = 15: mean / 99% |
|---|---|---|
| 30 r_g | 6.5 / 27 | 10.0 / 40 |
| 100 | 4.5 / 13 | 6.9 / 20 |
| 300 | 3.9 / 9 | 6.1 / 13 |
| 1000 | 3.7 / 7 | 5.7 / 11 |

BH 3.1 gives the error of each N (N = 10: 0.008 r_g for 99% of rays) and its 14 to 20 steps are for rays packed within 15 r_g. A larger sphere lowers the mean only because easy rays are added; the hard central ones cost the same. Close-up disc pictures here averaged 20 to 34 steps at N = 26. One step is about 130 multiply-adds plus 3 divisions and a square root, so 5 to 20 steps are 700 to 2700 operations.

### 3.4 Several holes
Two uncharged holes have no exact static solution. Two *charged* ones do (Majumdar and Papapetrou), and light there obeys a plain refraction law, so rules can be tested against the truth. Median error in radians for rays passing 4 to 40 r_g from one hole (DERIVED, `measure_lenses.py`; first column with `spread=False`):

| Separation | One turn each | with the sideways shift | Multiplied indices |
|---|---|---|---|
| 20 r_g | 0.028 | 0.015 | 0.018 |
| 60 | 0.015 | 0.0054 | 0.0043 |
| 200 | 0.012 | 0.0014 | 0.0012 |
| 600 | 0.011 | **0.00045** | 0.00038 |
| 2000 | 0.011 | 0.00015 | 0.00011 |

- **Turns in order.** Sort holes along the ray, run section 3.1 for each, straight flight between. **The shift:** a far hole pulls along the whole path, not at one point. When the ray meets hole i, move it toward every other hole k by (2m_k/B)(√(s² + B²) − |s|), where B is the distance of its line from hole k and s the distance along the line from closest approach to k. It is at most 2m_k and costs about 15 operations per other hole. Beyond about 200 r_g it is nearly the whole error.
- **Close pairs** (separation under ~500 r_g, both larger than a pixel): one march, x″ = ∇(n²/2), with n the product of n_i = (1 + m/2ρ)³/(1 − m/2ρ). Exact for one hole. No spin; fine for an inspiral seen from outside.
- **Which case arises?** X-ray binaries, wide pairs and star clusters: always the first. The second is only for the last hours of a stellar merger or years of a supermassive one.
- **Holes and galaxies together:** a galaxy lens is one thin kick far away (LE 3.5) and simply takes its place in the order.
- Limits: tested with equal masses, no spin, one group of rays. The 90% error is about 3 to 10 times the median and is worst for rays that nearly orbit.

### 3.5 Stars behind a hole
For no spin a single table (deflection against impact, for the camera's distance) gives every image. Two binary searches and a slope per star give position and flux gain; tested against traced rays to 2×10⁻⁴ rad and against the textbook lens gain to 1%. Rebuild it when the camera distance changes by a few percent, on the CPU. With spin, use the mesh method of BH 3.3. The table is still a good first guess.

## 4. Stellar black holes and X-ray binaries

- **Isolated:** no light. See `quiet.png`: first a point from which stars shy away, then a ring, then a shadow. Dormant ones are now known in wide binaries: Gaia BH3, about 33 M☉ at 590 pc, companion [Fe/H] −2.6 (SECONDHAND [22]). A dormant binary is an ordinary star on an orbit round nothing.
- **States.** Soft: disc light. Hard: disc cut off, power law, compact jet with Γ < 2. Radio jets switch off in the soft state. Return to hard at 1–4% of Eddington, mean 2%; the rise to soft happens higher (SECONDHAND [23][24]). `state()` uses 10% up and 2% down; the 10% is PRIOR.
- **No history needed:** draw the outburst (start, peak, length) from the seed. State at any t is then rule(λ(t), rising or falling), which is a function of t alone.
- **Visible light** of a low-mass system is mostly X-rays re-heating the disc: M_V = 1.57 − 2.27 log₁₀[P_hr^⅔ (L_X/2.5×10³⁸)^½], scatter 0.75 mag (SECONDHAND [25]). Outburst size ΔV = 14.36 − 7.63 log₁₀ P_hr, for P under 12 h (SECONDHAND [26]).
- **Shape.** Companion = the surface where the Roche potential has the L1 value (1.5% from the Eggleton radius, tested). Stream = the ballistic path, computed once per mass ratio. Disc out to about 0.9 of its lobe, H/r = 0.05 to 0.12 at the edge (PRIOR). The disc's rim shades a band on the star.
- **Slim discs** (λ above ~0.3): L ≈ L_Edd(1 + ln ṁ) (PRIOR), thickness near r, strong wind. SS 433: jets at 0.26c, precessing in 162.4 d on a 20° cone tilted 78° to us, 10³⁹–10⁴¹ erg/s (SECONDHAND [27][28]). Draw as a funnel surface; not implemented here.
- **Hot flows** are implemented as gas along the bent ray (`hotflow.png`), with the tests of BH 5 passed.

## 5. Supermassive black holes

Masses, activity, broad lines, torus and jet shape are in BH 1. Added:

- **Sgr A\*:** X-ray ~2×10³³ erg/s when quiet; near-infrared flares 2 to 6 a day, X-ray about 1.2; 2.2 µm median ~1 mJy with a bright tail above 2 mJy (SECONDHAND [29][30]). Our smooth thermal flow gives 1.5 Jy at 230 GHz but only 10⁻⁶ Jy at 2.2 µm. **So the infrared must come from a non-thermal tail or flares**, which have to be added.
- **Quasar spectrum** (`agn.sed`): Page–Thorne disc + warm layer + corona at ~0.02 L_Edd + dust. The parts add up to λ L_Edd (tested to 1%). Bolometric over 5100 Å light comes out at 17 to 32; about 10 is usual (PRIOR), so optical light may be low by 2 or more. Published corrections [31] should replace it.
- **Flicker at any date with no past:** x(t) = σ√(2/N) Σ cos(ω_i t + φ_i), with ω_i drawn from a Cauchy law of width 1/τ. Its covariance over seeds is exactly σ²e^(−|Δt|/τ) (tested). This gives the damped random walk of BH 1 in 256 cosines per nucleus on the CPU.
- **Jets from horizon to lobes:** parabola, then cone (BH 1); beyond a kpc a self-similar lobe, D ∝ (P t³/ρ)^(1/(5−β)). P = 3×10⁴⁴ erg/s for 40 Myr gives 110 kpc a side. P_jet ≈ 5.8×10⁴³ (P_radio/10⁴⁰)^0.70 erg/s (SECONDHAND [32]), scatter about 0.8 dex. Active phases last 0.1 to 1 Gyr in LOFAR modelling (SECONDHAND [33]).

**Tie to the galaxy model.** Today the nucleus takes `disc × 0.052 × agnStrength` of the r-band light (`populations.ts:80`), split into a point and a cone (`star-clusters.ts:122–203`). It should be:

| Quantity | Rule |
|---|---|
| M | from `stellarBudget` bulge mass × BH 1, scatter from the seed |
| λ(t) | rate law of BH 1, one draw per 10⁵ yr block, × flicker |
| Nucleus r light | ν L_ν at 0.62 µm in solar r units (DERIVED): 4.3×10⁶ M☉ at 10⁻³ → 7×10⁶; 10⁷ at 0.05 → 6×10⁸; 10⁸ at 0.1 → 2×10¹⁰; 10⁹ at 0.1 → 5×10¹¹ |
| Narrow lines | Q (3×10⁵¹, 7×10⁵³, 1.5×10⁵⁵, 10⁵⁶ s⁻¹ for the same) × covering share → `agnNlrLines` |
| Dust heat | absorbed share into the dust-infrared table, at R_d outwards |

A real quasar outshines its galaxy, so **`intrinsicLum1e6LsunR` cannot contain it.** Accretion power comes from infalling gas, not from stars: add it to the galaxy's light instead of debiting the stars, and debit the gas by ṁ (small). This is a stated exception to the "child never adds light" rule; the parent record must carry the nucleus as its own entry, so the distant galaxy and the resolved nucleus stay equal.

## 6. Primordial black holes (HYPOTHETICAL: none has ever been found)

- T = 1.06 GeV × 10¹³ g/M (SECONDHAND [34]) = 1.2×10¹¹ K at 10¹⁵ g.
- Photon power 3.36×10⁻⁵ and graviton power 3.84×10⁻⁶ ħc⁶/G²M² from solving the wave equation (DERIVED; Page's 1976 values are 3.37×10⁻⁵ and 3.84×10⁻⁶, PRIOR). With three neutrinos: 2.83×10⁻⁴.
- Lifetime 6.24×10⁻²⁷ s (M/g)³/f(M) (SECONDHAND [35]); ours agrees. The mass ending now is 5.4×10¹⁴ g here, about 5×10¹⁴ g published (SECONDHAND [36]).
- **The spectrum is not a blackbody at low energy:** power falls as energy⁴. A hot hole is therefore dark to the eye.

| Mass | T | All power | Visible light |
|---|---|---|---|
| 10¹⁵ g | 1.2×10¹¹ K | ~10¹⁷ erg/s | none |
| 10¹⁷ | 1.2×10⁹ | ~5×10¹² | 10⁻¹⁵ erg/s |
| 10²⁰ | 1.2×10⁶ | ~5×10⁶ | 10⁻⁶ |
| 3×10²² | 4100 K | ~50 | 5: 6th magnitude at ~33 m |

- **Allowed windows:** as all dark matter, excluded up to ~10¹⁷ g by evaporation limits (Voyager 1 electrons, INTEGRAL MeV light); the asteroid-mass window above it is open, narrower for wide mass functions (SECONDHAND [37][38]). Higher masses: BH 6.3.
- **What a camera could see:** nothing, except a final gamma-ray burst of a hole ending nearby, or microlensing (BH 6). **In the engine:** off by default, a dark-matter share in the microlensing list, a label reading "hypothetical" on every control and caption. No glow, ever.
- Approximate: particle fragments, which dominate the photons below the peak for M under 10¹⁴ g, are left out.

## 7. White dwarf binaries

- Density 4.8 (+0.6 −0.8)×10⁻⁶ pc⁻³, 36% magnetic, few with periods of 2 to 3 h (SECONDHAND [39]). Height 120 to 280 pc in later use.
- Same code as section 4 with a visible star at the centre. In outburst the disc wins; in quiescence the bright spot and the stars do. Magnetic systems: no inner disc, stream to the poles (not implemented).
- **Dwarf nova:** repeating closed form. **Nova:** peak from the decline time, large scatter (SECONDHAND [40]); fading t^−1.75 then t^−3.5 (PRIOR). Rates in `dying-stars.md`. The shell is drawn for decades only within about 100 pc.

## 8. Mergers and explosions

All are closed functions of time since the event.

| Event | Model | Check |
|---|---|---|
| Kilonova | 3 parts, shells with m(>v) ∝ v⁻³, r-process heating t^−1.3 | 0.8×10⁴² erg/s and 6500 K at 1 d, slope −1.04 over 1–6 d, 2900 K at 4 d. AT2017gfo: ~10⁴², t^(−0.95 ± 0.06), ~6400 to ~2100 K in 7 d (SECONDHAND [41][42]) |
| Tidal disruption | fallback 41 d × M₆^½ (PRIOR), then t^−5/3; light softly capped near 2 L_Edd | half the star returns (tested). Seen: 10^43.5–44.5 erg/s, weeks to months, nearly constant colour temperature (SECONDHAND [43]) |
| Gamma-ray burst | seeded pulses, Band spectrum | any order of times gives the same light (tested) |
| Afterglow | forward shock, jet break | slopes ½ and −0.975 (tested). After the break ours is t^−1.9; full spreading gives about t^−2.3 |
| Giant flare | spike + shrinking fireball | tail holds 10⁴⁴ erg (tested) |

**Rates in a Milky Way:** neutron star mergers 32 (+19 −9) or 37 (+24 −11) per Myr from pulsars (SECONDHAND [44][45]). The local gravitational-wave rate is 8–250 per Gpc³ per year (SECONDHAND [46]), and a 2026 study finds the pulsar-based rate 2.3 to 5 times too high for it [47]: use 10 to 30. Long bursts: 33 ± 11 h₆₅³ per Gpc³ per year after beaming (SECONDHAND [48]), which is about 4 per Myr at 1.65 M☉/yr if every galaxy were alike; metal-rich galaxies should have fewer. Disruptions: BH 1.

**So explosions are never on screen by chance:** the wait is 10⁴ to 10⁶ years. They need a time control, a "go to the next event" list, or other galaxies.

## 9. Counts and placement

`population.py`, for 10¹¹ M☉ ever formed, 6×10¹⁰ M☉ alive, 1.65 M☉ a year now:

| Kind | Number | Follows | Basis |
|---|---|---|---|
| Neutron stars | 9×10⁸ | mass formed, then kicks | Kroupa, 8–25 M☉ DERIVED |
| Black holes | 2×10⁸ (3.0 to 1.6 with the limit at 20 to 30 M☉) | same, small kicks | DERIVED; BH 1 has 1.2×10⁸ |
| Live pulsars | 7×10⁵ | births in the last 10⁸ yr | DERIVED |
| Millisecond pulsars | 30,000 | old stars, globular clusters | [18] |
| Magnetars | ~40 | births in 15,000 yr × 0.2 (PRIOR) | near 30 known |
| Low-mass X-ray binaries > 2×10³⁵ erg/s | 135 | old stars, bulge | BH 1 |
| High-mass | 55 | star formation, arms | BH 1 |
| Cataclysmic variables | 7×10⁶ | old stars | [39] over local mass density |

- **Kicks (DERIVED, 4000 orbits in a Milky-Way-like potential).** Median height at 6 to 10 kpc: 0.27 kpc for 50 km/s kicks and 1.2 kpc for 200 km/s; 25% of the latter are already beyond 50 kpc after 1.2 Gyr. Published: remnants reach 1.26 kpc, over three times the visible disc (SECONDHAND [49]). The engine must **not** integrate orbits: draw height and radius from these fitted spreads. Young ones (under 10 Myr) go at birthplace + v t.
- **Placement at any time.** Time is cut into blocks. Hash (galaxy, kind, block) gives a Poisson count, times, birth cells and properties. An object exists at t if its life covers t. Asking for any window gives the same events (tested). Look-back is 10⁸ yr for pulsars, so walk the octree's birth-rate cells and hash per cell; do not list all births.
- **Conservation.** Each remnant's mass comes out of its cell's formed mass (`MASS_NORMALIZATION` already includes remnants, `galaxy-model.ts:20`). Its light comes out of the galaxy's X-ray, radio and gamma totals, whose sum over kinds must equal the unresolved glow. In visible light all of them together are negligible next to the stars.

## 10. How others draw these

- Bruneton: two tables, no spin. *Interstellar*: ray bundles. GRay2 and others: BH 3.1 and LE 6. Not repeated.
- Recent public Kerr tracers report 125 fps at 1080p on an RTX 3060 (OpenGL), about 15 fps in the best mode of a WebGPU one, and one finds 95% of the frame in the ray loop (SECONDHAND, project pages, not comparable and not verified). Most use Runge–Kutta in Cartesian Kerr–Schild coordinates. No code was read or run.
- Neutron star pulse codes integrate the surface; ours does it both ways, image and surface sum. They agree to 1.2% down to 2 ms.
- **Usual mistakes:** orange discs; g⁴ applied to RGB; visible pulsar beams; strobing pulsars; glowing isolated holes; a black disc visible from afar; lensing added as a screen warp, which also bends the foreground.

## 11. What we must build

Distances: P = point, M = 1 to 1000 pixels, C = close. Costs are operation counts, not timings.

| Piece | In the code now | Missing | Inputs, seed | Memory | Cost | At | Depends on | Cheapest that looks right → better |
|---|---|---|---|---|---|---|---|---|
| Object list (active few hundred) | seeded clocks, `star-clusters.ts:30`; hash, `stellar-tree.ts:24` | kinds, lives, orbits, state at t | birth-rate cells, t, hash | 128 B × 1000 = 128 kB | CPU, ~200 ops an object a frame | all | – | fixed list per galaxy → per-cell blocks |
| Variable point sources | star pass; no light curves found in `src/` | flux(t) per band, exposure average, 3–8 Hz fade | list, shutter (`engine/camera/observe/exposure.ts:21`) | 1 kB a profile | 2 reads a source on the CPU | P | list | mean light → pulses and bursts |
| Nucleus | point and cone, `star-clusters.ts:122`; share, `populations.ts:80`; lines, `makers/galaxy/physics/gas/agn.ts:52`, `nlrBandTable` written but no such primitive in `layout.ts:62` | M, λ, spectrum, flicker; own light entry | bulge mass, seed, t | 16 kB spectra | 1 star | P | – | table spectrum → clumpy covering |
| Bent-ray segment | exact maths only: `lensing/compact.ts:14, 47`; not used by the renderer | sphere primitive, integrator, kicks, return to the march | M, spin, frame | 64 B a hole + 64 kB step stack (tile buffers) | 700–2700 ops a ray in the sphere; 40 for a miss | M, C | nested frames | Schwarzschild, no gas → Kerr with gas |
| Combining holes | plane recurrence for galaxies, `lensing/planes.ts:51` | order along the ray, sideways shift | hole list | – | 15 ops a pair | M, C | bent ray | turns in order → index march for close pairs |
| Star images | star pass; per-frame flux | 1D table, 2 images, 1/|det| gain | table per hole | 8 kB | ~60 ops a star in range | M, C | bent ray | no-spin table → mesh with spin |
| Sky behind | direction lookup, `sky-geometry.wgsl:30`; screen-space lens, `lens-model.wgsl:9` | lookup with the exit direction and its footprint; footprint sets the mip | – | BH 3.3 | 1–2 lookups | M, C | bent ray | coarse mip near the edge → stored sphere |
| Thin disc | – | temperature table per spin, colour table in log(gfT), seeded patches | M, λ, spin, t | 256 × 8 + 512 texels, 20 kB | 1–3 hits × 40 ops | M, C | bent ray | smooth → sheared patches |
| Hot flow, jet base | march media functions | thermal and power-law synchrotron, flow velocity | M, ṁ, spin | – | ~150 ops a sample, 2–3 a step | M, C | bent ray | smooth rings → turbulence |
| Neutron star surface | – | sphere hit, ψ(α) table, cap map, Doppler | M, R, P, caps | 256 + 64² = 10 kB | ~60 ops a pixel; no integration | M, C | nested frames | cosine rule → exact table, oblate |
| Pulsar beams | – | baked sky maps | tilt, view, P | 32 kB | 1 read a frame | P | variable points | cone + gamma map |
| Binary surfaces | – | Roche surface hit, disc with rim, stream tube | q, P, ṁ, L_X | 2 kB stream per q | 20–40 potential steps × 25 ops on covered pixels | M, C | hard surfaces | tear-drop ellipsoid → true surface |
| Torus | dust march | clump recipe in a local node | M, λ, seed | 1 node, a few bricks | ordinary march | M | nucleus | chance of hiding only → clumps |
| Lobes and jets | march primitives, `prims.ts` | cone and ellipsoid chords, radio bands | P_jet, age | 96 B each | 2 chords, ~50 ops | M | – | chords → noise inside |
| Bow shock | planned sheet, `dying-stars.md` 3A | Wilkin shape | Ė, v, n | – | as sheet A | M | sheet | smooth → rippled |
| Event curves | – | closed forms in time | list | 4 kB each | CPU | P | variable points, time control | point → growing shell |

**The smallest new thing for hard surfaces.** The march knows only gas. Neutron stars, companions, thin discs and planets need an *opaque hit*: a primitive that returns distance, temperature or colour, and stops the ray. Add one bit to the primitive kind; the hit clips the march interval and adds its light × transmittance. The same bit serves planets and stars seen close up.

**Hand-over between sizes.** Point below 1 pixel, with the light of the averaged closed-up model (flux table over view angle), so nothing jumps. Bent-ray sphere from when the *Einstein ring* passes 1 pixel, long before the shadow does. Below that, only the star list and microlensing.

**Build order**
1. Object list with states at any t, and variable points with exposure averaging. Visible in every galaxy, no shader work.
2. Nucleus from mass and Eddington ratio, as its own light entry.
3. Opaque-hit primitive (shared with planets and stars).
4. Neutron star surface on it: table only, no integration. Cheap first test of step 3.
5. Bent-ray segment without spin, exit into march and sky, star table. Check: shadow, ring, exact bends.
6. Spin, thin disc. Check: disc tables, code-comparison totals.
7. Binary surfaces and stream (covers both X-ray binaries and white dwarfs).
8. Hot flow, jets, lobes, torus.
9. Several holes in order; event curves; beams.
10. Later: slim funnel, close pairs, polar caps with offset fields, hypothetical primordial holes.

Steps 1 and 2 can run beside 3 to 6.

## 12. Reference implementation

| File | Holds | Exact or approximate |
|---|---|---|
| `rays.py` | Kerr rays, far and near cameras, plane hits | exact equations; error set by N |
| `disc.py` | Page–Thorne disc, shifts, eye colour | exact for the thin model; colour correction approximate |
| `hotflow.py` | gas along rays, five-test comparison, thermal flow | transport exact; emissivity fit approximate |
| `neutron.py` | star image and pulse, two independent ways | exact sphere; surface maps approximate |
| `pulsar.py` | spin, exposure, beams, bow shock, flare | spin, exposure, shock exact; rest approximate |
| `lenses.py`, `measure_lenses.py` | hand-off, two holes, star table | references exact; rules as measured |
| `pbh.py` | Hawking light (HYPOTHETICAL objects) | photon and graviton exact; species approximate |
| `binary.py`, `transients.py`, `agn.py`, `population.py` | sections 4, 5, 7, 8, 9 | geometry, stream, flicker statistics exact; rest approximate |

`python3 -m unittest tests.test_rays` (also `test_stars`, `test_objects`, `test_lenses`), from the folder. 53 tests, about 15 s run side by side. NumPy only; the sheets also need Pillow.

| Test | Result |
|---|---|
| Bend, no spin and spin 0.5 to 0.998 | within 3×10⁻⁵ and 5×10⁻⁵ rad |
| Shadow edge against Bardeen, spin 0 to 0.998 | within 2×10⁻⁴ r_g |
| Innermost orbit 6, 1, 9; photon orbit 3, 1, 4 | exact |
| Ring spacing | e^−π per half turn, to 1% |
| Disc light at infinity = 1 − E(innermost orbit) | to 10⁻⁴ |
| Five published totals | +0.75, +0.76, +0.66, +0.48, +0.56%; the codes in that paper differ by ~0.6%. Our formulas are PRIOR, so the match is what confirms them |
| Star image = surface sum, 1000 s to 2 ms | within 1.2% (0.1% typical with fine pixels) |

## 13. Weakest points

1. **No paper was read in full.** Rates, birth laws and fits marked PRIOR or SECONDHAND need checking first.
2. **Two-hole rules** are tested on charged stand-ins with equal masses. Unequal masses and spin are not tested.
3. Quasar optical share, cooling curve, X-ray state shares and the torus are recipes.
4. Kerr rays in half or single precision with kicks were not re-tested here; BH 3.1 did f32 without them.
5. No GPU timing exists for anything here.

## 14. Sources

arXiv numbers unless noted. **1** 2512.08790 (J0437) · **2** update of J0030, 2602.23743 or the Miller 2026 reprint; which one the extract came from is unclear · **3** J0740 values via 2407.11153 and related reviews · **4** Beloborodov 2002, astro-ph/0201117 · **5** Özel 2013, 1210.0916 · **6** Potekhin 2014, 1403.0074 · **7** 1602.07738 and related, via search · **8** Morsink 2007, astro-ph/0703123; Cadeau 2007, astro-ph/0609325 · **9** NICER III, 2104.06928 · **10** Potekhin 2020, 2006.15004, table at ioffe.ru/astro/NSG/thermal · **11** Faucher-Giguère & Kaspi 2006, astro-ph/0512585; 0710.4518 · **12** Mitra 2017, 1709.07179 · **13** Arzoumanian 2002, astro-ph/0208127 · **14** Fermi 3PC, 2307.11132 · **15** 1802.00204 · **16** 0801.0314 · **17** astro-ph/0006075, astro-ph/0511636 · **18** Lorimer 2012, 1210.2746 · **19** Kaspi & Beloborodov 2017, 1703.00068 · **20** 2602.17755; 2502.17652 · **21** Brownsberger & Romani 2014, 1402.5465 · **22** Gaia BH3, 2404.10486 · **23** Maccarone 2003, astro-ph/0308036 · **24** Fender 2004, astro-ph/0409360 · **25** van Paradijs & McClintock 1994, as quoted in astro-ph/9809016 · **26** astro-ph/9710105 · **27** SS 433: 1311.7593, astro-ph/0410457 · **28** astro-ph/0107296 · **29** 1504.03495, astro-ph/0310821 · **30** GRAVITY flux distribution, 2004.07185 · **31** Shen 2020, 2001.02696 · **32** Cavagnolo 2010, 1006.5699 (the 1.4 GHz version has other constants) · **33** 2004.08979 · **34, 35** 1709.00307, 1503.01166, 0912.5297 and others in one search · **36** Page & Hawking 1976, ApJ 206, 1 · **37** 2601.06024 · **38** Gorton & Green 2024, 2403.03839 · **39** Pala 2020, 1907.13152 · **40** 1802.05725, 2004.06540 · **41** 1710.05843, 1711.09638 · **42** 2306.05452 · **43** van Velzen 2020, 2008.05461 · **44** Grunthal 2021, 2107.13307 · **45** Pol 2020, 2002.10225 · **46** GWTC-4, 2508.18083 · **47** 2604.05059 · **48** Guetta 2004, astro-ph/0311488 · **49** 2210.04241

**Held-out care.** No banned galaxy was used. Avoided: star-formation scalings of X-ray binary numbers, whose samples include several; only Milky Way counts are used. Samples behind [32], [33], [43] were not cross-checked and are used for general laws only.

**To ask for** (nothing was downloaded): access to arxiv.org for this machine; the Ioffe cooling table [10]; the Fermi 3PC light curves [14]; the code-comparison definitions (ApJ 897, 148); the quasar corrections of [31].
