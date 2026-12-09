# 132. The deep field and its lenses by the literature

Date: 2026-12-08 (amended 2026-12-09)

## Status

Proposed, amended. Behind `skyLit` ("Deep field and lenses by the literature"), 0 in the core and 1 on the page, with `skyAuto` (ADR 0113, 0118, 0122) and `lensAuto` (ADR 0120, 0126, 0128); the spike style is `skySpikes` (`hst`, the default, or `jwst`). The numbers come from [docs/research/deep-field-stars-lensing.md](../research/deep-field-stars-lensing.md). Its numbers tagged **[memory]** that this ADR relies on were checked by web search first (see Sources).

## Context

The research note sets out seven rules for a deep field and its lenses. For each rule, we first measured what the engine draws: Deep field seeds 1 to 30, `skyAuto` and `depthAuto` on, through the CPU kernel's own cull (`cullGalaxy`, `fgStar`). The probe is `tests/unit/sky-lit-probe.test.ts`, which runs when `LIT=0` or `LIT=1` is set. Only the rules that failed were changed.

The faint count slope is measured from the differential counts: galaxies per 0.5 mag, m = −5 log of the drawn radius (constant surface brightness), a least-squares fit over the 2 mag up to the median galaxy. The first version of this ADR used quantiles of the cumulative counts. Near the sample's edge those flatten whatever the population does, so its 0.14 → 0.23 is not comparable with the numbers below.

| Rule | Before | After | Literature |
| --- | --- | --- | --- |
| 1. Faint count slope dlogN/dm (differential) | 0.09 | 0.33 | ≈0.3–0.4 faint |
| 1. Bright count slope (quantiles 50–95%) | 0.38 | 0.41 | ≈0.45 |
| 1. Colour of the field galaxies | one ink | 11% orange (passive), 89% cream to periwinkle | faint population mostly blue/white |
| 2. Irregular share, nearest (R < 60) / far visible | 22% / 58% | 0% / 48% | ≲10% local, 30–40% at I≈25, >50% at z>2 |
| 2. Disc truncation with depth | none | last radius 1.6 → 0.64 of the disc scale | SB dimming (1+z)^−4 takes the outskirts |
| 3. Close pairs (< 25 px) over a uniform field | 0.50 | 3.5 | w(θ) ∝ θ^−0.8, pairs rise with z |
| 4. Stars per galaxy, catalogue / in view | 0.30 / 1.02 | 0.010 / 0.051 | ≈1:50 at m≈25; HUDF ~46 point sources among ~10⁴ galaxies |
| 4. Star count slope | 0.60 | 0.22 | ≈0.1–0.3 at high latitude, faint |
| 4. Star colour | ramp 2–10 (blue possible) | ramp 2–7 (red-orange to cream) | faint halo stars and M dwarfs, never blue |
| 4. Spikes | baked into the drawn star | length ∝ 10^(−0.2 m) (×2 per 1.5 mag), width 1.3 px | constant width, one angle |
| 5. θE/Re of the page's galaxy lenses | 1.3 / 0.21 ≈ 6.2 | 1.3 | ≈0.5–1 (SLACS: "comparable to Re", ~Re/2), up to 1.3 |
| 5. Lens galaxies | all six elliptical (bulge 1, n = 4) | unchanged | mostly ellipticals |
| 5. Arc colour on the colour plate (ring annulus, blue / grey ink px) | 1884 / 5498 | 2082 / 2359 | blue |
| 6. Central image | kept ≥ 0.12 of the time | kept with \|μ\| (≪ 1 for a cored lens) | essentially never seen |
| 7. Double: fainter image nearer the lens | holds (SIE, flux ∝ \|μ\|) | unchanged, now tested | holds |
| 7. Quads among surprise lenses | the preset's own | 1:3 (a quarter) | SIE 0.25–0.35; optical 1:3–1:4; CLASS 10:12 |

## Decision

