# 0131. Ellipticals, streams and tidal dwarfs by the literature

Status: Proposed

## Context

`docs/research/ellipticals-and-mergers.md` collects nine rules for ellipticals and mergers from the literature. For each rule, what the engine already draws was measured first (CPU merger at seed 1 and other seeds, `tests/unit/merger-lit.test.ts`, and headless renders of four merger presets and an elliptical). Only the rules that failed were changed.

| Rule (research doc) | Measured before | Done |
| --- | --- | --- |
| 1. Only prograde discs grow long tails (Toomre & Toomre 1972) | Mice, `mergeAuto` 1, mTime 3: prograde share beyond 1.5 rmax is 0.34–0.37; retrograde 0.043–0.045 (8 times less) | Holds; pinned by a test |
| 2. Tails 2–5 disc radii long | p99 radius 3.1–3.3 rmax from mTime 2 on | Holds; pinned. Width ≤ 0.1–0.2 of the length was not measured |
| 3. Ellipticals: b/a ≥ 0.3, peak 0.75–0.8, giants ≥ 0.6 (Weijmans et al. 2014) | `bulgeFlat` floor is already 0.3 in the schema. A dry merger's two ellipticals took the preset's 0.7–1.0 as is | Merger ellipticals: the giant is 0.6–0.8 and the smaller one 0.5–0.7 |
| 4. log n = −(M_B + 14.3)/9.4 (Graham & Guzmán 2003) | A smooth elliptical's index came from the preset, about 4 at any size | n from the luminosity (see below) |
| 5. Shells | ADR 0123 and ADR 0127: axis along the host's major axis, alternating sides, a ladder spaced outward, 6–14 shells, a limb | No change |
| 6. Tidal dwarfs only in wet mergers, about 20% of them, at the tail tips, bluer (Kaviraj et al. 2012) | Every merger with `orbitAuto` seeded dwarfs, dry ones included; they already gather at the tips (ADR 0116) | Wet only, 18% of seeds. Bluer was not done |
| 7. Satellites keep their stars on first infall | Not measured | Not done |
| 8. Stream width ≈ r (m/M)^{1/3}; leading arm inside the orbit, trailing outside | v21 fans 0.03 to 0.33 along one arm and spirals 25% inward; `dynAuto` (ADR 0112) adds a leading arm on the strokes only | See below |
| 9. Cores in giants and cusps in faint ellipticals, colour gradient of about 0.07 mag/dex, boxy giants and disky faint ones | Not measured | Not done |

## Decision

All of this is behind `mergerLit` ("Ellipticals, streams and dwarfs by the literature"), 0 in the core and 1 on the page. Nothing changes at 0.

