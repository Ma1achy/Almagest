# Spiral disc galaxies: quantitative reference relations for a procedural renderer

Provenance key:
- **[V]** = verified this session from the arXiv/ar5iv/NED abstract or full text (opened).
- **[M]** = from memory / secondary summary; plausible but re-check before quoting in an ADR.

Notation: h = exponential disc scale length, R25 = isophotal radius at 25 B-mag/arcsec², a_bar = bar semi-major axis, T = de Vaucouleurs numerical stage (Sa=1, Sb=3, Sc=5, Sd=7), φ = pitch angle.

---

## 1. Spiral arms

### 1.1 Pitch angle vs Hubble type, concentration, mass, shear
| Relation | Numbers | Source |
|---|---|---|
| φ vs type | Sab and earlier: mostly φ < 15°; Sb and later: φ ≈ 10°–30°. Scatter at fixed type ≈ 7–8° | Yu & Ho 2019, ApJ 871, 194, arXiv:1812.06010 **[V]**; Yu et al. 2018 (CGS VI), arXiv:1806.06591 **[V]** |
| φ vs concentration C28 | 23.7°±4.8° at C28=2.0 → 13.4°±6.1° at C28=5.0 (ρ=−0.46) | Yu & Ho 2019 **[V]** |
| φ vs stellar mass | 26.0°±5.9° at log M*=9.6 → 13.8°±5.3° at log M*=11.1 | Yu & Ho 2019 **[V]** |
| φ vs central σ | ≈23° for σc < 100 km/s, ≈9.2°±2.2° at σc ≈ 193 km/s (ρ=−0.64, strongest) | Yu & Ho 2019 **[V]** |
| φ vs B/T | weak, ρ = −0.28 | Yu & Ho 2019 **[V]** |
| φ vs shear Γ (theory) | tan φ = (2/7)·√(4−2Γ)/Γ (Q>1.5); (2/11)·√(4−2Γ)/Γ (Q≈1.2). Γ=1 flat RC → φ≈22° / 14°; Γ=0.5 rising → φ≈35° | Yu & Ho 2019 Eqs 4–5 **[V]** (formula; evaluated here) |
| φ vs shear (empirical) | P ≈ 64.25° − 73.24°·Γ (Γ = 1 − dlnV/dlnR /... normalised shear ~0.5 for flat RC) | Seigar et al. 2005 (astro-ph/0504529), 2006 (astro-ph/0603622, ApJ 645, 1012) — correlation **[V]**, coefficients **[M]**. Yu et al. 2018 re-measured and found pitch angles overestimated by >10° for 9 galaxies and only weak correlation with shear **[V]** |
| φ vs type, classic | mean φ ≈ 6° (Sa) , ≈12° (Sb), ≈18° (Sc) | Kennicutt 1981, AJ 86, 1847 **[M]** |
| φ vs density + bulge | 3-D "fundamental plane" of φ, bulge stellar density, disc gas density | Davis et al. 2015, ApJL 802, L13 **[M]** |
| φ vs SMBH mass | log M_BH ≈ 7.01 − 0.171(|φ| − 15°) | Davis, Graham & Seigar 2017 MNRAS 471, 2187 **[M]** |
| φ optical vs NIR | same within 2.3°±2.7° | Seigar et al. 2006 **[V]** |
| SINGS pitch angles | 14°–20° for typical Sbc–Sc grand designs (e.g. M51 14°); Sb NGC 2841 ≈ 7–9°. Held-out examples removed; range not re-derived | Kendall, Kennicutt & Clarke 2011, MNRAS 414, 538, arXiv:1101.5764 **[V]** |
| Bars loosen arms | barred spirals have looser arms than unbarred at fixed mass; many-arm looser than two-arm | Hart et al. 2017, MNRAS 472, 2263, arXiv:1708.04628 **[V]** |

Renderer reading: φ ≈ 8–12° for Sa–Sab, 12–18° for Sb–Sbc, 18–28° for Sc–Sd, with ±5–7° jitter per galaxy; tighten with mass/concentration, loosen if barred (+~3–5°).

