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

## Tests

- `tests/unit/spiral-lit.test.ts`: the pitch band and the presets, the merger's sense, the aspect and Re by type, the arm-number fractions, and the young stars on both sides of the arm.
- GPU parity: `tests/gpu/stipple.ts` covers Grand design, Loose open arms and Flocculent with `spiralLit` at 55°. `tests/gpu/merger.ts` covers 'long tails s7, spiralLit'.

## Not done

- **Outer ring at about 2.2 a_bar** (§2.6). Not implemented. `barEnds` already places the ring at 1.2 of the bar's length, which is an inner ring. An outer ring needs its own ring component, and that is not built here. Bar length, shape and the bar's lane are untouched.
- **Inclination dimming** (§5.3). Not implemented. Attenuation by inclination belongs with the dust and plate tiers, which this flag does not touch.
- The pitch–type relation is weak, so the clamp only removes pitches no spiral of that type has. It does not move a spiral towards a typical value.
- The downstream offset is a fixed 5% of R. It is not derived from the pattern speed or corotation, so it also applies outside corotation, where the order would reverse.
