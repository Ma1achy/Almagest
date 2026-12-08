# 0129. The bar, the arms and the bulge are one system

Status: Proposed

## Context

With `barEnds` (ADR 0117, 0121, 0125) a barred spiral drew its bar as a straight rod, started its arms at the rod's end (radius `barLen`, angle 0) at 4° of pitch, and kept the bulge at v21's `0.22 · bulgeSize` (0.17 scale lengths against a 1.3 bar). Read as one object that is three separate drawings: a straight bar meeting an arm at a 90° corner, with a point-like bulge under a bar eight times its radius. The user looked at the page and asked that the three make astrophysical sense together.

A real barred spiral has: a bar whose end curves into the arm it feeds, so the arm's heading at its start is a short turn from the bar's, not a corner; arms that start at the bar's tip and not a wobble's distance from it; a bulge a fifth to half the bar's length, concentric with it and elongated along it; and a bar far denser than its disc.

## Decision

All behind `barEnds` and a barred galaxy (so v21 and flag 0 are unchanged):

- **The bar's end hooks.** Beyond 0.7 of its semi-major axis the bar's centreline leaves its axis as a quartic, reaching `BAR_TIP_Y = 0.28` of the axis at the tip, on the side the arm winds to (`barHook` in `src/core/params.ts`; the sampler's bar stars and ansae in `stipple.ts` and `stipple.wgsl`; the bar's ribbon in `curves.ts`). The bar's heading at the tip is atan(4 · 0.28 / 0.3) = 75° from its axis.
- **The arms start at the tip.** `arm_r0` is `BAR_TIP_R = hypot(1, 0.28)` of the bar's length, and the arm's phase is offset by `BAR_TIP_PHASE = atan(0.28)`, so arm 0 starts on (bl, 0.28 bl) and arm 1 on (−bl, −0.28 bl) (`armPhase` in both kernels, `armPhaseCpu`, the arm fibres' start).
- **The arm's own phase and wiggle grow in** over 0.6 past the tip (`ss(r0, r0 + 0.6, R)`), so a wobble of 0.18 rad (armsAuto) does not pull the arm off the bar's end.
- **The arms start with half their pitch** (`BAR_ARM_M` 0.25 → 0.5), 8° for the 16° barred spiral: at the tip the arm's heading is 97–99°, 22–24° from the bar's 75°, where it was 40° with the straight bar. Arms still leave within 15° of square to the radius (`tests/unit/bar-arms.test.ts`).
- **The inner ring sits at the bar's end.** With `barEnds` or `barAuto`, `ringROf` is 1.1 of the bar's semi-major axis (`INNER_RING`), whatever the preset's `ringR` (Buta & Combes 1996; Comerón et al. 2014, ARRAKIS: inner rings at 1.0–1.2 a_bar). The Barred spiral's 1.35 ring was 2.7 times v21's 0.5 bar; ADR 0117's 1.2 becomes 1.1, just outside the hooked tip (1.04) the arms leave from. An outer ring placed from the inner one (2.19 of it, PR #58) then lands near 2.4 a_bar.
- **The bulge** is at least 0.2 of the bar's length (`bulge_a`) and takes the boxy-peanut elongation along the bar (`GalaxyFlag.bulgePeanut`, ADR 0076) whenever `barEnds` is on.

## Measured

Seeds 3, 6, 7 and 11 of the Barred spiral preset: the inner ring is 1.1 of the bar with `barEnds` and with `barAuto` alone (gate 1.0–1.3), and v21 keeps the preset's ring. Seeds 3, 7 and 11: the bar's end stars sit at the hook's offset; arm 0 starts within 0.06 of the bar's length of the tip; the start heading's jump from the bar's end heading is 22–24° (a 25° gate); star density in the bar's footprint is 11 times the adjacent annulus (gate 2) and along its axis between bulge and tip 10 times (gate 1.5).

## Not done

- **Dust lanes continuing into the arms' inner lanes.** The bar's lanes (ADR 0125) are cut on the bar and do not run on into the arms' dust lanes at the tip.
- **The arm density at its start against the bar's end.** The arms' acceptance ramps in from R = 0 to `arm_inner`; the bar's end is much denser than the arm's start (about 10 against 3 annulus densities), and I left that step.
- **The bar's rendered emptiness** with `barEnds` is the lane carve and its plate cull (ADR 0125), which another change is rebalancing; the star samples themselves are dense.