### 1.2 Arm number (multiplicity)
- Swing-amplification prediction: m ≈ κ²R / (2π G Σ_disc X), X ≈ 1–2 (most amplified m ∝ 1/disc mass fraction). Heavier (maximal) discs → fewer arms (m=2); halo-dominated discs → m = 3–6+. Carlberg & Freedman 1985; Athanassoula, Bosma & Papaioannou 1987, A&A 179, 23; D'Onghia 2015 **[M]**.
- Hart et al. 2017 **[V]**: arm number tracks the *disc* (more massive discs → more arms + tighter φ in their data — note this partially contradicts the simple swing-amp prediction); central concentration is not the main driver.
- Euclid Q1 (Smith, Bergner, Giroux & Struck 2026, arXiv:2606.14896) **[V]**: two-armed ≈ 60–70% of spirals; three-armed ≈ 15–20%; one-armed rare and low mass. Two-armed galaxies are more concentrated at fixed mass.
- Hart et al. 2016 (MNRAS 461, 3663) **[M]**: in GZ2, 2-armed ~ dominant among massive spirals; many-armed fraction rises toward lower mass / bluer discs.

### 1.3 Grand design vs flocculent; role of bars and companions
- Elmegreen & Elmegreen 1982 (MNRAS 201, 1021): grand-design (well-developed) arms in 32±10% of isolated unbarred spirals vs 67±6% in pairs/groups **[M via secondary summary]**.
- Elmegreen & Elmegreen 1987 (ApJ 314, 3): 12-class scheme (AC 1–4 flocculent, 5–9 multi-armed, 12 grand design); grand-design (AC12) ≈ 10–13% of field spirals; ~60% flocculent/multi-armed **[M]**. Among early-type barred spirals the grand-design fraction ≈ 80% vs ≈ 40% for unbarred (Elmegreen & Elmegreen 1989) **[M]**.
- Kendall et al. 2011 **[V]**: in NIR, ≈ half (18/31) of SINGS spirals are grand design; strong/close companions go with strong 2-armed IR spirals; no evidence bars *preferentially* trigger spirals; rings much more common in barred galaxies. m=2 amplitude in grand designs is only modestly higher than in non-grand-designs. (Held-out: the SINGS sample includes held-out galaxies; not re-derived.)
- Note: optical (B) images look more flocculent than NIR; old-star (NIR) arms are smoother — a stippled render of "old stars" should be smoother than the "young/HII" layer.

### 1.4 Arm–interarm contrast and arm width
- Relative m=2 Fourier amplitude (A2/A0) in NIR/optical: ≈0.2 (weak, NGC 3184, NGC 4579) to ≈0.5–0.7 (strong grand design, e.g. NGC 1566) Kendall et al. 2011 **[V]**. (Held-out: the SINGS sample includes held-out galaxies; not re-derived.)
- Arm/interarm intensity contrast: K-band ≈ 1.3–2.5 (0.3–1 mag) for grand designs, ≤1.3 (≤0.3 mag) for flocculents; B-band contrast higher, ~1.5–4 (0.5–1.5 mag) because of young stars and dust (Elmegreen & Elmegreen 1984 ApJS 54, 127; Rix & Zaritsky 1995 ApJ 447, 82) **[M]**. Arm strength larger in bluer bands — Yu et al. 2018 **[V]**.
- Arm width (FWHM in azimuth): old-star arms ~ 20–40% of the interarm spacing (≈ sinusoidal profile at m=2); young-star/HII arms narrower (~10–20%); dust lanes narrowest (~100–400 pc, few % of spacing) **[M]**. Arms widen with radius approximately in proportion to R.

### 1.5 Sense, start and end of arms
- Arms are **trailing** (tips point away from the rotation direction) in essentially all cases where the near side is known from dust (de Vaucouleurs 1958; Pasha & Smirnov 1982) **[M]**; leading-arm exceptions are rare tidal oddities (NGC 4622; Buta & Combes 1996 §17.1 **[V]** title only).
- Start: unbarred – at the bulge/inner disc edge (~0.5–1 R_e,bulge beyond); barred – at the bar ends (or tangent to an inner ring at ≈ a_bar). **[M]**
- End: grand-design arms typically fade by ≈ R25 ≈ 3–4 h, roughly at the OLR / near the disc break; Egusa et al. 2009 find corotation at R_CR ≈ 0.3–0.5 R25 **[V]**, so arms run from inside CR to ~2× R_CR. Individual arms typically wind 180°–360° in azimuth (grand design ~1–1.5 turns; flocculent segments 30°–90°) **[M]**.

