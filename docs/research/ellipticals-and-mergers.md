# Ellipticals and Galaxy Interactions: Reference Relations for a Procedural Renderer

Provenance tags:
- **[opened]**: I read the arXiv abstract or full-text HTML (ar5iv) during this session, and the numbers come from that text.
- **[secondary]**: the number came from a later paper that cites the original. I did not open the original.
- **[memory]**: textbook or literature knowledge I did not re-verify here. Treat these as approximate.

---

## 1. Elliptical galaxies

### 1.1 Intrinsic and apparent shapes
- **ATLAS3D intrinsic shapes** (Weijmans et al. 2014, arXiv:1408.1099) [opened]:
  - Fast rotators have mean intrinsic flattening q = c/a = 0.25 with sigma_q = 0.14, plus a tail toward rounder shapes. They are almost all oblate and axisymmetric.
  - Slow rotators have mean q = 0.63 with sigma_q = 0.09. They are rounder and mildly triaxial.
- **SDSS** (Padilla & Strauss 2008, arXiv:0802.0877) [opened, abstract]: the mean minor-to-middle axis ratio of ellipticals rises with luminosity, from 0.41 ± 0.03 at M_r ≈ −18 to 0.76 ± 0.04 at M_r ≈ −22.5. Bright ellipticals are therefore round.
- **Galaxy Zoo** (Rodríguez & Padilla 2013, arXiv:1306.3264) [secondary]: mean intrinsic minor-to-major axis ratio of ellipticals is about 0.58.
- **Apparent ellipticity** [memory] (Lambas, Maddox & Loveday 1992; Ryden 1992): the projected axis ratio b/a of true E galaxies is broadly distributed between about 0.5 and 1.0 and peaks near 0.75–0.8, so ε peaks around 0.2–0.25. There are almost no E galaxies flatter than E7 (b/a < 0.3). That limit is why the Hubble sequence stops at E7. Objects that look flatter are S0 galaxies or disks.

### 1.2 Rotation, isophote shape and luminosity
- **ATLAS3D** (Emsellem et al. 2011, arXiv:1102.4444) [opened, abstract and secondary]:
  - 86% of early-type galaxies (224 of 260) are fast rotators and 14% (36 of 260) are slow rotators.
  - The dividing line is λ_R = 0.31·√ε measured within R_e.
  - Slow rotators dominate above M* ≈ 10^11.25 M☉.
  - The a4 isophote parameter separates the two classes poorly.
- **Kormendy & Bender (1996, ApJL 464, L119)** [secondary and memory]:
  - Disky ellipticals (a4 > 0) are rotationally supported, lower in luminosity, have power-law centres, and are radio- and X-ray quiet. They continue the S0 sequence.
  - Boxy ellipticals (a4 < 0) rotate slowly, are anisotropic and luminous, have cores, and are radio- and X-ray loud.
- **Bender et al. (1989, A&A 217, 35)** [memory]:
  - 100·a4/a typically ranges from −1 to +4. Isophote distortions are only a few per cent.
  - Boxy shapes dominate at M_B ≲ −21 and disky shapes at fainter luminosities, with mixing in between.
  - Boxiness and diskiness can change with radius.

### 1.3 Sérsic index versus luminosity
- **Graham & Guzmán (2003, AJ 125, 2936; arXiv:astro-ph/0303391)** [opened, full text]:
  - The combined dE+E sample follows M_B = −9.4·log n − 14.3, which gives log n = −(M_B + 14.3)/9.4. That means n ≈ 1 at M_B = −14.3, n ≈ 2.4 at −18, n ≈ 4 at −20 and n ≈ 6.5 at −22.
  - Central surface brightness follows μ0 = 22.8 − 14·log n (B band).
  - Coma dE galaxies have n ≈ 0.9–2.0.
- **Caon, Capaccioli & D'Onofrio (1993, MNRAS 265, 1013)** [memory]: n rises with R_e and luminosity. Values run from about 2 to more than 10 across bright E/S0 galaxies, and the classic de Vaucouleurs n = 4 is only the average.

### 1.4 Kormendy relation and size–luminosity [memory]
- **Kormendy relation** (Kormendy 1977; Hamabe & Kormendy 1987): ⟨μ⟩_e ≈ 3.0·log R_e + const, so larger ellipticals have lower mean surface brightness.
- **Size–mass** (Shen et al. 2003, MNRAS 343, 978): R_e ∝ M*^0.56 for early types, against M*^0.14–0.39 for late types. A typical L* elliptical has R_e ≈ 3–5 kpc. Brightest cluster galaxies have R_e of 10–30 kpc or more, with extended envelopes.

