# 2. Dying-star objects: remnants, pulsar nebulae, planetary nebulae, wind bubbles

22 Dec 2026. Tags: **R** read in the source's page text (through a page-reading tool, not by eye), **A** abstract or search extract, **S** secondhand, **M** my arithmetic or small CPU test, **U** from memory, unchecked. [n] = source in section 6. Line ratios are in `elements/RESEARCH.md` section on object defaults and are not repeated. Superbubbles, hot halo and H II regions belong to the sibling reports; a remnant is handed over when its shock falls to the local gas dispersion.

**Main result.** One sheet formula draws remnants, wind bubbles and nebula rims. Only the shock surface is wrinkled; the filaments are never drawn, they appear where the sheet is seen edge-on. A CPU test gave Veil-like filaments and kept total light to 0.02 %. It proves the sheet integral, the conserved light and the fade. It does **not** yet prove that the scene's own gas makes the right wrinkles: the test used random wrinkles at the measured Cygnus Loop ratio. Scripts beside this file: `shell.py`, `pop.py`.

## 1. Rules

### How many

| Quantity | Rule | Milky Way | Basis |
|---|---|---|---|
| Core collapse | 0.0105 per Msun formed (Kroupa IMF, 8-100 Msun; 0.0089 above 9) M | 1.7 per century at the scene's 1.65 Msun/yr | massive stars 1.5 +- 0.5, 26Al 1.9 +- 1.1 per century R[1]. Their combined 1.63 +- 0.46 also uses nearby-galaxy rates that cannot be re-cut here, so it is not used |
| Type Ia | 1.6 +- 0.3 per 1000 Msun formed, rate falling as t^-1.13, none before 40 Myr R[2] | about 0.4 per century, for a history that also builds the stellar mass (0.26 if star formation were constant) M | **Disagrees** with 1.4 (+1.4/-0.8) from the historical record R[3] |
| Planetary nebulae (PNe) | 3.4-4.8e-7 per Msun of stars M (low end uses 38 Msun/pc2 locally, U) | 24,000 +- 4000 S[4]; 13 per kpc2 locally S[5] | death rate 1.4e-12 pc-3 yr-1 R[5] x 21,000 yr = 29 per kpc3; 13 / (2 x 220 pc) = 30, consistent M |
| Wolf-Rayet stars | about 700 per Msun/yr, clusters aged 3-6 Myr (ages U) | 1200 (+300/-100), height about 40 pc R[6]; one record shows 1900 +- 250, but the later revised text and a 2018 paper by the same authors keep 1200 | 31 % have rings; 5-6 % ejecta nebulae A[7] |
| Novae | points only | 26 +- 5 to 50 (+31/-23) per year A[8] | too small and faint to resolve; skip shells |

### Where
- **Core collapse:** at the young clusters, 3-40 Myr after birth (U). Disc fit: scale length 2.9 kpc, height 95 pc R[3]. In M31 and M33 they follow the arms A[9] R[10].
- **In superbubbles or not:** published shares are 50 % to 94 % A[11]. Do not choose a number: if a cluster has already had a supernova and its cavity still exists, the next one goes off inside it. It then makes no optical shell until it meets the wall.
- **Type Ia:** follow old stars; half thin disc, half 800 pc high R[3]. Share of remnants: 15 % M33 R[10], 23 % M31 A[9]; about 43 % of current LMC supernovae, from a rate ratio of 1.35 R[12]. Core collapse to Ia of 5:1 M suits the Milky Way; the LMC differs because of its history.
- **PNe:** old stellar disc and bulge. Height 285 pc bipolar, 424 pc others R[13]; other work gives 100, 200, 320 pc for bipolar, elliptical, round S[5].

### Remnant size, age and phase
n0 = hydrogen per cm3, E51 = energy/1e51 erg, t in kyr. Phase is decided **per direction**, not per object.