---

## 2. Bars

### 2.1 Frequency
- Optical (RC3): ≈ 1/3 SB, 1/3 SAB, 1/3 SA **[M]**. NIR: ≈ 60–70% barred (Eskridge et al. 2000; Menéndez-Delmestre et al. 2007) **[M]**; S4G-based parent spiral samples ≈ 62% barred (Erwin 2019, arXiv:1908.08423 counts) **[V]**.
- Bar fraction vs mass peaks near log M* ≈ 9.7 (Erwin 2018, MNRAS 474, 5372) **[V via Erwin 2019]**; high (~70%) in Sb–Sc and late types in S4G, lower in Sa/S0 (Díaz-García et al. 2016) **[M]**.

### 2.2 Length
- a_bar ∝ h^0.8: log a_vis = 0.04 + 0.76 log h (kpc) — strongest single predictor (Erwin 2019) **[V]**. ⇒ a_bar ≈ 1.1 h for h=1 kpc, ≈0.8–0.9 h for h=3–4 kpc.
- a_bar vs M*: ~1.5 kpc at 10⁹, ~1.8 kpc at 10¹⁰, ~5.9 kpc at 10¹¹ M☉; a ∝ M*^0.1 below 10^10.1, ∝ M*^0.6 above (Erwin 2019) **[V]**.
- Mean a_bar ≈ 2.5 kpc for S0/a–Sb, ≈1.5 kpc for Sc and later; residual type trend vanishes at fixed mass/size (Erwin 2019) **[V]**.
- Relative sizes: early types (S0–Sb) a_bar/h ≈ 1.0–1.5 (range 0.5–2.5) and a_bar/R25 ≈ 0.3–0.4; late types (Sc–Sd) a_bar/h ≈ 0.4–0.7, a_bar/R25 ≈ 0.1–0.2 (Erwin 2005 MNRAS 364, 283; Elmegreen & Elmegreen 1985 ApJ 288, 438) **[M]**. Díaz-García et al. 2016a (arXiv:1509.06743, A&A 587, A160) **[V]**: late-type bars are longer than previously reported; two populations (T<5 vs T≥5); early/intermediate (0≤T<5) bars are intrinsically *narrower* than late-type bars (Díaz-García et al. 2016b, arXiv:1607.07317) **[V]**.

### 2.3 Shape and profile
- Bar ellipticity ε ≈ 0.4–0.8 (axis ratio b/a ≈ 0.2–0.6, typical 0.35–0.45 in NIR) (Marinova & Jogee 2007; Menéndez-Delmestre 2007) **[M]**. Isophotes boxy (generalised ellipse c ≈ 2.5–3) **[M]**.
- Profile along bar: early-type (SBa–SBb) bars **flat** (shallow plateau, then sharp drop at a_bar, ansae common); late-type (SBc–SBd) bars **exponential**, shorter, falling with disc (Elmegreen & Elmegreen 1985) **[M]**. Ansae (bright end-blobs) in ~40% of early-type bars, rare in late types (Martinez-Valpuesta 2007) **[M]**.

### 2.4 Pattern speed
- R = R_CR/a_bar; fast bars R < 1.4. All measured bars consistent with fast across the Hubble sequence; no trend of R with type (Aguerri et al. 2015, A&A 576, A102, arXiv:1501.05498) **[V]**. Typical R ≈ 1.2 ± 0.2 (Elmegreen 1996; Aguerri et al. 2015 compilation; Corsini 2011) **[M]**.
- Renderer: corotation just outside bar ends → inner ring at ~a_bar, OLR (outer ring) at ~2–2.2 a_bar.

### 2.5 Arms and bar ends
- In SB(s) galaxies arms leave the bar ends roughly tangent to the bar major axis and turn through ~90° within ~0.3 a_bar; in SB(r) arms start from an inner ring circumscribing the bar (Buta & Combes 1996) **[M]**. Arms almost always emerge from the *trailing* side of the bar tip continuing the bar's sense of rotation.