### 1.5 Colour gradients
- **La Barbera & de Carvalho (2009, arXiv:0905.0791)** [opened, full text]: SDSS early types have Δ(g−r)/Δlog r = −0.071 ± 0.003 mag per dex at the peak, with an intrinsic scatter of 0.12. The gradient is driven by metallicity (∇Z = −0.38 dex per dex), with a slight positive age gradient (+0.13 dex per dex).
- **Tamura et al. (2000)** [secondary]: Δ(B−R)/Δlog r = −0.09 mag per dex.
- **Renderer consequence:** centres are redder, but only about 0.07 mag redder in g−r across one decade of radius. The effect is subtle, so tint the core no more than a few per cent warmer than at R_e and beyond.

### 1.6 Cores versus power-law centres
- **Lauer et al. (2007, ApJ 664, 226; arXiv:astro-ph/0609762)** [opened, abstract]: inner profiles are bimodal. Core galaxies dominate at the high-luminosity end and power-law galaxies at the low end, with a rapid transition over −22 < M_V < −20. Intermediate profiles are rare.
- [memory] Core galaxies have inner slope γ < 0.3 and power-law galaxies have γ > 0.5. Break radii are typically 10–500 pc, about 1% of R_e.
- **Renderer consequence:** a giant elliptical (M_V < −21.5) should have a flat-topped core in the stipple density. A low-luminosity elliptical should rise steeply to a cuspy centre.

---

## 2. Major mergers

### 2.1 Orbit geometry and morphology
- **Toomre & Toomre (1972, ApJ 178, 623)** [memory]:
  - Long tails and bridges come from close, slow (parabolic) prograde passages. Resonance between the companion's orbital angular speed and the disk's rotation is what makes them.
  - Retrograde disks are barely disturbed and develop no long tail.
  - The bridge points toward the companion. The tail is thrown out on the far side and curves in the sense of rotation.
  - Each prograde disk makes one tail, so an equal-mass prograde–prograde merger has two tails pointing roughly opposite, as in the Antennae and NGC 7252.
- **Barnes & Hernquist (1992, ARA&A 30, 705)** [opened, NED copy, §3]:
  - Only close, slow passages produce convincing bridges and tails.
  - Tails consist of stars resembling the parent disk population.
  - The Antennae tails are thick, consistent with free expansion both along and across the tail.
  - Bridges usually link a large galaxy to a small companion. Tails extend away from the galaxy that caused the perturbation.
  - A halo four times the luminous mass still allows tails as long as the Antennae's.
- **Secondary** (arXiv:1608.04298): planar prograde encounters give the strongest tails and planar retrograde encounters give only weak features.

### 2.2 Tail length and halo or rotation-curve shape
- **Dubinski, Mihos & Hernquist (1996, ApJ 462, 576; arXiv:astro-ph/9509010)** [opened, abstract]:
  - More massive and more extended halos give shorter, less massive tails.
  - Observed 50–100 kpc tails (NGC 4038/39, NGC 7252) require a halo-to-disk+bulge mass ratio below about 10:1.
- **Springel & White (1999, MNRAS 307, 162; arXiv:astro-ph/9807320)** [opened, abstract]:
  - The useful criterion is v_c/v_esc at the disk's half-mass radius. The halo-to-disk mass ratio is a poor predictor.
  - Massive halos still make long tails when the halo spin is high enough.
- **Dubinski, Mihos & Hernquist (1999, ApJ 526, 607; arXiv:astro-ph/9902217)** [opened, abstract]:
  - Long tails form when v_esc/v_c < 2.5 near the solar radius.
  - Declining (disk-dominated) rotation curves produce realistic tails.
  - Rising or flat, halo-dominated rotation curves suppress tails.
- **Renderer scale:** tails typically reach 2–5 times the optical disk radius, which is 50–100 kpc for Milky-Way-size disks. They should be thin (much narrower than they are long, about 1:10 or less) and curved. [The ratio is my estimate from Antennae and NGC 7252 imagery, not a cited number.]

### 2.3 Time from first pericentre to coalescence
- **Lotz et al. (2008, MNRAS 391, 1137; arXiv:0805.1246)** [opened, Table 3, equal-mass Sbc disks]:

