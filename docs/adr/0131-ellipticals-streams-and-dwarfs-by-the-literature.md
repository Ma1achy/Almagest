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
- The suite has no stream case, so `Stellar streams` with `popAuto` was tried with the flag at 0 and at 1, on seeds 3, 7, 11 and 21:
  - The drawn instances match exactly in every case: 0 class differences, 100% within tolerance, equal class counts.
  - The per-sample classes differ in 1–3 of 13,899, which SwiftShader's exact-structure rule fails.
  - The differences are the same with the flag at 0 and at 1. They are present with the base commit's kernel too (seed 7: one sample, max |Δp| 2.15e-3 px both ways).
  
  So the flips predate this change. They come from v21's path for that preset, not from the lit stream stars, and the stream cases were not added to the suite.

## Not done

- Rule 7: satellites keeping their stars on first infall.
- Rule 9: cores and cusps, the colour gradient, and boxy or disky isophotes.
- Bluer tidal dwarfs. This needs the sprite kernel's tint.
- Tail width as a fraction of tail length. Not measured.
- A single giant elliptical with b/a ≥ 0.6 outside a merger. The presets' own `bulgeFlat` is kept.
- The timing of coalescence against the literature's.