### 2.6 Resonance rings
| Ring | Size | Source |
|---|---|---|
| Outer / inner ring diameter | median 2.19 (>1000 galaxies); SA 2.29, SAB 2.27, SB 2.13 | Buta & Combes 1996, Fund. Cosmic Phys. 17, 95, §9.2 (NED) **[V]** |
| Outer ring / nuclear ring | ≈ 18.9; inner / nuclear ≈ 8.7 | Buta & Crocker 1993 via Buta & Combes 1996 **[V]** |
| Absolute mean diameters | nuclear ≈ 1.1 kpc, inner ≈ 9.5 kpc, outer ≈ 22.4 kpc | Buta & Combes 1996 **[V]** |
| Inner ring vs bar | inner ring ≈ bar size or slightly larger (bar fits inside, touching); outer ring ≈ 2× bar | Comerón et al. 2014 (ARRAKIS, arXiv:1312.0866, A&A 562, A121) **[V qualitative]**; outer ring/bar ≈ 2.2 (Kormendy 1979) **[V via Buta & Combes]** |
| Frequency | outer rings 16±1% (mostly −1≤T≤4), inner rings 35±1% (−1≤T≤7) | ARRAKIS **[V]** |
| Bars and rings | barred galaxies ×1.7 more likely outer rings, ×1.3 inner rings | ARRAKIS **[V]** |
| Orientation | outer rings parallel or perpendicular to bar (R1 ⊥, R2 ∥); ~half of inner rings misaligned (mostly T≥4) | ARRAKIS **[V]** |
| Shape | inner-ring intrinsic q ≈ 0.8 ± 0.13 (elongated along bar); outer rings q ≈ 0.75–0.9 | ARRAKIS (model input) **[V]**; Buta 1995 ApJS 96, 39 **[M]** |
| Nuclear rings | radius ≲ 0.25 a_bar, typically ~0.1 a_bar; ~20% of disc galaxies, sites of starburst (blue/HII) | Comerón et al. 2010 (AINUR) **[M]**; inner/nuclear 8.7 ⇒ ~0.11 a_bar **[derived]** |

### 2.7 Bar dust lanes
- Dust lanes along the **leading edges** of the bar, offset from the major axis, curved (concave toward the bar major axis), running from near the bar ends inward to the nuclear ring which they join tangentially; strongly curved/offset only for fast bars (1.2 ≤ R ≤ 1.4) and require an ILR (Athanassoula 1992, MNRAS 259, 345) **[M]**. Lanes are straight in strong bars and curved in weak bars (Comerón et al. 2009) **[M]**.

### 2.8 Boxy/peanut (B/P) bulges
- B/P fraction among barred galaxies rises steeply with mass: ≈ 80% at log M* ≥ 10.4, rare below 10.0 (Erwin & Debattista 2017, MNRAS 468, 2058) **[M]**. B/P half-length ≈ 0.4–0.7 a_bar (Erwin & Debattista 2013) **[M]**; seen face-on as "barlens" (round inner lens, size ~0.5 a_bar; Laurikainen et al. 2014) **[M]**.

---

## 3. Bulges
- Classical vs pseudo: Sérsic n bimodal — pseudobulges n ≲ 2, classical n ≳ 2 with little overlap (>90% of disc-like bulges have n<2) (Fisher & Drory 2008, AJ 136, 773, arXiv:0805.4206) **[V]**; some pseudobulges have n>2 (Gadotti 2009, MNRAS 393, 1531, arXiv:0810.1953) **[V]**. Stellar mass budget of massive local galaxies: ellipticals 32%, discs 36%, classical bulges 25%, pseudobulges 3%, bars 4% (Gadotti 2009) **[V]**.
- Pseudobulges dominate at Sb and later, classical bulges at Sa–Sab (Fisher & Drory 2011; Kormendy & Kennicutt 2004) **[M]**.
- B/T vs type (K-band, dust-corrected; Graham & Worley 2008, MNRAS 388, 1708) **[M]**: S0/Sa ≈ 0.25–0.3, Sab ≈ 0.2, Sb ≈ 0.15, Sbc ≈ 0.1, Sc ≈ 0.05–0.08, Scd–Sd ≲ 0.03. (B-band B/T is lower because of bulge attenuation, see §5.)
- n vs type: Sa ~2–4, Sb ~1.5–2.5, Sc–Sd ~1 (Graham & Worley 2008) **[M]**.
- Re,bulge / h ≈ 0.2 ± 0.1, nearly independent of type (Courteau, de Jong & Broeils 1996; Graham & Worley 2008 mean ≈ 0.22) **[M]** — the bulge is always small relative to the disc; what changes along the sequence is its *brightness* (B/T), not its relative size.
- Flattening: classical bulges intrinsic q ≈ 0.6–0.8 (rounder); pseudobulges disc-like, q ≈ 0.3–0.5, often with nuclear spirals/rings and dust (Kormendy & Kennicutt 2004) **[M]**.
- Colours: classical bulges red, old (g−r ≈ 0.75–0.8, like ellipticals); pseudobulges bluer, star-forming (g−r ≈ 0.5–0.7) (Fisher & Drory 2010, arXiv:1004.5393; Gadotti 2009) **[M]**.

