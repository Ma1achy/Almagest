# 132. The deep field and its lenses by the literature

Date: 2026-12-08

## Status

Proposed. Behind `skyLit` ("Deep field and lenses by the literature"), 0 in the core and 1 on the page, with `skyAuto` (ADR 0113, 0118, 0122) and `lensAuto` (ADR 0120, 0126, 0128). The numbers come from [docs/research/deep-field-stars-lensing.md](../research/deep-field-stars-lensing.md). Its numbers tagged **[memory]** that this ADR relies on were checked by web search first (see Sources).

## Context

The research note sets out seven rules for a deep field and its lenses. For each rule, we first measured what the engine draws: Deep field seeds 1 to 30, `skyAuto` and `depthAuto` on, through the CPU kernel's own cull (`cullGalaxy`, `fgStar`). The probe is `tests/unit/sky-lit-probe.test.ts`, which runs when `LIT=0` or `LIT=1` is set. Only the rules that failed were changed.

| Rule | Before | After | Literature |
| --- | --- | --- | --- |
| 1. Count slope dlogN/dm, faint / bright (m = −5 log of the drawn size) | 0.14 / 0.37 | 0.23 / 0.42 | ≈0.3–0.4 faint, ≈0.45 bright |
| 1. Colour of the field galaxies | one ink | 16% red/orange (passive), 84% gold to blue | faint population mostly blue/white |
| 2. Irregular share, nearest / far visible | 22% / 58% | 3% / 42% | ≲10% local, 30–40% at I≈25, >50% at z>2 |
| 2. Disc truncation with depth | none | last radius 1.6 → 0.64 of the disc scale | SB dimming (1+z)^−4 takes the outskirts |
| 3. Close pairs (< 25 px) over a uniform field | 0.50 | 3.2 | w(θ) ∝ θ^−0.8, pairs rise with z |
| 4. Stars per galaxy, catalogue / in view | 0.30 / 1.02 | 0.025 / 0.105 | ≈1:50 at m≈25; HUDF ~46 point sources among ~10⁴ galaxies |
| 4. Star count slope | 0.60 | 0.22 | ≈0.1–0.3 at high latitude, faint |
| 4. Star colour | ramp 2–10 (blue possible) | ramp 2–7 (red-orange to cream) | faint halo stars and M dwarfs, never blue |
| 5. θE/Re of the page's galaxy lenses | 1.3 / 0.21 ≈ 6.2 | 1.3 | ≈0.5–1 (SLACS: "comparable to Re", ~Re/2), up to 1.3 |
| 5. Lens galaxies | all six elliptical (bulge 1, n = 4) | unchanged | mostly ellipticals |
| 6. Central image | kept ≥ 0.12 of the time | kept with |μ| (≪ 1 for a cored lens) | essentially never seen |
| 7. Double: fainter image nearer the lens | holds (SIE, flux ∝ |μ|) | unchanged, now tested | holds |

## Decision

- **Counts and size (rule 1, 2).** A field galaxy's size follows a steep power law, 0.6·u^−0.35 up to 4.6, so there are many small galaxies and few large ones. It shrinks with depth by 1 − 0.6t for smooth galaxies and 1 − 0.3t for discs (t is the depth through the shell, 0 to 1), so early types shrink faster (van der Wel et al. 2014). The floor stays at `skyAuto`'s 0.6, so a far galaxy is still a drawing and not an ink blot. Raising the floor does not change the slope.
- **Morphology by depth (rule 2).** The irregular share is 0.06 + 0.6·t^1.5 and the smooth share is 0.3 − 0.2t. Spirals take the rest.
- **Colour (rule 1).** A field galaxy carries a ramp tint (ADR 0091):
  - smooth galaxies: orange to amber (3–4);
  - discs: pale yellow to ice (6–8), one step bluer when far;
  - irregulars: ice to blue (8–10).

  The tint rides in the dot's sprite alpha (`1 + 2·tint`), so only the colour plate shows it.