| Orbit | First passage (Gyr) | Coalescence (Gyr) | Interval (Gyr) |
|---|---|---|---|
| Parabolic, any spin orientation | 0.59 | 1.66–1.71 | ≈ 1.1 |
| Polar | 0.59 | 2.00 | 1.4 |
| Small pericentre (5.5 kpc) | 0.59 | 1.37 | 0.78 |
| Large pericentre (44 kpc) | 0.68 | 3.76 | 3.1 |
| Nearly radial | 1.28 | 1.70 | 0.42 |

  - Morphological disturbance peaks at first passage and at final coalescence. The system can look almost normal near maximum separation in between.
  - Star formation stays elevated for 0.5–1 Gyr after coalescence.
  - Remnants look like early types about 1 Gyr after the merger.
  - Follow-up papers find G–M20 visibility times of about 0.2–0.4 Gyr (arXiv:0912.1590 and arXiv:0912.1593).
- **In orbital-time units** [memory and estimate]: coalescence comes about 3–5 disk rotation periods after first pericentre, a single second passage and then merger, for a 250 Myr rotation period at 2.2 R_d.

### 2.4 Dynamical friction
- **Chandrasekhar** [memory], for an isothermal host:

  t_df ≈ (1.17 / ln Λ) · (r_i² v_c / G M_sat)

  Here ln Λ ≈ ln(1 + M_host/M_sat).
- **Boylan-Kolchin, Ma & Quataert (2008, MNRAS 383, 93; arXiv:0707.2960)** [opened, ar5iv]:

  τ_merge / τ_dyn = A · (M_h/M_s)^b / ln(1 + M_h/M_s) · exp(c·η) · [r_c(E)/r_vir]^d

  - Coefficients: A = 0.216, b = 1.3, c = 1.9, d = 1.0.
  - τ_dyn = (r_vir³/G M_host)^½, and η = j/j_c(E) is the orbital circularity.
  - Valid for 0.025 ≤ M_s/M_h ≤ 0.3, 0.3 ≤ η ≤ 1 and 0.65 ≤ r_c/r_vir ≤ 1. The fit scatter is below 7%.
  - The Chandrasekhar estimate is too short by factors of 1.7 at a mass ratio of 0.1 and 3.3 at 0.01.
- **Worked numbers:** τ_dyn ≈ 0.1/H(z) ≈ 1.4 Gyr at z = 0. A 1:10 merger on a typical orbit (η ≈ 0.5, r_c ≈ r_vir) gives about 0.216 · 10^1.3 / ln 11 · e^0.95 ≈ 2.4 τ_dyn ≈ 3.4 Gyr. A 1:3 merger gives about 1.1 τ_dyn ≈ 1.5 Gyr from the virial radius.

### 2.5 Merger-induced star formation
- **Mihos & Hernquist (1996, ApJ 464, 641; arXiv:astro-ph/9512099)** [secondary, via search]:
  - When the disks have dense bulges, gas inflow and the starburst are held back until final coalescence, then reach about 100 times the star formation rate of an isolated disk.
  - Bulgeless disks have weaker, earlier inflows near first passage.
  - Orbit geometry plays a modest role in the onset of activity.
- **Mullan et al. (2011, ApJ 731, 93; arXiv:1101.5393)** [secondary, via search]:
  - Star clusters formed in place (M_V < −8.5) appear in 10 of 23 tidal tails.
  - The richest tails are young (≲ 250 Myr) and bright.
  - Clumpy blue knots in tails are therefore common but not universal.
- **Kaviraj et al. (2012, MNRAS 419, 70; arXiv:1108.4410)** [opened, abstract]: tidal dwarfs are bluer than their parents by a median Δ(g−r) ≈ 0.3 mag, and their young stars have a median age of about 30 Myr.

### 2.6 Tidal dwarf galaxies (TDGs)
- **Bournaud & Duc (2006, A&A 456, 481; arXiv:astro-ph/0605350)** [opened, abstract]:
  - 96 merger simulations produced 593 tail substructures. About 75% fell back or were destroyed within a few 10^8 years.
  - About 25% became long-lived TDGs (> 2 Gyr, > 10^8 M☉). That works out to roughly 1–2 survivors per interaction on average (my estimate: 148 survivors over 96 runs).
  - Survivors form in the outermost parts of the tails.
- **Kaviraj et al. (2012)** [opened, abstract]:
  - TDG stellar mass is less than 10% of the parent's.
  - Tail-tip TDGs are about 4 times more massive than those at the tail base.
  - TDGs lie within 15 optical half-light radii of the parent.
  - 95% of TDG-producing mergers involve two spirals. Fewer than 2% involve two early types.
  - Only about 18% of wet major mergers show TDGs [secondary].
