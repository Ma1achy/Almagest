# 0130. Spirals by the literature

Status: Proposed

## Context

`docs/research/spiral-discs.md` gathers measured relations for spiral discs and ends with ten rules a renderer can test. Before changing anything, each rule that touches the disc was measured against the engine as it stands (v21):

- **Pitch** (§1.1). v21 takes the preset's pitch as is. `discAuto` caps it at 30°. 'Loose, open arms' draws 38° with a small bulge, which is outside the band any Sc–Sd reaches: about 15–28° (Kennicutt 1981; Yu & Ho 2019, arXiv:1812.06010). The relation between pitch and type is real but weak, with a scatter of about ±7° at a type. So only the band's ends are used, and only to clamp.
- **Sense** (§1.5). The merger's initial discs were measured with sign(Lz)·sign(dθ/dlnR). That came out +1 for both galaxies of 'Merger: long tails', s7. The arms **lead** the rotation. Almost every real spiral's arms trail. (The single-galaxy stipple has no velocity field, so it has no sense to get wrong.)
- **Arm number** (§1.2). Surprise drew arms uniformly over 0–4. Among armed spirals, about two-thirds have two arms and about a fifth have three. A spiral with a companion is two-armed.
- **Thickness** (§4.1). The default disc has h/hz = 12.5. `typeAuto` gives about 9.3 for an Sa and 17 for an Sd. The literature has about 4 for an Sa and 8–9.5 for an Sc–Sd (de Grijs 1998, astro-ph/9804337; Kregel et al. 2002).
- **Bulge size** (§3). The kernel's bulge has a projected Re of 1.815·`bulge_a`. The default gives 0.20h, which is already right. `typeAuto`'s `bulgeSizeByType` grows it to 0.37h for an Sa. The literature has Re/h ≈ 0.2 at all types, but that is only secondary support: Graham & Worley give 0.22 ± 0.09 for late types, and less is known for early types.
- **Young stars across an arm** (§5.1). Knots and young-class samples sat on the arm's centre. Inside corotation of a density wave, HII regions and young stars lie downstream of the dust lane. That means just outside the arm's dense ridge in radius, for trailing arms. This only applies to grand-design spirals; a flocculent spiral has no order across its arms.

## Decision

A page flag `spiralLit` ("Spirals by the literature"), 0 in the core and 1 on the page (`PAGE_DUST`, `variantOverrides`). With it:

- **Pitch by type.** `pitchOf` clamps the pitch into `pitchBand(bulge, barred)`. The band is [5, 17]° for an Sa (bulge ≥ 0.3) and opens linearly to [15, 28]° for a bulge near 0. A bar adds 3° to both ends. The presets Grand design, Barred spiral, Tightly wound and Hand-drawn arms are unchanged. 'Loose, open arms' goes from 38° to 28°.
- **Trailing arms.** `galaxyICs` negates the merger disc's pitch. `merger.wgsl` divides by `G.p.y`, so the sign carries to the GPU with no shader change. The measured sense goes from [+1, +1] to [−1, −1]. `spiralLit` also enters `mergerParamsOf` and therefore the merger's cache key.
- **Arm number.** Surprise draws with `litArms`. 20% of draws have no arms. Of the armed draws, 65% get 2 arms, 18% get 3, 12% get 4 and 5% get 1. A draw with a companion gets 2.
- **Thickness by type.** `thick` = (P.thick / 0.08) / `discAspectOf(bulge)`, where `discAspectOf` = clamp(9.5 − 18·bulge, 4, 9.5). That is 4 for an Sa, 5.9 at bulge 0.2, 7.7 at 0.1 and 9.5 for an Sd. `thicknessByType` is not used under the flag.
- **Bulge Re ≈ 0.2h.** `bulgeSizeByType` is dropped under the flag. Re is 0.13–0.31h for bulge 0.05–0.35, where `typeAuto` gave 0.37h for an Sa. The bulge's brightness by type is kept.
- **Young stars downstream, in grand design only.** A galaxy with `flocc` < 0.3 carries `GalaxyFlag.youngDown`. On both engines the knot test and the young class then read the arm profile at 0.95 R, not at R. For a trailing arm, the young stars therefore sit just outside the arm's centre in radius. Over Grand design seeds 1–3 the young stars' mean arm(R) − arm(0.95R) turns from positive to negative. Flocculent spirals are unchanged (equal to 1e-6).