## 4. Discs

### 4.1 Thickness
- h_R/h_z (I-band, edge-on): mean 7.3 ± 2.2 volume-corrected (8.5 ± 2.9 diameter-limited); 70% between 6 and 8; weak trend with type; maximum flattening rises with V_max (Kregel, van der Kruit & de Grijs 2002, MNRAS 334, 646, arXiv:astro-ph/0204154) **[V]**. ~90% have h_z < 0.6 kpc **[V]**.
- de Grijs 1998 (MNRAS 299, 595): h_R/h_z rises from ≈ 4 (Sa–Sb) to ≈ 10–12 (Sd) **[M]** — i.e. later types are thinner.
- Thick discs: h_z,thick ≈ 2–3 × h_z,thin, h_R,thick ≈ 1.2–1.5 × h_R,thin; thick/thin mass ratio ~0.1–0.2 in massive discs rising to ~1 in low-mass discs (V_c < 120 km/s) (Yoachim & Dalcanton 2006; Comerón et al. 2011) **[M]**.
- Flaring: thin-disc h_z roughly constant with R (van der Kruit & Searle 1981) **[M]**; thick discs and HI flare beyond ~R25; gas scale height grows ∝ R outside the optical disc **[M]**.

### 4.2 Breaks / truncations
- Late types (Sb–Sdm, SDSS g′r′): Type I (pure exponential) ≈ 10%, Type II (downbending) ≈ 60%, Type III (upbending) ≈ 30%; Type II more common in later types, Type III in earlier (Pohlen & Trujillo 2006, A&A 454, 759, arXiv:astro-ph/0603682) **[V]**.
- Early-type barred (S0–Sb): Type I 27%, II 42%, III 24%, II+III 6%; profiles traced to ~1.5–3 R25 (Erwin, Pohlen & Beckman 2008, AJ 135, 20, arXiv:0709.3505) **[V]**.
- Break radius: Type II at R_br ≈ 2.5 ± 0.6 h_in (≈ 1–1.5 R25 in surface-brightness terms, μ_r ≈ 23.5 at break); Type III at ≈ 4.9 ± 0.6 h_in; outer h_out/h_in ≈ 0.5 for II, ≈ 2 for III (Pohlen & Trujillo 2006) **[M numbers]**. In barred galaxies Type II.o-OLR breaks lie at ≈ 2–3 a_bar (near the outer ring, OLR) and II.i breaks at ≈ a_bar (Erwin 2008) **[M]**.
- Edge-on truncations: R_max/h_R = 3.6 ± 0.6 (I band), ≥4 for small discs; ~60% of edge-ons truncated (Kregel et al. 2002) **[V]**.
- Colour: at a Type II break the g−r profile has a **minimum** (bluest) and reddens outward — U-shaped colour profile (Bakos, Trujillo & Pohlen 2008) **[M]**.

### 4.3 Warps
- ≥ 50% of edge-on discs show optical warps (Sánchez-Saavedra, Battaner & Florido 1990/2003: ~ half of galaxies; Reshetnikov & Combes 1998, A&A 337, 9: ~40–50% of 540 galaxies; most S-shaped, U-shaped ~ 10–20%) **[M]**.
- Amplitude: optical warp angles small, typically ψ ≈ 2°–5° (rarely >10°) measured from the mid-plane; start near R25 (≈ the Holmberg/truncation radius) and grow outward; HI warps larger (≥ 10°+) **[M]**. Warp frequency higher in dense environments (Reshetnikov & Combes 1998) **[M]**.

## 5. Colour, stellar populations, dust