- **Counts, depth and size (rule 1, 2).**
  - The field reaches `LIT_RMAX` = 400 rather than `SKY_RMAX` = 240.
  - Depths are drawn with N(<R) ∝ R^`LIT_DEPTH_EXP` = R^4, one power steeper than uniform in volume, a denser past.
  - There are `LIT_BG_GAIN` = 2.5 times as many galaxies, at most `SKY_BG_MAX` (4483 for a Deep field). The view budget follows: about 66 galaxies in a view rather than 33, well under the visible capacity of 0.35·nBg + 32.
  - A galaxy's size follows a steep power law, 0.6·u^−0.35 up to 4.6, times 0.6 for irregulars, so the large, bright field is spirals and ellipticals.
  - Sizes shrink with depth by 1 − 0.6t for smooth galaxies and 1 − 0.3t for discs (t is the depth through the new shell, 0 to 1).
- **Morphology by depth (rule 2).** The clock is `skyAuto`'s shell (`tm` over 40–240, then 1). The irregular share is 0.06 + 0.44·tm^1.5 and the smooth share is 0.3 − 0.2·tm. Spirals take the rest.
- **Colour (rule 1).** A field galaxy carries a ramp tint (ADR 0091). The tint rides in the dot's sprite alpha (`1 + 2·tint`), so only the colour plate shows it.
  - Smooth galaxies are orange to amber (3–4).
  - Discs are cream to sky (7–9), one step bluer when far.
  - Irregulars are sky to periwinkle (9–11).
  - A galaxy drawn smaller than `LIT_DRAWN_MIN` = 6 px (apparent radius) is its tinted dots only. At that size its line drawing is a solid knot of key ink, and a faint galaxy is a coloured smudge.
- **Dimming (rule 2).** A disc's last radius is 1.6·(1 − 0.6t), in its own disc scale, and dots beyond it are not drawn. The tint and the last radius share the catalogue's spare word 11.
- **Clustering (rule 3).** `LIT_PAIRED` = 45% of field galaxies sit near an earlier one. The separation is `LIT_PAIR_R`·u^(1/1.2), so N(<r) ∝ r^1.2, the pair count of ξ ∝ r^−1.8 behind w(θ) ∝ θ^−0.8.
- **Stars (rule 4).**
  - A deep field (≥ 200 galaxies before the gain) keeps at most one foreground star per `LIT_GALAXIES_PER_STAR` = 40 of those galaxies.
  - A star's size is 9/u, up to 70.
  - A star's tint is 2–7, never blue.