- **Sérsic index by luminosity.** `sersicOfMagnitude(M_B) = 10^(−(M_B + 14.3)/9.4)`, clamped to 1–6 (Graham & Guzmán 2003; the research doc's §2.3).
  - A single elliptical (`bulge` ≥ 0.95, no explicit `sersicN`) takes M_B from its size: −16 at `bulgeSize` 0.2, falling to −22 at 1.4. This gives n of 1.2 to 6 (`bulgeIndex`).
  - In a merger the primary is M_B −21 and the secondary is fainter by 2.5 log(1/q) (`mergerGalaxyParams`).
- **Merger ellipticals' flattening.** The giant's `bulgeFlat` is 0.6–0.8, and a smaller one's is 0.5–0.7, mapped from the preset's 0.7–1.0 (Weijmans et al. 2014, ATLAS3D).
- **Tidal dwarfs.** `hostsDwarfs` decides whether a merger makes tidal dwarfs:
  - none if either galaxy is hot, an elliptical or lenticular (a dry merger);
  - otherwise 18% of seeds (`DWARF_MERGER_FRAC`, one draw on the `mergerSprites` stream at index 0x7fff0000).
  
  The fraction is the research doc's §2.6, from Kaviraj et al. 2012 (arXiv:1108.4410).
- **Stream width and arms.** Each stream draws m/M from 10^−4 to 3 × 10^−3, log-uniform (`StreamOrbit.mu` = (m/M)^{1/3}, on its own `parts` counter at 60 + q).
  - The band's full width is r · mu (`litWidth` = 0.5 r mu, as a half-width). This follows Johnston 1998 and Erkal et al. 2016.
  - The arms sit off the orbit by 1.5 tidal radii, `litOffset` = 1.5 r mu / 2^{1/3}, using r_t = r (m/(2M))^{1/3} for a flat rotation curve (r (m/((4 − γ²) M))^{1/3} with γ = √2, checked in arXiv:1606.04946 and 1906.03264). The leading arm (t < 0, lower energy) is inside the orbit and the trailing arm outside (Küpper et al. 2010).
  - The orbit is circular, not v21's inward spiral.
  - This is drawn in all three places a stream is drawn:
    - the 3D strokes (`curves.ts`, `lines` > 0);
    - the pen-line stream (`streamPolylines`, `lines` 0), with the progenitor at the line's middle;
    - the stipple's stream stars (`stipple.wgsl` and its twin `stipple.ts`). These read four new `Galaxy` fields, `s0_w`, `s0_o`, `s1_w` and `s1_o`, each 0 at flag 0. They take t over both arms, keep the band's constant width, and use the same RNG draws as v21's band.

## Measurements

- Sérsic: n(M_B −20) = 4.04. The single elliptical's n is under 2 at `bulgeSize` 0.2 and over 5.5 at 1.4.
- Dry merger over 30 seeds: the giant's b/a is 0.6–0.8 and the smaller galaxy's is ≥ 0.5. The giant's n is above the smaller galaxy's every time.
- Dwarfs: 18% ± 5% of 600 wet seeds; none of the dry or mixed pairs.
- Streams over 20 seeds: mu is 0.046–0.145, and the full width is r · mu. The leading and trailing arms' radii are R0 ∓ `litOffset`. The pen line's trailing fifth lies 0.3–0.5 further out than its leading fifth for an offset of 0.2.
- Renders, CPU backend, seed 7:
  - The dry merger's remnant is rounder.
  - The round elliptical (`bulgeSize` 1.3, n 4 → 5.8) has a more concentrated core and a broader wing.
  - The stream steps out at its progenitor.
  - The Mice and the long tails are unchanged. Their tails were already right, and at seed 7 the dwarf draw keeps the dwarfs.

## GPU parity

- `node tools/gpu-test/run.mjs merger` and `shells` pass. Their cases do not set `mergerLit`, so they run the unchanged code.
- The stipple suite's own cases pass, and in all of them the new `Galaxy` fields are 0.
- `Stellar streams` with `popAuto`, tried with the flag at 0 and at 1 on seeds 3, 7, 11 and 21, drew the same instances on both engines. Its per-sample classes differed in 1–3 of 13,899, the same with the flag at 0 and at 1 and with the base commit's kernel. The amendment traces and fixes this (below).

## Amendment: the rest of the rules

Everything the first version left undone, under the same flag. The [memory] numbers it leans on were checked online first:
- Core γ < 0.3 against power-law γ > 0.5: confirmed (Lauer et al. 1995, as cited in later reviews).
- Boxy a4 < 0 and disky a4 > 0, at a few per cent, boxier with luminosity: confirmed. Bender et al.'s exact −1 to +4 range was not found, and only "a few per cent" is used.
- Apparent b/a peaking at 0.75–0.8: not found as such. Tremblay & Merritt (1996) find bright ellipticals' intrinsic ratio peaking near 0.75 and faint ones' near 0.65, and the law below is set to that.
- The Milky Way's σ_R = 35.3 km/s at the Sun, with an e-folding of 16.4 kpc: arXiv:1604.01216.

### Rule 7: a satellite keeps its stars on its first infall

Measured first, on `Merger: minor, a stream` seed 1 (`orbitAuto`), as the share of the satellite's stars beyond 2 of its radii:
- 4.5–13.5% at the first pericentre, for pericentres of 0.6–1.35.
- 20–41% by the end of the first passage.
- 7% already before pericentre.

A Tully–Fisher halo alone (below) moved this by only a point or two.

The literature's mechanism is that the dark halo goes first, in steps, one per pericentre. A dwarf loses at least 90% of its dark mass before it sheds stars (Peñarrubia et al. 2008); about 30% goes by the first pericentre and 50% after the first orbit (arXiv:1811.04996).

With the flag:
- **The test stars' halos follow Tully–Fisher.** v_c² = 0.6 √M, so v ∝ M^{1/4} rather than v21's M^{1/2} (`litHaloScale`). The core radius scales with the galaxy: rc² = 0.5 M (`litHaloRc2Scale`, the new `MSim` field `hrc2b` for the second galaxy). The host (M = 1) is unchanged.
- **A minor satellite (mass ratio under 1:3) comes in inside a halo 11 times that.** Its Tully–Fisher halo is 9% of what it arrives with (`SAT_HALO_EXCESS` = 10).
- **The excess halves at every pericentre.** Pericentres are counted from the cores' track. The halving is carried in each kick's core w, the strength the halo pulls with (`litHaloShare`), which the kernels already read for ADR 0124's live halo. The cores' orbit does not read it.
- **The gas relaxes to the circular speed of the halo at that kick.** This is the new `MSim` switch `wcirc`, which `circular_w` and `circularSpeed(G, r, hw)` read, so the gas is not driven to a stale speed.
- **Only the satellite's own stars feel that halo.** The host's stars feel the satellite's halo as the cores' orbit does: v21's strength and core (`GalaxyIC.haloOut`, the new `MSim` field `h1o`; WGSL `halo1_of`). A first version let every star feel the deeper halo. The page's render then showed the host's outer disc spread out as it passed (90th-percentile radius 0.82 of the disc against 0.71 without the flag), pulled by mass the orbit never had. Without the flag `h1o` = `h1` and the host's core radius is the satellite's, so v21's sums are unchanged.

Measured after, with a horizon of 30 (two pericentres), stars beyond 2 satellite radii:
- Test stars (`nbody` 0): 0.0% at the first pericentre (13.5% without the flag), 0.3% at the second, 24% at the end, so the tails grow once the halo has run down.
- The page's live stars (`nbody` 1): 0.0% at the first pericentre (1.0% without), 11% at the second (50% without). The pair then coalesces, and both end near 70%.
- The host's stars beyond 1.5 of its radii at the chosen moment, live stars: 2.2% with the flag, 2.8% without. Its 90th-percentile radius at the preset's moment: 0.85 against 0.89.

The preset's own moment (`mStage` 2.2), just after its first pericentre, therefore shows a compact satellite with the flag where v21 showed it already streaming. Its stream comes later in the timeline, broader than v21's at `mTime` 1.6.

### Rule 9: an elliptical's centre, isophotes and colour

These apply to an elliptical drawn as a 3D Sérsic spheroid (`bulgeAuto`), from its M_B. M_B comes from an explicit index by Graham & Guzmán's relation (M_B = −9.4 log n − 14.3), or otherwise from its size (`ellipticalMB`).

- **Cores and cusps (Lauer et al. 2007).**
  - The chance of a core rises linearly from M_V −20 to −22, with M_V = M_B − 0.95. One draw on the `parts` counter (70) decides it (`ellipticalHasCore`).
  - A core's break radius is 0.03 of the half-light radius.
  - Inside the break, a star keeps its share u of the mass inside the break and is set down at r_b u^{1/(3−γ)}, with γ = 0.1. u is the ratio of the incomplete gammas, P(k, x) ∝ x^k e^−x S(x). The series S has 24 terms (`coreSeries`, WGSL `core_series`), and the model tier passes the break's deviate `core_g` and log S there, `core_ls`. There is no new draw.
  - A first version remapped r^k with the Sérsic law's asymptotic slope p. It left γ ≈ 1.0, because at 0.03 R_e an n = 6 law's local slope is about 2, not p.
  - Measured on 40,000 stars: a giant (M_B −21.5) has γ < 0.3 inside its break, near 0.1; without the flag it has γ > 0.5. A faint one (M_B −17) has no core, and its slope at 0.03 R_e stays above 0.4.
- **Isophotes (Bender et al. 1989).**
  - a4/a = +0.02 at M_B −19.5 and fainter, falling linearly to −0.015 at −21.5 and brighter (`ellipticalA4`).
  - It is applied as r (1 + a4 cos 4θ), with θ from the long axis before the flattening, in the 3D spheroid's frame. This is the `Galaxy` field `iso_a4`.
  - Measured as the shift in median radius between stars along the axes and along the diagonals, against the same galaxy without the flag: the giant comes out boxy and the faint one disky, each within 0.005 of its a4.
  - popAuto's jittered grid has square cells, and they add a four-fold pattern of their own, so this is measured without it.
- **Colour gradient (La Barbera & de Carvalho 2009).**
  - An elliptical's old stars take the ramp step 3.6 + 0.89 log(r/R_e), from 0.01 to 10 R_e, with `tintOf`'s scatter (`ellipticalTint`, WGSL `elliptical_tint`, `Galaxy` field `grad_re`).
  - The ramp is calibrated at 0.08 mag of g−r a step (`RAMP_MAG_PER_STEP`). The red sequence's g−r ≈ 0.75 sits near step 3.5, and a star-forming disc's ≈ 0.35 near step 8.5: 0.4 mag over 5 steps. This is a calibration of the palette, not a citation.
  - Measured as a least-squares slope of the tint on log r from 0.03 to 3 R_e: 0.7–1.05 steps a dex, which is 0.055–0.085 mag.

### Rules 3 and 5: an elliptical's axis ratio outside a merger

- A lit elliptical's `bulge_flat` is at least 0.6 when it is a giant (M_B ≤ −21, the slow rotators; `ellipticalFlat`) and keeps the schema's floor of 0.3 otherwise.
- Surprise me, with the page's flag, gives a round elliptical preset an axis ratio from one more draw after v21's (`litEllipticalShape`). The law is triangular on 0.45–1 with its mode at 0.78. The cigar keeps its own 0.35.
- The 3D spheroid is prolate (ADR 0094), so its projected b/a is `bulge_flat` at any tilt: measured from the projected second moments, within 0.05 at inclinations of 10°, 45° and 80°.
- Over 4,000 surprises the histogram of b/a peaks in the 0.75–0.8 bin.

### Rule 6: bluer tidal dwarfs

- A tidal dwarf's knots take ramp tint 9, the sky blue, in place of the knots' rose nebular ink (`DWARF_TINT`). The tint rides in the alpha (alpha + 2 tint, ADR 0091) and is carried in the new `MView` field `dwarf_tint`.
- At 0.08 mag a step, four steps bluer than a disc's 5–6 is the 0.3 mag median of Kaviraj et al. (2012).
- Measured on the CPU twin: every dwarf knot of `long tails` s7 has tint 9 with the flag, and 0 without.

### Rule 2: tail width

- Each disc's stars beyond 1.5 radii are split into two tails by a 2-means on their directions (`tests/unit/support/tail-shape.ts`).
  - A tail's length is its 99th-percentile radius.
  - Its width is the median local full width: 2√3 σ across the main axis of each star's 24 nearest tail stars. A first measure in radial shells counted a curved tail's bend as width.
- Before, at the page's disc warmth of 0.2 v_c, the populated tails (150 stars or more) of the Mice and the long tails (seeds 1 and 7, mTime 3) had W/L 0.09–0.21. One was over 0.2.
- With the flag the disc's radial dispersion is 0.15 of the circular speed, the Milky Way's 35 km/s against about 230 (`MERGER_WARM_LIT`). This brings every populated tail to 0.085–0.196.
- Sparse groups of under 140 stars (plumes and bridge debris) measure 0.24–0.5. With so few stars a 24-neighbour patch spans a wide region, and they are not held to the rule.
- Toomre's contrast under the page's `orbitAuto` at mTime 3 is 0.100 of the disc out for prograde (0.086 without the flag), against 0.029 for retrograde: 3.4 times. The non-`orbitAuto` measure above is 8 times, because the bound orbit's tails partly fall back by then.

### The stipple's stream-host flips (GPU parity)

The 1–3 per-sample class differences on `Stellar streams` were tint bits, one ramp step apart, with positions equal.
- They came from the 2D Sérsic host, which hashed its tint scatter from the star's radius (`jitter(rS)`, a fract of 91.7 and 347.3 times it).
- That radius is a pow of a gamma deviate, and it differs between the engines in its last bits. The hash magnified that into about 5e-4 tint flips a sample.
- The scatter now hashes the star's angle `thS`, an exact draw times 6.28 on both engines.
- With that alone, seeds 3 and 11 agreed to the bit, and seeds 7 and 21 kept one flip each. Those came from the hash's own product: `fract(x · 347.3 + 0.61)` may be fused into one multiply-add on the GPU and not on the CPU. The scatter now takes a fract between the product and the offset (`exactJitter`, WGSL `exact_jitter`), which no fusing can round otherwise.
- `tests/gpu/stipple.ts` now holds `Stellar streams` at seeds 3, 7, 11 and 21 with the flag at 0 and at 1, and a lit giant and faint elliptical (`bulgeSize` 1.3 and 0.4). All ten pass with 0 sample and 0 instance class differences.
- The hash is only read with `popAuto`, which is 0 in the golden cases, so the engine's own goldens are unchanged. With `popAuto`, a 2D Sérsic host's tints are a different draw of the same law, with or without the flag.

### GPU parity of the amendment

- `merger`: the existing cases print the same offsets as on origin/main to the last printed digit. The new case `minor, a stream s4242, mergerLit` is at p99.9 0.034 px at the chosen moment (max 0.089), 0.078 px in its tails, and 94.7% within 0.05 px at the horizon of 6. Its satellite's stars orbit about three times faster in their deep halo, so it is among the `CHAOTIC` cases, which are not gated past the chosen moment.
- `shells`: equal to origin/main.
- `merger-dwarfs`: not measured. The suite times out with no page error, on this branch (60 minutes) and on origin/main (25 minutes) alike, so its new case `long tails s7, mergerLit`, which compares the dwarf knots' tints between the engines, has not run on the GPU. The CPU twin's tints are measured (rule 6 above).

## Not done

- The GPU check of the bluer dwarfs' tints, until `merger-dwarfs` runs again (above).
- Tails' W/L in sparse plumes and bridge debris of under 140 stars (0.24–0.5), which the measure cannot resolve.
- The timing of coalescence against the literature's.
- Rule 9's details in the merger's own ellipticals: their stars are the merger's test stars, not the stipple's spheroid, so they have no core, a4 or gradient.
