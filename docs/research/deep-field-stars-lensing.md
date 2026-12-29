# Reference relations for a procedural sky: deep fields, foreground stars, strong lensing

Sources are marked like this:
- **[opened]**: I fetched the arXiv abstract page or the full text (ar5iv) in this session and checked the number there.
- **[search]**: the number came from search-result snippets or secondary citations. It needs a check.
- **[memory]**: the number is from my own knowledge and I did not verify it in this session. Treat it as approximate and confirm it before citing it formally.

Cosmology where needed: flat ΛCDM, H0≈70, Ωm≈0.3.

---

## 1. Deep fields

### 1.1 Galaxy number counts
- **HUDF** (Beckwith et al. 2006, AJ 132, 1729, arXiv:astro-ph/0607632) **[opened]**
  - The field covers **11 arcmin²** in four ACS filters (F435W, F606W, F775W, F850LP).
  - It reaches **m_AB ≈ 29** for point sources (10σ) and catalogues **≥10,000 objects**.
  - Dropout samples: **504 B-dropouts, 204 V-dropouts, 54 i-dropouts**.
  - This works out to about **~900 objects per arcmin² (≈3×10⁶ deg⁻²) to m≈29–30**.
- **Metcalfe et al. 2001** (MNRAS 323, 795, arXiv:astro-ph/0010153) **[opened]**: the William Herschel Deep Field covers 7′×7′ to **B≈28.5**. Low-q₀ (open, or Λ-like) models fit the counts. The abstract does not give slope numbers.
- **Count slopes** **[memory]**, from the Metcalfe/Shanks "Galaxy number counts" series and Gardner et al.; the shape is consistent with HDF and HUDF counts.
  - B band: dlogN/dm ≈ **0.45–0.5** at B≈18–25, flattening to **≈0.3–0.35** at B≳25.
  - R/I bands: **≈0.33–0.4** at 20–24, flattening to **≈0.25–0.3** at I≳24.
  - K band: **≈0.6** for K<17, falling to **≈0.25–0.3** at K≳18.
  - Every slope is below the Euclidean value of 0.6 at faint magnitudes. This is why the faint end converges and the sky background does not diverge (Olbers).
  - Practical generator: N(<m) ∝ 10^{α m} with α≈0.4 for m<24 and α≈0.3 for 24<m<30. That gives roughly 2–2.5× more galaxies per magnitude fainter.

### 1.2 Angular size vs magnitude and redshift
- **van der Wel et al. 2014** (ApJ 788, 28, arXiv:1404.2844) **[opened]**: at fixed stellar mass, R_e ∝ **(1+z)^−1.48** for early types and **(1+z)^−0.75** for late types, over 0<z<3.
- **Shibuya, Ouchi & Harikane 2015** (ApJS 219, 15, arXiv:1503.07481) **[opened]**
  - Sample of about 190,000 galaxies at z=0–10.
  - The log-normal size distribution has **σ_lnR ≈ 0.45–0.75**, with no evolution in that width.
  - The median Sérsic index of star-forming galaxies is **n≈1.5**.
  - The galaxy-to-halo size ratio is **≈1–3.5%**.
  - The body gives r_e ∝ (1+z)^β with **β≈−1.0 to −1.3** at fixed luminosity **[memory, body not opened]**.
- **Conselice 2014** (ARA&A 52, 291, arXiv:1403.2783) **[opened]**: galaxies at fixed stellar mass are **2–5× smaller at high z**.
- Typical apparent half-light radii in HST deep fields **[memory]**, from Roche et al. 1996 and Ferguson et al. 2004:
  - r_h ≈ **0.5–1″ at I≈22**
  - **≈0.3″ at I≈25**
  - **≈0.1–0.2″ at I≈28**
  - Faint deep-field galaxies are barely resolved: only a few to tens of HST pixels across.

### 1.3 Angular-diameter distance turnover **[memory, standard cosmology]**
Angular scale (kpc per arcsec) by redshift:

| z | 0.1 | 0.3 | 0.5 | 1 | 1.6 | 2 | 3 | 4 | 6 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| kpc/″ | 1.8 | 4.5 | 6.1 | 8.0 | **8.5 (max)** | 8.4 | 7.7 | 7.0 | 5.8 | 4.3 |