| Phase | Law | Basis |
|---|---|---|
| Free expansion | v_ej = sqrt(10E/3M); joined to the next by R = (R_free^-5 + R_ST^-5)^(-1/5) | join is mine, provisional: SN 1006 gives 9.1 pc against 9.6 A[14]. Replace by Truelove & McKee eqs. 75-82, which I could not read |
| Sedov-Taylor | R = 5.0 (E51/n0)^0.2 t^0.4 pc; v = 0.4 R/t | R[15] |
| Shell forms | t = 44 E51^0.22 n0^-0.55 kyr, R = 22.6 E51^0.29 n0^-0.42 pc, about 200 km/s. Clumpy gas: 96 n0^-0.62 kyr, 30.2 n0^-0.46 pc | R[15] |
| Snowplough | R grows as t^(2/7) | U (standard) |
| Merging | v = local dispersion (about 10 km/s); hand over the hole and its momentum, 2.8e5 n0^-0.17 Msun km/s | R[15] |

Scatter for 43 Milky Way remnants (log-normal): energy 2.7e50 erg, factor 3.5; density 0.069 cm-3, factor 5.1 R[16]. Selected by having X-ray spectra, so not a fair sample. Magellanic sizes need density probability close to 1/density R[17].

| n0 | shell forms | optical until 70 km/s (my cut-off) | L(Halpha) at shell formation (M, from [18]) |
|---|---|---|---|
| 0.1 | 156 kyr, 59 pc | 280 kyr, 70 pc | 1.1e36 erg/s |
| 1 | 44 kyr, 23 pc | 120 kyr, 30 pc | 3e36 |
| 10 | 12 kyr, 9 pc | 52 kyr, 13 pc | 1e37 |

- **Population test (M).** These laws, density 0.03-30, and the M31 survey's brightness limit give a median diameter of 49 pc and slope 2.0 for N(<D) over 17-50 pc. Observed: peaks at 48 pc (M31) and 45 (M33), slopes 2.53 and 2.38 R[9,10]; LMC mean 39-41 pc, slope 0.96 R[19]. My differential peak is nearer 25 pc, so the match is only partial. Slope runs 1.7-3.5 with the assumed density range.
- **Count (M).** About 850-1100 optical remnants per 2 supernovae a century if all explode outside cavities; at 40-50 % outside, **roughly 350-550 in the Milky Way**, plus several hundred still adiabatic (X-ray, radio). Catalogued: 310, of which 46 % seen in X-rays and 32 % in optical R[20], so most are hidden by dust or faintness. M33 has 217 candidates A[21]; the rule gives only 70-170 at 3.1e-3 per year R[22], so it may run low there.

### Brightness and spectrum
- **Radiative shock:** F(Hbeta) = [7.44e-6 v^2.41 + 9.86e-6 v^2.28] n0 erg/s/cm2, v in 100 km/s; the second (precursor) term only above about 150 km/s S[18]. Halpha is about 3 times this. M31 remnants span log L(Halpha) 34.8-37.2 R[9]. [S II]/Halpha > 0.4 in 86 % of M33 spectra R[21].
- **Balmer-only shock** (over 200 km/s, partly neutral gas): one Halpha photon per 5-10 neutral atoms entering R[23], so F = 0.15 n_neutral v h nu. Zone 1e15/n cm thick: always unresolved.
- **X-ray, thermal:** kT = 1.2 keV (v/1000 km/s)^2 R[24]; LMC remnants cluster at 0.25-0.45 keV R[12]; typical 7e34 erg/s in M33 A[25]. Use the existing 30-element table.
- **X-ray, synchrotron:** rims 1-5 % of the radius in Tycho A[26], only above about 2000 km/s (U): about 40 objects (M).
- **Radio:** spectral index 0.5 for shells (range 0.3-0.8), 0-0.3 for pulsar nebulae R[27]. Brightness against size scatters by a factor of 10 R[20]; do not use it as a law.
- **Infrared:** 62 % of LMC remnants detected; dust 45-80 K, 0.001-0.8 Msun R[28].
- **Gamma:** about 1e35 erg/s for remnants hitting clouds (W44, IC 443) A[29]; 30 likely detections of 279 R[30].