### Amendment: the outer ring and dimming with inclination

The two rules the first cut left (`docs/research/spiral-discs.md` §2.6 and §5.3, rules 4 and 10) are now built under the same flag.

- **Outer ring.** In the literature, the median ratio of outer to inner ring diameter is 2.19 over more than 1000 galaxies (Buta & Combes 1996, §9.2). Outer rings lie parallel (R2) or perpendicular (R1) to the bar and have q ≈ 0.75–0.9. About 16% of galaxies have one, and barred galaxies are 1.7 times as likely to (Comerón et al. 2014, ARRAKIS, arXiv:1312.0866).
  - **When.** Only a galaxy with `spiralLit` and a ring (> 0.1) that is not a merger can have one. Its radius is `outerRingOf` = min(2.19 · `ringROf`, 3.2).
  - **How often.** The seed decides which of those galaxies get one: draw `randF32(seed, ringKnots, 2^24 − 1, 0)` and compare it with `outerRingRate`.
    - **The rate.** ARRAKIS finds inner rings in 35% of disc galaxies and outer rings in 16%. That makes about 0.46 the chance a ringed galaxy also has an outer ring. Barred galaxies are 1.3 times as likely, and outer rings are mostly early types. The rate is therefore weighted by bar strength and bulge: 0.46 · (0.85 + 0.3·bar) · (0.7 + 0.6·min(1, bulge/0.4)). That runs from 0.27 for an unbarred galaxy with no bulge to 0.69 for a strongly barred early type.
    - **Always drawn.** A ring of 0.85 or more is the galaxy's subject (the 'Ringed' preset, ring 0.9), so it always gets its outer ring.
    - **Measured over seeds 1–4000.**

      | Galaxy | Share with an outer ring | Rate |
      |---|---|---|
      | 'Barred spiral' | 0.515 | 0.493 |
      | the same with no bar | 0.405 | 0.379 |
      | the same with bulge 0.4 | 0.681 | 0.661 |
      | 'Ringed' | 1 | — |

    - **Surprise.** Of 2513 non-merger, non-lens Surprise galaxies, 9.2% get an outer ring, against 16% in ARRAKIS. Surprise rings only 17.9% of galaxies, against 35% with inner rings in ARRAKIS, and this branch does not change how Surprise draws `ring`.
  - **Unbarred galaxies.** An unbarred ringed galaxy can now have an outer ring too, at a lower rate. In ARRAKIS, outer rings are not confined to barred galaxies.
  - **Radius rule.** The radius scales the inner ring, not the bar, so the outer ring can never fall inside the inner one. That happens on the 'Barred spiral' preset, where `ringR` is 1.35 and the bar's length is 0.5. The bar's length, shape and lanes are read and never changed; claude/barred-coherent and claude/bar-lane-2 own them.
  - **Measured.** On the 'Barred spiral' preset, where it is drawn, the inner ring is 1.35 and the outer ring 2.96. That is 2.19 times the inner ring but 5.9 times the bar, because this preset's inner ring is already 2.7 times its bar. Under `barEnds` + `barAuto` the inner ring is 1.56 (1.2 a_bar) and the outer ring reaches the 3.2 cap, at 2.46 a_bar. The bar–arm–bulge work is moving that inner ring to about 1.1 a_bar, which will put the outer ring near 2.4 a_bar with no change here.
  - **Orientation.** The ring is an ellipse with q = 0.82. An even seed squashes it along the bar, which elongates it across the bar (R1). An odd seed squashes it across the bar (R2).
  - **Drawing.** It is drawn with the ring machinery on both engines:
    - Stars: 45% of the ring component's stars, with radial spread 0.06 (the inner ring keeps 0.035).
    - Knots: round(3 + 5·ring) knot clusters on the ellipse, on their own `ringKnots` indices (`GROUP_INDEX + 4096 + j`).
    - Ribbon: an elliptical ribbon at 0.35 times the inner ribbon's width and 0.6 times its weight.
  - **Flag bit.** `GalaxyFlag.outerRing` carries it to the kernel. Without the flag, the ring branch makes no extra draw.