- D_A peaks at **z≈1.6**. A fixed-size rod looks smallest there and slightly larger beyond it.
- Real galaxies shrink as (1+z)^−1. So their angular sizes keep falling slowly past z≈1.6, close to flat, rather than growing again.

### 1.4 Surface-brightness dimming **[standard physics: Tolman]**
- Bolometric surface brightness falls as I ∝ (1+z)^−4, which is **Δμ = 10 log₁₀(1+z) mag arcsec⁻²**:
  - **2.5 mag at z=0.78**
  - **3.0 mag at z=1**
  - **4.8 mag at z=2**
  - **6.0 mag at z=3**
- Per unit frequency in a fixed band, the dimming is (1+z)^−3 times the K-correction.
- Consequence: low-surface-brightness discs, spiral arms and tidal features vanish first at high z. Only compact, high-SB star-forming knots survive, which partly explains the "clumpy and peculiar" look.

### 1.5 Colour with redshift **[memory]**
- **z≈0.3–1.2, passive galaxies**: the 4000 Å break moves through R, I and z, so ellipticals at these redshifts look **red or orange** in optical composites. This is the cluster red sequence.
- **z≈1–3, star-forming galaxies**: the optical bands sample the rest-frame UV. They have flat f_ν, so they look **blue, white or pale** in optical composites. The faint end of a deep field is dominated by these **"faint blue galaxies"**.
- **z≳4 (Lyman break)**: the galaxy has no flux blueward of the redshifted 912/1216 Å (B-, V- and i-dropouts). It looks **red, or appears only in the reddest band**.
  - These are rare: about 1–5% of HUDF objects (504/204/54 dropouts out of 10⁴; Beckwith 2006 **[opened]**).
- Rule: the faint population is **mostly blue/white**, and red objects are a minority. It is not true that "everything faint is red".

### 1.6 Morphology mix vs redshift
- **Mortlock et al. 2013** (MNRAS 433, 1185, arXiv:1305.2204) **[search]**
  - Sample: M*≥10¹⁰ M☉ galaxies at z=1–3 (CANDELS/UDS).
  - **Peculiars dominate at z>2**, with a substantial spheroid population and very few clean discs.
  - The transition (spheroid + disc = peculiar) happens at **z_trans = 1.86±0.62**.
- **Local fraction** **[memory]**: irregular/peculiar galaxies are **≲10%** of bright galaxies.
- **Deep counts** **[memory]**: peculiars rise to **~30–40% at I≈25** (Abraham et al. 1996; Brinchmann et al. 1998; Conselice et al. 2005), and to **>50% at z>2**.
- **Buitrago et al. 2013** **[memory]** (MNRAS 428, 1460, arXiv:1111.6993): massive galaxies at z>2 are **~70% disc-like or peculiar**, and spheroids dominate only at z<1.
- Grand-design spirals with clear arms: these are effectively **absent at z>2**. A few exceptions exist, e.g. BX442 at z=2.18 (Law et al. 2012, **[memory]**).

### 1.7 Clustering
- **Correlation function** **[memory]**: w(θ) = A_w θ^{1−γ} with **γ≈1.8, so w ∝ θ^−0.8** (Peebles 1980; Totani & Yoshii; Roche et al.).
  - The amplitude falls with depth, to A_w(1′) ~ 10⁻²–10⁻¹ at R≈24–26.
- **Close pairs and mergers** **[memory]**: the pair fraction rises as **(1+z)^m with m≈1.5–3** (Le Fèvre et al. 2000; Lotz et al. 2011).
  - About **5–10% of galaxies at z≈1–2** have a companion within ~20 h⁻¹ kpc (≈2–3″).
- **Practical consequence**: a random (Poisson) scatter looks wrong. Place a fraction of faint galaxies in groups and pairs; a Neyman–Scott or Soneira–Peebles hierarchical process reproduces θ^−0.8.

---

## 2. Foreground stars

### 2.1 Star counts at high latitude
- **Bahcall & Soneira 1980** (ApJS 44, 73; ADS 1980ApJS...44...73B) **[search]**
  - Disk + spheroid model that predicts star density vs magnitude, latitude and longitude.
  - Appendix B gives simple formulae accurate to about 15%.