### 5.1 Density-wave ordering across an arm (inside corotation)
Gas flows into the arm from its concave (inner) side when R < R_CR, so in order **from the inner (concave) edge outward in the downstream direction**: dust lane / shock → CO/molecular arm → HII regions (Hα, 24 µm) → young blue clusters → old-star (NIR) arm peak (roughly coincident/following) — reversed outside corotation (Roberts 1969; Egusa et al. 2009) **[M framework]**.
- Egusa et al. 2009 (ApJ 697, 1870, arXiv:0904.3121) **[V]**: Hα arms lie downstream of CO arms inside corotation (sign reverses outside); fitted CO→Hα star-formation timescales t_SF ≈ 4–28 Myr (e.g. NGC 4254 12 Myr, M51 14 Myr; held-out examples removed; range not re-derived); corotation at ≈ 0.3–0.5 R25; several galaxies show no/ambiguous offsets.
- Tamburro et al. 2008 (AJ 136, 2872): HI → 24 µm offsets imply 1–4 Myr timescales **[M]**. Foyle et al. 2010/2011 (ApJ 725, 534, arXiv:1010.0678 "Arm & Interarm SF"; ApJ 735, 101): **no systematic ordered offsets** in most galaxies — offsets not as predicted by a steady density wave (via Louie et al. 2013, arXiv:1301.2601) **[V secondary]**. Implication: the offset is a *grand-design* phenomenon; in flocculent/many-armed discs place HII regions on the arm crest without systematic offset.
- Typical physical offsets in grand designs: dust lane → HII ≈ 200–500 pc, ~5°–15° in azimuth at mid-disc **[M]**.

### 5.2 Age/colour gradients across arms
- Colour across arms: bluest just downstream of the dust lane, ageing (reddening) further downstream; azimuthal age gradients observed in grand-design galaxies with clear density waves (Martínez-García, González-Lópezlira & Bruzual 2009, ApJ 694, 512) **[M]**.
- Arms bluer than interarm by Δ(B−V) ≈ 0.1–0.3 mag; interarm still contains old stars and some young clusters (~20–40% of SF in interarm regions; Foyle 2010) **[M]**.
- Dust lanes: on the **concave (inner) side** of the arms inside corotation, narrow and continuous in grand designs, spurs/feathers bridging into interarm on the downstream side at ~ 60°–90° to the arm (La Vigne et al. 2006: feathers in ~20% of HST spirals; spacings ~ a few hundred pc) **[M]**.

### 5.3 Attenuation vs inclination
- B-band attenuation: discs 0.2 → 1.1 mag, bulges 0.8 → 2.6 mag from face-on to edge-on; bulge flux attenuated by 50–95% depending on inclination (Driver et al. 2007, MNRAS 379, 1022, arXiv:0704.2140; arXiv:0709.1357) **[V]**. Face-on central B-band optical depth τ_B^f ≈ 3.8 (Driver 2007) **[M]**.
- Radiative-transfer models: disc attenuation rises slowly to cos i ≈ 0.3 then sharply; edge-ons show a mid-plane dust lane with h_z,dust ≈ 0.3–0.5 h_z,stars, h_R,dust ≈ 1.4 h_R,stars (Tuffs et al. 2004, A&A 419, 821; Xilouris et al. 1999) **[M]**. Dust lane visible edge-on in essentially all Sb–Sc with V_rot > 120 km/s; absent in lower-mass discs (Dalcanton, Yoachim & Bernstein 2004) **[M]**.

### 5.4 Radial colour gradients
- Inside-out formation: discs bluer outward, g−r gradient ≈ −0.1 to −0.2 mag per 2–3 h within the break; bulge reddest (de Jong 1996; MacArthur et al. 2004) **[M]**; colour minimum at Type II break then reddening outward (Bakos 2008) **[M]**.

---

## Top 10 visible realism rules (testable)