- **Dimming with inclination.** Driver et al. 2007 (arXiv:0704.2140) give B-band attenuation from face-on to edge-on: 0.2 → 1.1 mag for discs and 0.8 → 2.6 mag for bulges. The renderer has no absolute face-on attenuation, so it takes the face-on to edge-on difference: about 0.9 mag for discs and about 1.8 mag for bulges.
  - **Disc model.** The disc, bar and ring are a mixed slab with τ = 0.38. The kept light is T(μ) = (1 − e^(−τ/μ))/(τ/μ) / T(1).
  - **Bulge model.** The bulge sits behind a screen. Its kept light is e^(−0.271(1/μ − 1)).
  - **Clamp.** μ = max(|cos i|, 0.14).
  - **Measured.** Face-on to edge-on, the disc loses 0.96 mag and the bulge 1.81 mag. At 60° the losses are 0.19 and 0.29 mag; at 80°, 0.78 and 1.40 mag.
  - **Where it applies.** Every light of the galaxy dims, under `GalaxyFlag.inclDim` (spiralLit and not a Sérsic elliptical).
    - The bulge (component 0) takes `SampleFlag.dimBulge`, the screen law.
    - The halo, bar, ring and disc (components 1–4) take `dimDisc`, the slab law. The halo is given the milder law because its light at large radius passes through the disc's slab, not the centre's screen.
    - The knots, clump marks and the drawn stars of both (the `extra` entry point and `sampleExtra`) also take `dimDisc`, as do the stipple's own drawn stars.
  - **The view tier.** The stipple has no inclination of its own, because the camera orbits, so the dimming happens at the view tier: `inclKeep` in `project.ts` and `incl_keep` in `project.wgsl`. It is switched by the culls uniform's `incl_dim` word, which was the spare `pad2`.
  - **Splitting the loss.** The lost light T is shared between fewer marks and smaller ones. A mark is kept when `randF32(key, stippleCull, i, 2)` < T^0.6, and its size is multiplied by T^0.2. Its area falls as T^0.4, so count × area falls as T.
    - Measured on 'Grand design' s7 at 80°: ink (Σ size²) comes within 5% of the T-weighted prediction, and the count within 3% of T^0.6.
    - Dots carry no tone of their own (their alpha carries the tint, ADR 0091), so size is the second channel.
  - **On the plates.** On 'Grand design' s7 at 88°, dark-pixel ink is 0.64 of #57's (0.67 when only dots were culled). The barred s6 plate face-on gains 12% from the outer ring and loses nothing to dimming.
- **The core.** At flag 0 there is no flag bit, no extra draw and `incl_dim` is 0, so the core stays v21.

## Tests

- `tests/unit/spiral-lit.test.ts`: the pitch band and the presets, the merger's sense, the aspect and Re by type, the arm-number fractions, and the young stars on both sides of the arm.
- `tests/unit/spiral-lit-rings-dim.test.ts`:
  - the outer ring's ratio and when it is absent;
  - its rate over 4000 seeds, barred, unbarred and early, with 'Ringed' always on, and its share over Surprise;
  - stars gathering on its ellipse for both seed parities;
  - the dimming's face-on and edge-on values, and its monotonic fall, with the bulge falling faster;
  - the dim flags present only under the flag, and on every light (halo, knots, clump marks, drawn stars);
  - ink falling as T, and the count as T^0.6.
- GPU parity: `tests/gpu/stipple.ts` covers:
  - Grand design, Loose open arms and Flocculent with `spiralLit` at 55°;
  - 'Barred spiral' with `spiralLit` and ring 0.9: s6 at 60°, s7 at 0° and s7 at 85°;
  - 'Ringed' s3 at 75°.

  `tests/gpu/merger.ts` covers 'long tails s7, spiralLit'.

## Not done

- Surprise's own ring rate (17.9%) holds the outer ring's share of Surprise galaxies at 9.2%, below ARRAKIS's 16%.
- The inner ring stays wherever `ringROf` puts it. On the 'Barred spiral' preset that is 2.7 a_bar, not the ≈ 1–1.2 a_bar of the literature. The bar–arm–bulge work owns it.
- Dimming changes how many marks are drawn and how big they are, not their tone. It does not touch the dust lanes, the ribbons or the plate. The galaxy's vector parts (arms drawn as ribbons, rings, the bar's drawing) are not dimmed.
- The pitch–type relation is weak, so the clamp only removes pitches no spiral of that type has. It does not move a spiral towards a typical value.
- The downstream offset is a fixed 5% of R. It is not derived from the pattern speed or corotation, so it also applies outside corotation, where the order would reverse.