- Values at the Galactic pole **[memory]**:
  - **N(<V=20) ≈ 10³ deg⁻²**
  - **N(<V=25) ≈ 3–5×10³ deg⁻²**
- Count slopes **[memory]**:
  - dlogN/dm ≈ **0.2–0.3** at V≈12–18, where disk dwarfs dominate.
  - The slope **flattens to ≈0.1** at V≈20–26, where halo dwarfs dominate and the edge of the halo flattens the counts.
- **Santiago, Gilmore & Elson 1996** (MNRAS 281, 871, arXiv:astro-ph/9506105) **[opened]**
  - 13 deep HST WFPC2 high-latitude fields; the counts agree with standard Galactic models.
  - Faint red M dwarfs/subdwarfs make up <25% of the dark halo.
- **Stars vs galaxies** **[memory]**:
  - Stars outnumber galaxies brighter than V≈19–20.
  - Galaxies dominate fainter. By V≈25 galaxies outnumber stars by about **50–100:1**, and by m≈29 (HUDF depth) by **≳500:1**.
  - The HUDF contains only **tens** of stars among ~10⁴ galaxies (Pirzkal et al. 2005, **[memory]**).
- Practical rule: star N(<m) grows roughly 1.6–2× per magnitude at the bright end and ~1.25× per magnitude at the faint end. That is much shallower than galaxies (~2.5×).

### 2.2 Stellar colour distribution **[memory]**
- **Faint high-latitude stars** (V≳18): mostly **halo main-sequence turnoff stars** (F/G, B−V≈0.4–0.6, appearing **white-yellow**) and **disk K/M dwarfs** (V−I≈1.5–3, appearing **orange-red**).
  - The colour distribution is bimodal: a blue peak at g−r≈0.3 (halo turnoff) and a red peak at g−r≈1.4 (M dwarfs). This is well established in SDSS star counts (Jurić et al. 2008, ApJ 673, 864).
- **Bright foreground stars** (V<14): a mix of G/K dwarfs and K giants, so they look **yellow-white to orange**.
- **Blue stars** (O/B/A, B−V<0): essentially **absent** at high latitude. The exceptions are white dwarfs and blue horizontal-branch stars, at about 1% or less.
- Rule: never draw a deep-field foreground star as saturated pure blue. The ratio is about 1 blue-white : 1 yellow : 1–2 orange/red.

### 2.3 Diffraction spikes
- **HST**: a **4-vane spider** makes **4 spikes at 90°**.
  - The spike angle is fixed in the detector frame, so **every star in a frame shares the same spike angle**.
- **JWST**: about **6 strong spikes at 60°** come from the hexagonal segments and outer outline, plus **2 fainter horizontal spikes** from the vertical strut, giving 8 in total.
  - The angles differ slightly between the PSF core (2–5 λ/D, hexagonal outline) and the wings (>5 λ/D, individual segments). Sources: arXiv:2207.05632 (Rigby et al. 2023, JWST commissioning performance) **[search]**, and NASA/STScI explainer pages.
- **Spike length scaling** **[derived; standard Fraunhofer]**:
  - Spike surface brightness falls roughly as **r⁻²** along the spike.
  - The visible length to a fixed detection threshold therefore grows as **√F**: **L ∝ 10^{−0.2m}, so it doubles every 1.5 mag** and grows 10× per 5 mag.
  - Faint stars (more than about 5–6 mag above the image limit) show **no spikes**.
  - Spike width is constant at about **λ/D** (HST about 0.05–0.1″) and does not grow with brightness.
- **Saturation and bleed**:
  - Saturated CCD pixels bleed along the **readout columns**, in one fixed axis for all stars (HST ACS/WFC3-UVIS, ground CCDs).
  - The bleed length grows roughly ∝ F, so it is much longer than the spikes for the brightest stars.
  - **HgCdTe IR detectors (WFC3-IR, JWST NIRCam) do not bleed**. They show saturated, flat-topped or "hole" cores instead.
  - Bright stars also show a broad halo and a few circular **ghosts** offset in a fixed direction. (Note on reference [memory].)

---

## 3. Strong lensing