1. **Pitch angle by type.** Draw arms as log spirals with φ drawn from: Sa 8–12°, Sb 12–18°, Sc 18–26°, Sd 22–30° (σ ≈ 5–7° within a type), shifted down ~5–10° for massive/concentrated galaxies and up ~3–5° if barred. Test: median fitted φ of a rendered Sc sample > that of an Sa sample by ≥ 8°. (Yu & Ho 2019; Kennicutt 1981; Hart 2017)
2. **Trailing only.** Every arm must trail (arm tips point opposite to rotation; dust lane on the near/concave side). Test: sign(dθ/dR) × sign(rotation) consistent for 100% of non-tidal galaxies. (de Vaucouleurs 1958)
3. **Bar size tied to disc.** a_bar ≈ 0.8–1.5 h for Sa–Sb (a/R25 ≈ 0.3–0.4) and 0.4–0.8 h for Sc–Sd (a/R25 ≈ 0.1–0.2); b/a ≈ 0.3–0.5; ~60% of spirals barred (≈1/3 strongly). Early bars flat-profiled with sharp ends/ansae; late bars exponential. (Erwin 2005, 2019; Elmegreen & Elmegreen 1985)
4. **Rings at resonance radii.** Inner ring radius ≈ 1.0–1.2 a_bar (bar touches it), outer ring ≈ 2.0–2.4 a_bar (outer/inner = 2.2), nuclear ring ≈ 0.1 a_bar; outer ring axis parallel or perpendicular to bar; inner ring elongated along bar (q ≈ 0.8). Frequencies: inner 35%, outer 16%. (Buta & Combes 1996; Comerón 2014)
5. **Arms attach at bar ends** (or tangent to the inner ring) and leave from the tip in the trailing sense; arms of unbarred spirals start at ~1–2 R_e,bulge. Test: arm start radius ∈ [0.9, 1.3] a_bar for barred.
6. **Bulge size fixed, brightness varies.** R_e,bulge ≈ 0.2 h for all types; B/T ≈ 0.3 (Sa) → 0.15 (Sb) → 0.05 (Sc) → <0.03 (Sd); classical (n ≈ 3–4, round, red) for Sa–Sab, pseudo (n ≈ 1–2, flattened, bluer, possibly with nuclear ring) for Sbc+. (Graham & Worley 2008; Fisher & Drory 2008)
7. **Disc edge.** Stippling density follows exp(−R/h) to a break at ≈ 2.5 h (Type II, ~60% of late types) with outer h ≈ 0.5 h_in; truncate visible disc by ≈ 3.5–4.5 h (≈ R25–1.3 R25); arms end at or before this edge; ~30% Type III (shallower outer). (Pohlen & Trujillo 2006; Kregel 2002)
8. **Density-wave layering in grand designs.** Inside corotation: dust lane on concave edge → HII/blue knots 5–15° downstream on the convex side → broad old-star arm. Offset only for grand-design (m=2, ~50% NIR/~10–20% optical) galaxies; flocculent ones place young knots on arm crests. HII arm narrower (~10–20% of interarm spacing) than old-star arm (~30%). (Egusa 2009; Foyle 2011; Kendall 2011)
9. **Arm multiplicity and contrast.** m=2 in ~60–70%, m=3 ~15–20%, m≥4/flocculent remainder, more arms for low-mass/halo-dominated discs; companion or bar ⇒ raise P(grand design) from ~30–40% to ~70–80%. Arm/interarm contrast: 1.3–2.5× (old stars), 2–4× in blue light; flocculent ≤1.3×. (Smith et al. 2026; Hart 2017; Elmegreen & Elmegreen 1982/1989)
10. **Thickness, dust and inclination.** Edge-on: h_R/h_z ≈ 6–8 (Sa ≈ 4–5, Sd ≈ 10+), thick disc 2–3× thicker; continuous mid-plane dust lane in massive (V>120 km/s) edge-ons with h_z,dust ≈ 0.4 h_z; bulge dims by up to 1–2.6 mag (B) edge-on; optical warps ≤ 5° beginning at ~R25 in ~50% of galaxies, mostly S-shaped. Discs bluer outward; bulge reddest. (Kregel 2002; de Grijs 1998; Driver 2007; Reshetnikov & Combes 1998)

### Sources opened this session
arXiv:1812.06010, 1806.06591, 1708.04628, 2606.14896, 1101.5764, 1908.08423, 1509.06743, 1607.07317 (search abstract), 1501.05498, 1312.0866, astro-ph/0603682, 0709.3505, astro-ph/0204154, 0904.3121, 0805.4206, 0810.1953, astro-ph/0603622, 0704.2140/0709.1357 (abstracts), NED Buta & Combes 1996 §9.2.