### Planetary nebulae
- **Size and age:** true expansion 42 km/s; 0.9 pc after 21,000 +- 5000 yr R[5]. So a complete sample has radii spread evenly from 0 to 0.9 pc. The Gaia sample does not: 54 % are under 0.3 pc, mean 0.59 R[13]; large faint ones are easily missed, but the mismatch is open.
- **Brightness:** log S(Halpha) = -3.63 log r - 5.34 (erg/s/cm2/sr, r in pc); thin nebulae -3.75, -5.73; thick -3.32, -4.97; distance scatter 28 % R[31]. Gives 7e34 erg/s at 0.1 pc and 2e33 at 0.9 pc (M).
- **[O III] luminosity function:** N ~ e^(0.307M) (1 - e^(3(M*-M))) R[32]. M* = -4.54 (2.5e36 erg/s, M) comes from a multi-galaxy fit likely to include held-out galaxies: **re-cut to M31: -4.47, see `planetary-nebulae.md`.** M31 within 2.5 mag of M*: 39e-9 per Lsun in the disc, 274e-9 in the halo R[32].
- **Shapes**, which depend strongly on the sample:

| Sample | Round | Elliptical | Bipolar | Multipolar |
|---|---|---|---|---|
| Within 2 kpc R[13] | 17 % | 37 % | 24 % | - |
| Northern, 255 A[33] | 26 | 61 | 13 | - |
| Young, Hubble R[34] | 3.4 | 30-35 with bipolar* | see left | 20 |

*Page tool was unclear whether this is each or both together. Point symmetry adds to these classes: 45 % of young nebulae R[34]. Faint halos: 60-70 % of well-imaged ones, about 1/1000 of peak A[35].

## 2. Shapes, and what procedural nebulae get wrong

- **Filaments are folds in a sheet.** The Cygnus Loop's shock is "a nearly edge-on sheet, gently rolling along our line of sight"; brighter parts are deeper columns or several crossings R[36]. Halpha arises within 1e14 cm of the shock.
- **Wrinkle size is measured.** Amplitude/wavelength 0.04-0.08; direction varies 10 degrees over 5" and 30 on larger scales; cause: about 20 % density variations upstream R[37]. My check (M): a 20 % denser lump of size L/2 slows the front 10 % and leaves it 0.05 L behind. The measured ratio follows from density alone.
- **[O III] and Halpha differ.** [O III] is smooth and sinuous and leads by 2-3" (about 0.01 pc); Halpha and [S II] are clumpy. Strands are 1-2" thick, 0.004-0.007 pc R[37]. This edge offset gives the blue-to-red ordering.
- **Only parts of a shell glow in optical.** In the Cygnus Loop, 130 km/s shocks in gas of 6 cm-3 R[38] sit on a remnant expanding several times faster elsewhere (M). A full bright optical ring is wrong for most remnants.
- **Young core collapse (Cas A):** forward shock 150", reverse 100", 4200-5200 km/s; cavities 0.5-1' across the ejecta; unshocked web about 0.01 pc; knots beyond the shell R[39]. **Type Ia** (Tycho, SN 1006, Kepler) are rounder and more symmetric A[40].
- **Barrel shapes** follow the magnetic field where the shock runs across it. Of 20 two-sided remnants, 11 have axes within 40 degrees of the Galactic plane direction, 7 beyond 70 A[41].
- **Mixed morphology** (radio shell, X-ray centre; W44): about 40 of 295 S[42]; old, dense surroundings. Catalogue types: 80 % shell, 12 % composite, 3 % filled R[20].
- **Crab:** here filaments **are** real threads, not folds: swept-up ejecta fingers holding 60-75 % of the swept mass R[43], around a smooth synchrotron cloud whose infrared index steepens from 0.35 (centre) to 0.80 (edge) R[44]. 7.6' long at 2 kpc = 4.4 pc.
- **Ring and Helix:** thick ionised shell, not a thin bubble. Ring: about 20,000 globules of 0.2" at 782 pc, 10 faint arcs 280 yr apart, near pole-on triaxial shell A[45]. Helix: 23,000 knots in an annulus 170-450" at 213 pc R[46]. Cat's Eye: 11 or more shells, about 1500 yr apart A[47].
- **Wolf-Rayet:** 29 % clean bubbles, 39 % broken shells, 32 % mixed, of 31 R[48]. NGC 6888: about 5 pc, 85 km/s, inside a rounder [O III] bubble A[49]. Mean diameter 12 pc (Milky Way), 19 (M33) A[7].

**Usual mistakes** (my judgement): noise used as density, giving smoke; every line drawn from one shape; whole shells lit evenly; gas made opaque; PNe with no layers or halo; every remnant glowing in Halpha.

## 3. Models