### 3.1 Galaxy-scale Einstein radii
- **SLACS sample** (Bolton et al. 2008, ApJ 682, 964, arXiv:0805.1931) **[opened]**
  - 131 candidates; **63 grade-A lenses** modelled with SIE.
  - Lens redshift z_l ≈ 0.05–0.5; σ ≈ 160–400 km/s; source redshift z_s ≈ 0.2–1.2.
  - From Table 5 (n=60, compiled from the ar5iv text), **b_SIE ranges 0.69–1.78″ with median ≈1.19″**.
  - Confirmation rate rises from about 20% at predicted θ_E=0.5″ to about 100% at 2″.
- **Auger et al. 2009** (ApJ 705, 1099, arXiv:0911.2471) **[opened]**
  - 85 grade-A lenses: about 80% ellipticals, 10% spirals, the rest lenticulars.
  - M* ≈ 10^10.5–10^11.8 M☉; stellar mass fraction inside θ_E ≈ **0.4** (Chabrier IMF).
- **SIS relation** **[standard]**: θ_E = 4π(σ/c)² D_ls/D_s ≈ **1.15″ (σ/250 km s⁻¹)² (D_ls/D_s)/0.8**.

### 3.2 Einstein radius vs effective radius
- From SLACS Table 4/5 (compiled from the ar5iv text) **[opened]**: θ_E/R_e has **median ≈0.6** and range 0.2–1.3, using de Vaucouleurs R_e.
- Koopmans et al. 2006/2009 quote **⟨R_Ein/R_eff⟩ ≈ 0.7** with small scatter **[search]**.
- Consequence: arcs and rings sit **inside or at the lens's half-light radius**, superposed on bright lens light. In real images the lens galaxy usually has to be subtracted before the arcs stand out.

### 3.3 Image separations, multiplicity, quad fraction
- **Image separation**: Δθ ≈ 2θ_E. Galaxy lenses give **~1–3″**. Groups add a tail at 3–10″, and clusters give >10″ (up to 22″ for SDSS J1029+2623 **[memory]**).
- **SQLS statistical sample** (Inada et al. 2012, AJ 143, 119) **[search]**: 26 lensed quasars with 1″<θ<20″ out of 50,836 quasars, which is about **1 lens per 2000 quasars**.
- **Oguri & Marshall 2010** (MNRAS 405, 2579, arXiv:1001.2037) **[opened]**
  - Predicted **quad fraction ≈15% for lensed quasars** and **≈30% for lensed SNe**.
  - Expected yields: about 8000 lensed quasars in LSST, about 3000 of them with good time delays.
- **Observed samples** are quad-rich because of magnification bias. In CLASS radio lenses about **1/3 are quads** (Browne et al. 2003 **[memory]**). Optical samples give about **1:3–1:4 quads:doubles**.
- Rule: roughly 1 quad per 3–6 doubles.
  - Doubles show **unequal fluxes**, with typical ratios of 2–10 and the fainter image closer to the lens.
  - Quads have the source near the caustic. Fold pairs are nearly equal brightness and close together. Cusp triplets satisfy R_cusp→0.

### 3.4 Flux-ratio anomalies **[memory]**
- Smooth models fail to reproduce many radio quad flux ratios (Mao & Schneider 1998). Fold and cusp relations are violated (Keeton, Gaudi & Petters 2003, 2005).
- Dalal & Kochanek 2002 inferred a substructure mass fraction of about **0.6–7% (median ~2%)**.
- In the optical, microlensing by stars adds **0.1–1 mag** time-variable deviations in quasar images (not in extended arcs).
- Renderer rule: compact images may deviate from the smooth-model flux ratio by **±0.1–0.5 mag**. Extended arcs should not.

### 3.5 Time delays **[memory, plus search]**
- Δt ∝ (1+z_l) D_l D_s/(c D_ls) · Δφ ~ **days to months** for galaxy lenses.
  - Typical measured delays are about 5–150 d, with quads sometimes under a day.
  - COSMOGRAIL measured delays in 18 systems (Millon et al. 2020, arXiv:2002.05736) **[search]**.
- Long delays: Q0957+561 has **417 d** (a group/cluster-assisted lens) and the cluster lens SDSS J1004+4112 has about **820 d** **[memory]**.
- Only matters for animation: the images of a variable source must not flicker in sync.