- **Dimming (rule 2).** A disc's last radius is 1.6·(1 − 0.6t), in units of its own disc scale, and dots beyond it are not drawn. The tint and the last radius share the catalogue's spare word 11: the tint in bits 0–3, the radius in bits 4–11 as a fraction of `LIT_DISC_MAX` = 1.6.
- **Clustering (rule 3).** `LIT_PAIRED` = 45% of field galaxies are placed near an earlier galaxy. The separation is `LIT_PAIR_R`·u^(1/1.2), so N(<r) ∝ r^1.2, which is the pair count of ξ ∝ r^−1.8 behind w(θ) ∝ θ^−0.8.
- **Stars (rule 4).**
  - A deep field (≥ 200 galaxies) keeps at most one foreground star per `LIT_GALAXIES_PER_STAR` = 40 galaxies.
  - A star's size is 9/u up to 70, so the star count slope is shallow.
  - A star's tint is 2–7, red-orange to cream, never blue.
  - All stars keep one spike angle.
- **The ring per effective radius (rule 5).** Under `skyLit` the page draws a galaxy-scale lens's host at re = θE / `LIT_RING_PER_RE` = 1.3/1.3 = 1.0. That replaces ADR 0128's 0.3 of the preset size. 1.3 is the top of the measured range: SLACS gives ≈0.5–1, and lower values sit the ring inside the host's own glare on a stipple plate. Before/after renders of the Einstein ring, the quad and the giant arc at seed 7 show the ring and images still clear of the host core, with the host's halo now extending across the ring as a real one does.
- **The central image (rule 6).** Under `skyLit` the `LENS_CENTRAL_MIN` floor of 0.12 is dropped: the image is kept with probability |μ|, as the side images are. The solver is unchanged.
- **Both engines.** The CPU kernel (`src/fallback/kernels/sky.ts`) and the WGSL (`src/shaders/compute/sky.wgsl`, `sky_dots`) read the same word and the same uniform. The uniform is `SkyU.lit`, formerly the spare `pad1`.

## Consequences

- The deep field reads as a deep field: a handful of stars among many small, mostly blue galaxies in pairs and small groups, with a few large near ones and their outskirts dimmed with depth. Tests are in `tests/unit/sky-lit.test.ts`.
- With the flag off, the catalogue and the lens overrides are as before (tested). Every new draw is appended after the existing ones.
- Not done, and why:
  - The faint-end count slope stops near 0.23. The shell's outer edge (`SKY_RMAX`) caps how many faint galaxies a view holds, and neither the size exponent nor the depth shrink moves it further. A deeper shell would change every view's budget.
  - Spikes that keep their width while their length doubles every 1.5 mag: a star's sprite scales as one piece. HST and JWST spike styles are also not drawn.
  - A population's quad:double ratio. The presets name their configuration (the cross must stay a quad), so the page samples none. The literature is itself unsettled: CLASS has 10 quads to 12 doubles from magnification bias, while SIE models predict ≈0.25–0.35.
  - The lensed source's colour is the source galaxy's own stipple, traced through the lens, so every image of one source shares its colours and an arc is as thick as the source, with no change needed. Whether the arc reads blue depends on the source's population inks on the colour plate. Not measured.

## Sources

- Galaxy counts: Metcalfe et al. (Durham counts, astro.dur.ac.uk/~nm/pubhtml/counts); faint B counts flatten to ≈0.3.
- w(θ) ∝ θ^−0.8 (γ = 1.8): astro-ph/9803331; it flattens to ≈−0.6 at I_AB ≈ 25 (astro-ph/0107526).
- Peculiars ≥30–40% at I = 25: Abraham et al. 1996 (astro-ph/9602044).
- HUDF stars: Pirzkal et al. 2005 (astro-ph/0412097), 46 point-source candidates to i = 29.5, mostly M dwarfs.
- Faint star count slopes at high latitude: Santiago, Gilmore & Elson 1995 (astro-ph/9506105).
- SLACS θE against Re: Bolton et al. 2008 (arXiv:0805.1931); a SLACS mass-structure paper places θE near Re/2 (astro-ph/0512044).
- CLASS quads and doubles: Browne et al. 2003 (astro-ph/0211069); "Why is the fraction of four-image radio lens systems so high?" (astro-ph/0008329).