All are primitives in the existing octree list (`VtPrim`, 96 bytes). An `HII` shell kind and a smooth chord function (`neb_shell_chord`) are defined, but no shader uses them: the march reads clouds, clusters and cavities. **Main change needed:** a shell branch that returns two hits, near and far, at their own depths, so dust between them is right. Two ordinary `VtPrimHit` entries carry this without changing the frozen struct, but use two of the 16 slots per ray.

**What feeds them:** `associationClock` (generation, age) and the cluster mass draw give core collapse, cavities and Wolf-Rayet stars; the delay law planned in `populations/DESIGN.md` gives Ia; the surviving-mass table gives PNe; the gas maps give density, height and O/H. **Metallicity:** the shock tables come in five abundance sets, so lines follow O/H; I found no measured rule for how counts or sizes change with it.

### A. Wrinkled sheet (remnants, wind bubbles, nebula rims)
**Surface.** f(p) = |p - c| - R(n)(1 + w(n)), n = direction. R(n) uses the section 1 laws with the gas density of that direction, sampled from the scene's gas in 6-26 directions. This gives dents, blow-outs and offset centres. w is the scene's own turbulence read on the sphere, with amplitude 0.05 x wavelength in every octave.

**Light through one sheet.** With layer thickness d and Q the Gaussian cumulative function, over a ray piece from t_a to t_b on which f is nearly straight:

    I = F/(4 pi) * (t_b - t_a) * [Q(f_b/d) - Q(f_a/d)] / (f_b - f_a)

where F is power per unit area of shock. If f_a = f_b, use the Gaussian value. There is no root search or edge clamp, and light is conserved: an edge-on fold brightens to about sqrt(R d). Rays only sample the thin band the wrinkles can reach, so clamp w smoothly to that band; my test picture has two small holes where it left the band.

**Fading.** Drop wrinkles below a pixel and widen the layer instead: d^2 -> d^2 + R^2 (variance dropped). Total light held to 0.1-0.6 %, and the picture to 6 % at the scale of the dropped wrinkles, down to a smooth shell (M). Under 2 pixels: a point of the same luminosity. Smaller still: into the brick average. All use the same luminosity.

| Samples per side of shell | Mean pixel error | After 1-pixel blur | Total light |
|---|---|---|---|
| 4 | 24 % | 10 % | +0.3 % |
| 8 | 15 % | 5 % | -0.02 % |
| 16 | 7 % | 2 % | +0.1 % |

**Layers sharing one f:** (1) radiative [O III], shifted out about 0.01 pc; (2) Halpha, [S II], [N II], with extra short-scale wrinkles; (3) Balmer-only; (4) synchrotron rim, one-sided, F ~ K B^1.5, B(n) = B0 sqrt(cos^2 + 16 sin^2) of the angle to the field, giving barrels; (5) swept dust at 45-80 K. Each direction chooses radiative or not from its own age against its own shell-formation time.

**Hot inside.** density = 4 n0 (r/R)^9 holds exactly the swept mass (M). Emission goes as (r/R)^18, whose ray integral is a polynomial in t. For old remnants in dense gas (over about 5 cm-3, my choice), add a flat core for the mixed type.

**Ejecta, under about 2 kyr.** A second sheet at the reverse shock with much larger wrinkles (cells 0.2-0.4 R), plus knots from a thresholded tile. More lopsided for core collapse than Ia.

**Cost (counted, not timed).** Bake R, w and emission per direction in an octahedral map (128 x 128, 64 kB); 64 maps = 4 MB. Then 2-4 texture reads per ray near the centre, up to 16 at the rim, about 10 operations each. Rays that miss pay one sphere test. Finer detail comes from the shared turbulence tile. When the camera is inside, clip t at 0.

### B. Pulsar nebula
Stretched ellipsoid, radius 1.1 pc at 1 kyr growing as t^(6/5) R[43], until the reverse shock returns at 7 (M/10)^(5/6) E51^-0.5 n0^(-1/3) kyr R[43]; then crush and displace it. Power Edot = E0 (1 + t/tau)^-((n+1)/(n-1)); shares 1e-4 radio, 1e-3 X-ray, wide scatter R[43]. The X-ray size is smaller than the radio. Smooth emission: one chord and two index values. Threads: a **cell-edge** pattern on two or three nested sheets, using integral A. Torus and jets only close up. Cost about 1.5 times A. 40-50 are known in the Milky Way and Magellanic Clouds A[43].