### 3.6 Central (odd) image
- Theory gives an odd number of images. The third, central image forms near the lens centre and is **strongly demagnified by the steep, cuspy central density** (and by a central black hole).
- **Winn, Rusin & Kochanek 2004** (Nature 427, 613, arXiv:astro-ph/0312136) **[search]**: the most secure central image (PMN J1632−0033) is **~0.4% of the bright-image flux** (Δm≈6) and lies within about 30 mas of the lens centre.
- It is detectable only in radio, where the lens galaxy is dark. In the optical it is buried in the lens galaxy's light.
- Rule: **draw 2 or 4 images, never a visible central image**.

### 3.7 Arcs: magnification, length-to-width, rings
- Arc shape follows the magnifications:
  - Tangential: μ_t = (1 − κ − γ)⁻¹. For an SIS, μ_t = θ/(θ − θ_E).
  - Radial: μ_r = (1 − κ + γ)⁻¹. For an SIS, μ_r = 1.
  - **Arc L/W ≈ μ_t/μ_r** for a circular source. **An isothermal lens keeps the source's radial width**, so the ring or arc is about as thick as the source.
- **Surface brightness is conserved** (Liouville). Magnification raises the area and total flux but **never the per-pixel brightness**. Arcs must not be brighter per pixel than the unlensed source (before PSF and dimming).
- **Galaxy-scale arcs** (SLACS-like): sources have R_e ≈ 0.1–0.5″ against θ_E ≈ 1.2″ **[memory]**, giving partial or complete rings **0.2–0.5″ thick**. Total magnifications are typically **μ ≈ 5–30**.
- **Giant arcs**: defined as **L/W ≥ 10** (Luppino et al. 1999; Hennawi et al. 2008 **[memory]**), with typical L/W ≈ 10–30 and lengths of **10–30″**.
  - The famous A370 arc is about 20″ long (Soucail et al. 1987 **[memory]**).
- **Point vs extended**: a point source gives point images. An extended source whose size ≈ θ_E/4 or more and which straddles the caustic makes a complete **Einstein ring**. Smaller offset sources make **arcs that curve around the lens centre**, concave towards it.

### 3.8 Cluster lenses
- **Zitrin et al. 2012** (MNRAS 423, 2308, arXiv:1105.2295) **[search]**: modelled 10,000 SDSS clusters. The θ_E distribution is **log-normal with ⟨log₁₀θ_E⟩≈0.73 (≈5″), σ≈0.32 dex** (normalised to z_s=2).
- **Famous strong lenses** **[memory]**: θ_E ≈ **20–55″**. A1689 has about 45″ (z_s≈3; Broadhurst et al. 2005), and MACS J0717 has about 55″ for z_s=2.5 (Zitrin et al. 2009), the largest known.
- **X-ray-selected clusters**: median about 16″ **[search]**.
- **Member galaxies** **[memory]**: scaling relations follow Natarajan & Kneib 1997 and Limousin et al. 2007, as used in Lenstool models.
  - Each member is a **truncated (dual-pseudo-) isothermal** profile with **σ ∝ L^{1/4}** (Faber–Jackson) and **r_cut ∝ L^{1/2}** (constant M/L), or r_cut ∝ L^{0.5–0.8}.
  - Typical L* values are σ* ≈ 150–250 km/s and r_cut* ≈ 20–60 kpc. The BCG is often modelled separately.
  - An L* member has a local θ_E ≈ 0.5–1″. Its effect is to **perturb arcs locally**, splitting them into extra images and wiggles near bright members, rather than making its own big rings.
- **Cluster appearance**: tens to **100+ multiple images** per cluster (HFF clusters), many tangential arcs aligned on an ellipse around the BCG, and occasional **radial arcs** at about θ_E/5–θ_E/3 near the BCG.

### 3.9 Source surface brightness and colour
- Lensing is achromatic. All images of one source share its colour.
- Arcs are typically **blue** (star-forming z_s≈1–3 sources) against the **red** lens.
- The colour contrast with the lens is the main visual cue. Since surface brightness is conserved, high-z arcs are faint per pixel because of the (1+z)⁴ dimming.

---

## 4. Top 10 most visible realism rules (testable)