- **Duc et al. (2000, AJ 120, 1238)** [memory]: in Arp 105 and similar systems, the most massive TDG candidates (about 10^9 M☉ of HI plus stars) sit near the tail tips, where the HI column density peaks.

### 2.7 Dry mergers [memory]
- Gas-poor mergers between early types (Bell et al. 2006; van Dokkum 2005) show broad, smooth, red fans, plumes and shells rather than thin tails.
- They have no blue knots, no tidal dwarfs (consistent with Kaviraj et al.'s < 2%) and no dust lanes.
- Their features are low surface brightness (μ_V ≳ 26–28 mag arcsec⁻²).

---

## 3. Shell galaxies
- **Origin:** shells are stars from a satellite accreted on a nearly radial orbit, which pile up at the turning points of their orbits (Quinn 1984, ApJ 279, 596; Hernquist & Quinn 1988, ApJ 331, 682) [memory, and stated in Ebrová et al. 2019].
- **Frequency** (Bílek, Ebrová et al. 2019 review, arXiv:1909.07393) [opened, ar5iv]:
  - About 10% of early types have shells, and more in low-density environments. A small fraction of spirals have them too.
  - A single galaxy has from 1 to several tens of shells, at radii from about 1 kpc to more than 100 kpc.
  - Type I shells (Prieur 1990) are interleaved in radius and confined to a bicone. Type II shells are arcs spread all around the galaxy. Type III shells are irregular.
  - Cosmological simulations show intermediate and even major mergers can make shells (Pop et al. 2018).
- **Bílek et al. (2013, A&A 559, A110; arXiv:1309.1003), NGC 3923** [opened, ar5iv]:
  - The galaxy has 27 shells. The outermost lies at about 130 kpc and the ratio of outermost to innermost radius is about 65.
  - The shell system is axially symmetric about the host's **major axis** and bounded by a double cone.
  - Successive shells **alternate sides**, with 3 exceptions among 27.
  - The shells come from 3–4 generations (ages 2.7, 0.63 and 0.36 Gyr).
  - **Shell radius law:** t = P(r_n)·(n + ½), where P(r) is the radial period and n is the shell index. Each shell sits where stars on their (n + ½)-th radial oscillation are at apocentre. In a cored or isothermal potential, P grows roughly linearly with r, so spacing grows outward. Inner shells are younger in phase, closer together, and move outward more slowly.
  - Shell edges move outward over time: v_n ≈ 1/[(n + ½)·dP/dr].
- **Dupraz & Combes (1987)** [secondary]: dynamical friction blurs shell spacing, so spacing is a poor probe of the potential.
- **Sanderson & Helmi (2013, MNRAS 435, 378; arXiv:1211.4522)** [opened, ar5iv]:
  - The radial density of a shell is a caustic. In the cold limit ρ ∝ (r_s − r)^(−1/2) for r < r_s and zero outside. A finite width δ_r smooths it.
  - The peak sits at r_s − 0.765·δ_r, and density falls off as a Gaussian beyond r_s.
  - In projection this gives **limb brightening**: a sharp, bright outer edge with a gradual fade inward. Each shell is a thin bright arc with a soft inner side.
- **Renderer rules:**
  - Shell arcs are concentric about the host centre, cover about 90–180° in angle, and have a sharp outer edge and a soft inner edge.
  - Shells alternate sides along the major axis.
  - Shell spacing increases outward.
  - Shells are much fainter than the host and have the host's red colour (old satellite stars).

## 4. Stellar streams
- **Küpper et al. (2010, MNRAS 401, 105; arXiv:0909.2619)** [opened, ar5iv]:
  - Leading and trailing tails come out at the L1 and L2 points.
  - Epicyclic overdensities sit at y_C = ±(4πΩ/κ)(1 − 4Ω²/κ²)·x_L along the tail. For a flat rotation curve (κ = √2·Ω) that is y_C ≈ ±3π·x_L ≈ 9.4·x_L; for a point-mass potential it is about 37.7·x_L.
  - The tidal radius is x_L³ = GM/(4Ω² − κ²), which equals GM/(2Ω²) for a flat rotation curve.
  - Higher-order clumps repeat at roughly integer multiples of y_C.
  - On eccentric orbits the clump spacing oscillates, by factors of 1.7–7.5 for e = 0.25–0.75.
- **Küpper, Lane & Heggie (2012, MNRAS 420, 2700; arXiv:1111.5013)** [opened, abstract]: confirms the x_L formula and adds an "edge radius" larger than the pericentric tidal radius on eccentric orbits.
- **Stream width** [memory, the Johnston 1998 / Erkal et al. 2016 scaling]: the fractional width is w/r ≈ (m_sat / M_host(<r))^{1/3}, set by the tidal radius at pericentre. Examples:
  - Globular cluster (10^4–10^5 M☉): width of tens of pc against tens of kpc of length (GD-1 is about 20 pc wide and more than 10 kpc long).
  - Dwarf galaxy (10^8–10^9 M☉): width of a few kpc (Sagittarius).
  - Streams also lengthen roughly linearly with time, at a rate set by the energy spread.
- **Erkal, Sanders & Belokurov (2016, MNRAS 461, 1590; arXiv:1603.08922)** [secondary, via search]:
  - In spherical hosts the mean stream width stays constant over time.
  - In flattened or triaxial hosts, orbital-plane precession widens streams. Polar orbits give wider streams.
  - When the debris spreads fast enough within its orbital plane, it looks like a shell rather than a stream.
- **Geometry:** the leading arm lies inside the orbit (lower energy, shorter period) and the trailing arm outside. The two are an S-shape through the progenitor.

## 5. Halo stripping of satellites
- **Peñarrubia, Navarro & McConnachie (2008, ApJ 673, 226; arXiv:0708.3087)** [opened, ar5iv]:
  - A dwarf spheroidal must lose at least 90% of its dark mass before it begins to shed stars, for embedded stellar systems with R_c/r_s = 0.05–0.2.
  - Mass drops in steps at each pericentre and stays roughly flat in between.
  - Bound dark-matter fractions after 14 Gyr are 0.64, 0.39, 0.052 and 0.0013 for pericentre-to-apocentre ratios of 1:1, 1:2, 1:10 and 1:50.
- **Smith et al. (2016, ApJ 833, 109, "Preferential tidal stripping of dark matter versus stars in galaxies")** [secondary and memory]: a galaxy can lose 80–90% of its dark matter before losing 10% of its stars.
- **Cluster/Illustris study (arXiv:1811.04996)** [secondary]: about 30% of the dark halo is lost by first pericentre and about 50% after the first full orbit.
- **Renderer consequence:** a satellite on its first infall keeps its whole stellar body, with no stellar tails. Visible stellar tidal tails from a satellite imply several pericentres, or a very close one with r_peri/r_apo ≲ 0.1.

## 6. Rotation curves [memory]
- **Flatness:** spiral rotation curves rise within about 2 R_d and then stay flat to within ±10% out to the last HI point, which can be 3–10 R_d (Rubin et al. 1980; Bosma 1981; Begeman 1989).
- **Universal rotation curve** (Persic, Salucci & Stel 1996): curves still rise at the edge for faint galaxies and decline slightly for bright ones.
- **Baryon-to-halo transition:** the disk peaks at 2.2 R_d. A maximal disk supplies about 85% of V_c there (Sackett 1997). DiskMass finds a sub-maximal disk at about 60% for typical spirals (Bershady et al. 2011). Dark matter dominates beyond about 2–3 R_d.
- **Link to tails:** the tail criterion from Dubinski, Mihos & Hernquist (1999) above uses exactly this. Disk-dominated, slightly declining curves give long tails.

---

## Top 10 visible realism rules (testable), ranked by how visible a violation would be

1. **Tails only from prograde disks.** In a merger rendering, each disk that has a long tail must spin prograde relative to the orbit. A retrograde disk shows only a short, diffuse plume, under 1 disk radius. An equal-mass prograde–prograde pair shows 2 tails leaving from opposite sides, curving with the disk spin. Bridges point toward the companion. (Toomre & Toomre 1972; Barnes & Hernquist 1992)
2. **Tail length and thinness.** Tail length should fall between 2 and 5 optical disk radii (50–100 kpc for Milky-Way-size disks). The ratio of tail width to length should be ≤ 0.1–0.2. A tail's stipple density should stay above about 10% of the outer-disk density along most of its length and peak at the base. Tails thin and fade with a softened tip; they should not end in a hard cut. Generate shorter or no tails for "massive halo" galaxies. (Dubinski, Mihos & Hernquist 1996/1999: < 10:1 halo:disk mass, v_esc/v_c < 2.5)
3. **Elliptical flattening caps.** Never draw an elliptical with apparent b/a < 0.3 (flatter than E7). Sample apparent b/a from roughly 0.5–1.0 with a peak near 0.75–0.8. Giant (slow-rotating, core) ellipticals should have b/a ≥ 0.6 and mostly ≥ 0.75. Only lower-mass fast rotators reach b/a 0.3–0.6. (Weijmans et al. 2014: q = 0.25 ± 0.14 for fast rotators, 0.63 ± 0.09 for slow; Padilla & Strauss 2008)
4. **Sérsic n follows luminosity.** Set log n = −(M_B + 14.3)/9.4. Concretely, n ≈ 1–2 for dwarfs (M_B > −18), about 4 at M_B ≈ −20 and 5–8 for giants. A testable proxy is the ratio of radii containing 90% and 50% of the stipples: about 2.3 for n = 1 and about 3.7–4 for n = 4. (Graham & Guzmán 2003)
5. **Shell geometry.** Draw shells as concentric arcs about the host centre, aligned with the host's major axis inside a bicone. Successive shells alternate sides (at least 80% alternation). Radial spacing increases outward. Each arc has a sharp outer edge, with density peaking within about one edge-width inside it, and fades gradually inward following ρ ∝ (r_s − r)^−½. Use 3 to about 25 shells, with an outer-to-inner radius ratio up to about 60. (Bílek et al. 2013; Sanderson & Helmi 2013; Quinn 1984)
6. **Dynamical time ordering.** An equal-mass merger should look most disturbed at first passage and at coalescence, about 1.1 Gyr apart for parabolic orbits. Allow a "quiet" phase of maximum separation between them. Minor mergers take longer, following τ/τ_dyn = 0.216(M_h/M_s)^1.3 / ln(1 + M_h/M_s) · e^(1.9η). That gives about 3 Gyr for 1:10, against 1.5 Gyr for 1:3. (Lotz et al. 2008; Boylan-Kolchin et al. 2008)
7. **Blue knots and tidal dwarfs only in wet mergers.** Gas-rich spiral–spiral mergers get blue knots along the tails, with the most massive one (TDG, less than 10% of parent stellar mass) at or near a tail tip, within 15 R_e of the parent. Use about 1–2 surviving TDGs per tail-bearing merger, and put TDGs in only about 20% of mergers. TDGs are about 0.3 mag bluer in g−r than the parents. Dry (E+E) mergers get zero blue knots, zero TDGs, and smooth red fans and shells. (Bournaud & Duc 2006; Kaviraj et al. 2012; Mullan et al. 2011)
8. **Satellites keep their stars until the halo is gone.** A satellite drawn on first infall must have an intact stellar body with no tidal tails. Stellar tails or streams appear only after several pericentres or a very close one (r_peri/r_apo ≲ 0.1), because about 90% of the dark halo has to be stripped before stars are lost. (Peñarrubia et al. 2008; Smith et al. 2016)
9. **Stream width scales with mass, and clumps are evenly spaced.** Stream width ≈ r·(m_sat/M_host)^{1/3}. Streams from globular clusters are hair-thin (width/length ≲ 0.005), while dwarf streams are a few kpc wide. Leading and trailing arms make an S through the progenitor, with the leading arm on the inside of the orbit. Clumps repeat at about 9.4 x_L intervals for a flat rotation curve. (Küpper et al. 2010; Erkal et al. 2016; Johnston 1998)
10. **Elliptical centre and colour by luminosity.** Giants (M_V < −21.5) have a flattened core, with stipple density nearly flat inside about 1% of R_e. Fainter ellipticals have steep power-law cusps. The core-to-cusp transition runs over −22 < M_V < −20. The colour gradient is redder inward by only about 0.07 mag in g−r per dex in radius, so the tint changes subtly. Boxy isophotes go with giant, slow-rotating, core ellipticals; disky isophotes go with fainter fast rotators. Isophote distortion is only a few per cent of the radius (|a4/a| ≲ 0.04). (Lauer et al. 2007; La Barbera & de Carvalho 2009; Kormendy & Bender 1996; Emsellem et al. 2011)

### Sources opened in this session
arXiv:0707.2960, 1408.1099, 1102.4444 (via search), astro-ph/9509010, astro-ph/9807320, astro-ph/9902217, 0909.2619, 1111.5013, 0708.3087, 1909.07393, 1309.1003, 1211.4522, astro-ph/0605350, 1108.4410, 0905.0791, astro-ph/0303391, astro-ph/0609762, 0805.1246, and the Barnes & Hernquist 1992 ARA&A review (NED copy, §3).