### C. Planetary nebula
- **Shape:** one family. Slow-wind density g = 1 - a (1 - exp(-2b cos^2 T)) / (1 - exp(-2b)), T from the pole R[50]; surface radius ~ g^(-1/5) (my scaling). a = 0 is round, a about 0.5 elliptical, a = 0.999 with b = 10 a strong bipolar (NGC 6302 values R[50]). Turn the axis with radius for point symmetry; two axes for multipolar. Tie large a to younger, more massive progenitors, hence lower height.
- **Light:** nested shells of constant emission, each a closed chord: inner He II, then [O III], then Halpha, then [N II] with [S II] at the rim. Radii come from the photon budget and thickness (optically thin ones lack the outer layers). Rim brighter than shell by 2-5 A[51]; halo 1/1000. Scale the total to the brightness-radius law.
- **Knots:** 20,000 in a tile on the [N II] layer, tails pointing away from the star, for r over about 0.1 pc. Drop when under a pixel, keep their light.
- **Cost:** 4 chords (4-8 square roots), or model A for bipolars; no march. Only [O III] nebulae within a few magnitudes of the top matter in a galaxy view: as points.

### D. Wind bubble
R = 0.76 (L/rho)^(1/5) t^(3/5) (coefficient U, recomputed M), from the star's wind power. Model A, with an [O III] skin outside clumped Halpha and [N II]. Seed classes 29/39/32 % from density contrast. About 400-600 objects (31 % of the stars).

**Light echoes:** skip; of the anchors only Cas A shows them clearly R[39].

### How many are drawn

| View | Resolved | Points or average |
|---|---|---|
| From the Sun | about 40-60 remnants and 160 PNe within 2-2.5 kpc (M) | the rest |
| Whole galaxy, 30 pc pixels | none; remnants are 1-2 pixels | about 1000 remnants, 1000-2500 PNe in [O III] |
| Inside or beside one | 1-5 | the rest |

## 4. Checks

| Check | Must match |
|---|---|
| Size distribution, same brightness cut | M31 156 objects, slope 2.53, peak 48 pc; M33 199, slope 2.38 [9,10] |
| Cygnus Loop, 18 pc at 725 +- 15 pc A[52], 10-20 kyr | wrinkle ratio 0.04-0.08; [O III] ahead by 2-3"; strands 1-2"; image power close to k^-2 [37]. My test gives k^-1.2 to k^-2.5 by patch and estimator, so it is consistent but not a proof. Weaker small wrinkles did not improve it and cut filament contrast by up to 4 times |
| SN 1006, 9.6 pc, 1000 yr, 0.05 cm-3 A[14]; Tycho; Kepler (3.3 to over 7 kpc, disputed A[53]) | near-round, thin Halpha rim with no [S II]; two bright X-ray caps in SN 1006 (U) |
| Cas A | shock radii 150" and 100"; cavities 0.5-1' [39] |
| W44, IC 443; Vela (250 +- 30 pc, 11 kyr A[54]) | radio shell, X-ray centre, 1e35 erg/s gamma; broken faint strands |
| Crab | 4.4 pc long; index 0.35 to 0.80 [44] |
| LMC, 59 remnants | radio index 0.52 +- 0.13 [19]; kT 0.25-0.45 keV [12] |
| Ring, Helix, Cat's Eye | knot counts, layer order, arc spacing [45-47]. Dumbbell: no numbers found |
| Light | luminosity the same within 1 % at every zoom |

## 5. Build order

1. **Two-hit shell primitive with model A**, for radiative remnants and the Halpha and [O III] layers. Largest gain: Veil-type filaments, and it also upgrades compact H II rims and cluster bubbles.
2. **Seeding** from clusters (core collapse) and old stars (Ia, PNe), with density-per-direction radii. 
3. **PNe:** nested chords and [O III] points. Very cheap.
4. **X-ray and radio layers** on the same primitive, with the existing line table.
5. **Named objects** from the catalogue; Crab nebula model; Cas A ejecta.
6. Knots, wind bubbles, polarity classes.

Time step 1 first: remnants filling the screen are the risk, up to 16 reads per ray.