- **Spikes (rule 4).** Under `skyLit` a foreground star is no longer the drawn star of the `fgstars` sheet but a core and its diffraction spikes, from the `dots` atlas's round dot (tile 18), in a buffer of their own (`LIT_SPIKE_SLOTS` = 9 per star).
  - **Length.** A spike runs from the core outward, `LIT_SPIKE_LEN` = 0.5 of the star's size, so it doubles every 1.5 mag as the size does.
  - **Width.** The width is `LIT_SPIKE_W` = 1.3 px for every star. The dot is stretched along the spike only, so the spike tapers like a diffraction spike.
  - **Angle.** All stars share the telescope's angle.
  - **HST (`skySpikes` = `hst`, the default).** Four spikes at right angles.
  - **JWST (`jwst`).** Six spikes at 60° from a vertical pair, plus two short horizontal ones at `LIT_SPIKE_SHORT` = 0.45 of the length (the strut's).
- **The ring per effective radius (rule 5).** Under `skyLit` the page draws a galaxy-scale lens's host at re = θE / `LIT_RING_PER_RE` = 1.0. 1.3 is the top of the measured range: lower values sit the ring inside the host's own glare on a stipple plate.
- **Blue arcs (rule 5).** Under `skyLit` the lensed source is drawn as a young, star-forming galaxy: bulge at most 0.1 and no key-ink line work over its stars (`sourceParams`). On the colour plate its images are then blue with pink knots. Before, the line work and the source's grey disc ink dominated the annulus.
- **The central image (rule 6).** Under `skyLit` the `LENS_CENTRAL_MIN` floor of 0.12 is dropped, and the image is kept with probability |μ|. The solver is unchanged.
- **Quads and doubles (rule 7).** A surprise lens on the page (`quadOrDouble`, `src/core/lens-mix.ts`) is a quad with probability `LIT_QUAD_SHARE` = 1/4 and otherwise a double.
  - **Quad.** The source sits 0.02–0.05 θE from the centre and the lens is flattened to at most q = 0.7. Tested: 4 bright images.
  - **Double.** The source sits 0.3–0.5 θE out, outside the astroid but inside the cut. Tested: 2 bright images.
  - The presets keep their own configuration, the Einstein cross stays a quad, and clusters are left alone.
  - The literature is unsettled. Lens models (SIE) predict quads:doubles ≈ 0.25–0.35, optical samples about 1:3–1:4, and the radio sample CLASS, raised by magnification bias, 10 quads to 12 doubles. 1:3 sits within it.
- **The page's star sheet.** The page and the CPU worker did not load the `fgstars` atlas into the drawings' metadata (`src/main.ts`, `src/fallback/assets.ts`), so the page drew no foreground star at all, with or without any flag. The engine and its GPU test had them. Both now load it.
- **Both engines.** The CPU kernel (`src/fallback/kernels/sky.ts`: `skyDot`, `galaxyRows`, `fgStar`, `fgSpikes`) and the WGSL (`src/shaders/compute/sky.wgsl`: `sky_dots`, `rows_sky`, `sky_fg`, `fg_spikes`) read the same catalogue word. They also share the uniform `SkyU.lit` (0 off, 1 HST, 2 JWST, formerly `pad1`). The spikes are binding 14.

## Consequences

- **The deep field.** It reads as a deep field: many small galaxies in pairs and small groups, the faint ones blue smudges on the colour plate, the few large near ones drawn, and a handful of stars with thin, constant-width spikes. Tests with the numbers are in `tests/unit/sky-lit.test.ts`.
- **Flag off.** With the flag off, the catalogue and the lens overrides are as before (tested), and every new draw is appended after the existing ones.
- **The page's stars.** Restoring the page's star sheet changes the page with the flag off too: presets with `fgstars` > 0 now show the drawn foreground stars the engine always meant to draw. The goldens' variants set `fgstars` to 0 and are unaffected.
- **Cost.** A Deep field holds 2.5 times as many galaxies in its catalogue and about twice as many in a view.
- **Not done:**
  - The bright count slope is noisy, from few bright galaxies per view.
  - Stars in view are 1:20 of the galaxies, short of 1:50, because the star cap counts the field before the gain.
  - The field's large near galaxies keep their key-ink drawings on the colour plate, as every drawing does (ADR 0091).

## Sources

- Galaxy counts: Metcalfe et al. (Durham counts, astro.dur.ac.uk/~nm/pubhtml/counts). Faint B counts flatten to ≈0.3.
- w(θ) ∝ θ^−0.8 (γ = 1.8): astro-ph/9803331. It flattens to ≈−0.6 at I_AB ≈ 25 (astro-ph/0107526).
- Peculiars ≥30–40% at I = 25: Abraham et al. 1996 (astro-ph/9602044).
- HUDF stars: Pirzkal et al. 2005 (astro-ph/0412097), 46 point-source candidates to i = 29.5, mostly M dwarfs.
- Faint star count slopes at high latitude: Santiago, Gilmore & Elson 1995 (astro-ph/9506105).
- SLACS θE against Re: Bolton et al. 2008 (arXiv:0805.1931). A SLACS mass-structure paper places θE near Re/2 (astro-ph/0512044).
- CLASS quads and doubles: Browne et al. 2003 (astro-ph/0211069); "Why is the fraction of four-image radio lens systems so high?" (astro-ph/0008329). SIE predictions of 0.25–0.35 and 0.25–0.50 with the lens environment, from the papers citing them.