1. **Faint galaxies vastly outnumber everything.**
   - Galaxy counts rise by **×2–2.5 per magnitude**, with dlogN/dm≈0.4 at m<24 and ≈0.3 at 24<m<30.
   - Test: in a deep field to m≈29, there are about 10⁴ galaxies per 11 arcmin² (Beckwith 2006) and **≥90% of drawn galaxies are smaller than 0.5″**.
2. **Stars are rare and grow slowly.**
   - At high latitude, stars:galaxies is **≤1:50 by m≈25** and ≤1:500 at HUDF depth.
   - Star N(<m) grows only ×1.25–2 per magnitude (Bahcall & Soneira 1980).
   - Test: a deep-field frame has at most a few to tens of stars.
3. **All stars in one frame share the same spike pattern and angle.**
   - The pattern is 4 spikes at 90° (HST) or 6 strong at 60° plus 2 faint horizontal (JWST).
   - Spike length ∝ 10^{−0.2m} (×2 per 1.5 mag). Width is constant.
   - Stars fainter than about 6 mag above the image limit have none.
   - Galaxies never show spikes, apart from compact AGN cores.
4. **Size shrinks with distance and magnitude.**
   - At fixed mass, R_e ∝ (1+z)^−0.75 (discs) to (1+z)^−1.5 (spheroids) (van der Wel 2014).
   - Apparent size stops falling fast after z≈1.6 (D_A peak, 8.5 kpc/″).
   - Test: median r_h ≈ 0.3″ at m≈25 and 0.1–0.2″ at m≈28. Log-normal scatter σ_lnR ≈ 0.5–0.75 (Shibuya 2015).
5. **Distant galaxies are lumpy, not grand-design.**
   - Peculiar/irregular fraction: ≲10% locally, ~30–40% at m≈25, and >50% at z>2.
   - The transition is at z≈1.9 (Mortlock 2013).
   - Test: no clean spiral arms on galaxies smaller than about 0.3″ or fainter than m≈26.
6. **Surface-brightness dimming of 10 log(1+z) mag arcsec⁻²** (3 mag at z=1, 6 mag at z=3).
   - High-z galaxies lose discs and outskirts first and show only compact knots.
   - Never draw a faint, tiny galaxy with the same per-pixel brightness as a big nearby one.
7. **Lensing conserves surface brightness, and isothermal lenses preserve radial width.**
   - Arcs are brighter only by being larger.
   - Arc thickness ≈ source size (≈0.2–0.5″ for galaxy lenses).
   - L/W ≈ μ_t/μ_r. Giant arcs have L/W ≥ 10.
8. **Galaxy-lens geometry.**
   - θ_E ≈ 0.7–1.8″ (median 1.2″, SLACS; Bolton 2008).
   - θ_E/R_e ≈ 0.6 (0.2–1.3), so arcs sit **inside the lens's half-light radius**.
   - The lens is a massive red early type (80% ellipticals). Arcs are blue and share one colour across all images.
9. **Image counts and the central image.**
   - Draw 2 or 4 images, never 3 or 5 visible. The central image is ≲0.5% of the flux (Winn 2004), so it is invisible.
   - Quads:doubles ≈ 1:3–1:6 (Oguri & Marshall 2010: 15% quads intrinsic).
   - Doubles have unequal fluxes, with the fainter image nearer the lens.
   - Fold pairs in quads are near-equal and close together.
10. **Clusters and clustering.**
    - Galaxies are clustered, w(θ) ∝ θ^−0.8, with visible pairs and groups. About 5–10% of faint galaxies have a companion within 3″.
    - Cluster lenses have θ_E ≈ 5″ (typical SDSS) up to 20–55″ for the famous ones (Zitrin 2012; A1689, MACS0717).
    - Members follow σ ∝ L^{1/4} and r_cut ∝ L^{1/2}. Members only perturb arcs locally (local θ_E ≲1″).
    - Arcs are tangential to the BCG-centred ellipse, with rare radial arcs at ~θ_E/4.

Bonus colour rule: the faint deep-field population is **mostly blue/white** (rest-UV star formers at z≈1–3). Red objects are z≈0.5–1.2 passive galaxies or rare z≳4 dropouts (~1–5% of objects).