**Still open:** share of supernovae inside cavities; Ia rate; [O III] shock efficiency by speed (needs the shock tables); Truelove-McKee coefficients; which density range the scene actually gives at cluster positions.

## 6. Sources and requests

Numbers are arXiv identifiers (open as arxiv.org/abs/NUMBER) unless noted. 1 Rozwadowska 2009.03438 (2021). 2 Maoz & Graur 1703.04540 (2017). 3 Adams 1306.0559 (2013). 4 Frew 2008 via 1704.01718 (2017). 5 1307.6189 (2013), citing Frew 2008. 6 Rosslowe & Crowther 1412.0699 (2015). 7 M33 rings 2403.12754 (2024); 1006.0625 (2010). 8 Shafter 1606.02358 (2017); ac8d5e (2022, DOI 10.3847/1538-4357/ac8d5e). 9 Lee & Lee 1403.4335 (2014). 10 Lee & Lee 1407.3125 (2014). 11 astro-ph/0106359 (2001); 1209.5728 (2012). 12 Maggi 1509.09223 (2016). 13 2109.12114 (2021). 14 1211.6443 (2012); 0709.0956 (2007). 15 Kim & Ostriker 1410.1537 (2015). 16 Leahy 2003.08998 (2020). 17 Badenes 1003.3030 (2010). 18 Dopita & Sutherland 1996, formula as quoted in 0809.0409 (2008). 19 Bozzetto 1703.02676 (2017). 20 Green 2411.03367 (2024). 21 Long 1801.10215 (2018); count from a search extract. 22 Sarbadhicary 1605.04923 (2017). 23 Heng 0908.4080 (2010). 24 Vink 1112.0576 (2012). 25 1708.01239 (2017). 26 Tran 1509.00877 (2015). 27 1104.4047 (2011). 28 1312.0460 (2013). 29 Uchiyama 1008.1840 (2010). 30 Acero 1511.06778 (2016). 31 Frew 1504.01534 (2016). 32 Bhattacharya 1903.02597 (2019). 33 Manchado astro-ph/0002073 (2000). 34 Sahai 1101.2214 (2011). 35 Corradi, IAU Symp. 209 (2003); astro-ph/0401056. 36 Blair astro-ph/9906015 (1999). 37 Raymond 2010.12911 (2020). 38 Raymond 2004.09567 (2020). 39 Milisavljevic 2401.02477 (2024). 40 Lopez 0910.3208 (2009), 1306.2638 (2013). 41 2311.12140 (2023). 42 source not traced (a paper citing Vink 2012); do not calibrate on it. 43 Gaensler & Slane astro-ph/0601081 (2006). 44 Temim 2406.00172 (2024). 45 Wesson 2024 (MNRAS 528, 3392); 2501.12223 (2025). 46 Meixner astro-ph/0509887 (2005). 47 NASA Hubble page. 48 Toala 1503.06878 (2015). 49 1204.5742 (2012); astro-ph/0003053 (2000). 50 1405.7518 (2014). 51 astro-ph/0603422 (2006). 52 Fesen 2109.05368 (2021). 53 1512.05730 (2015); 0803.4011 (2008). 54 astro-ph/9902230 (1999); NOIRLab 2406 (2024).

**Held-out care.** No M83, M101, M81, NGC 2403, PHANGS or multi-galaxy remnant sample was used. To re-cut or avoid: M* of the PN luminosity function; nearby-galaxy supernova rate samples; radio brightness-size calibrations.

**Downloads to ask for** (sizes and licences not stated on the pages I saw unless given)

| Item | Why | Where |
|---|---|---|
| Green catalogue, 310 entries: position, angular size, flux, type. No distances in that column list | named remnants; needs a separate distance list | mrao.cam.ac.uk/surveys/snrs. No licence or terms stated on its information page |
| MAPPINGS III shock library, 100-1000 km/s, five abundance sets | line spectra by shock speed, all bands | 0805.0204 (2008) |
| M31 and M33 remnant tables | check 1 | VizieR J/ApJ/786/130 (M31); M33 with 1407.3125 |
| PN distance and brightness catalogue, over 1100 objects | named PNe, brightness law | with 1504.01534 |
| Hubble Cygnus Loop mosaics (2015) | wrinkle and offset check | Hubble Heritage |
