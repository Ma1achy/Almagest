# 0125. Spurs wind as the arms do, and the bar's lanes cut the bar

Status: Proposed

## Context

ADR 0121 made the arms leave a bar square to it, with a pitch that grows from a quarter of itself, but the sampler's spurs and the spur ribbons kept v21's constant-pitch log spiral, so a spur sprang from its arm at the wrong angle. ADR 0117's bar dust lanes sat at 0.05–0.12 of the bar length off its axis, inside the bar's dense stars (σ = 0.1 of its length across), and were hatches of ink on ink, lost in the bar.

## Decision

With `barEnds` (barred galaxies only):

- A spur's advance in angle is `barWinding(p_s, ln R/r0) − barWinding(p_s, ln R0/r0)` for its own pitch `p_s`, the closed form the arms use. `barWinding` is shared by the CPU sampler (`kernels/stipple.ts`), `stipple.wgsl` (`bar_winding`) and the ribbons (`barWindingCpu`), so the sampler and the strokes agree. Past the ramp (ln R of 0.5) a spur winds as v21's does.
- The lanes sit at 0.11–0.21 of the bar length off the axis (1–2σ, the bar's edge); their cull points are twice as dense (every 0.015 of the bar) so the cull is a continuous run, while the hatches stay at v21's spacing and are longer (11–20).
- The bar's stars carry the lane cull flag, so the lanes thin the bar there: the dust reads as a gap in the bar's flank. Flag bit and cull are the disc's existing ones.

## Amended: the lane carves the stars

The cull flag alone was not enough: it thins by the disc's lane probability, the bulge and the disc fill the band behind it, and the render stayed saturated. With `barEnds` on a barred galaxy the sampler itself now drops a bulge, bar or disc sample that lies in the plane (|z| < 0.15 of the bar's length) in a band along either lane, with probability `0.97·exp(−d²/2w²)` where d is the distance from the lane's own line (`y = −s·bl·(0.11 + 0.1u²)`, u = |x|/bl in 0.1–0.92) and w = 0.035 of the bar's length. The closed form is the lane's, in the sampler's own frame, in `kernels/stipple.ts` and `stipple.wgsl`; the draw happens only inside the band, so a flag at 0 and every sample outside it are unchanged.

Measured on the CPU sampler (`tests/unit/bar-lane-carve.test.ts`), star density in the lane band over the mean of its two flanking bands of equal width, 0.2–0.8 of the bar's length, seeds 3, 7, 11: 1.07, 0.98, 0.86 without the carve and 0.25, 0.19, 0.13 with it (target 0.5).

## Amended again: the lane is a gap, with its hatches on the gap's edge

The carve left the lane at the bar's edge (0.11–0.21 of its length), where the dense bar simply ends, so a gap there read as the bar's boundary, and the lane's own hatches (dark pen lines laid on the lane) filled what the carve emptied. Measured by turning the hatches off, the rendered ink on the lane fell from the flanks' to 0.66 of them; with them on the lane it was 1.0. So:

- The lane moves inside the bar, to `y = −s·bl·(0.07 + 0.08u²)` (0.07–0.15 of the bar's length), in `lanes.ts` (`yAt`), `kernels/stipple.ts` and `stipple.wgsl`.
- The carve has a flat core: probability 0.97 out to 0.09 of the bar's length each side of the lane, then a Gaussian shoulder of 0.03, out to 0.18. It applies to the bulge, the halo, the bar and the disc, and in the bulge and halo to |z| < 0.45 of the bar's length (their stars lie above the plane and project onto the lane when seen at an angle).
- The bulge and the halo carry the lane cull flag, so the plate-space cull around the lane points thins them too; with `barEnds` on a barred galaxy the cull's radius is 3 px wider (`laneR`), which the foreshortened lane needs.
- The bar's hatches lie 0.1 of the bar's length outward of the lane (`lanes.ts`): ink along the gap's edge, not in it. The lane's cull points stay on the lane.
- Edge-on (past 74°) `dustLanes` builds no bar lane; the midplane's own three rows of hatches are the lane, a dark band across the disc, and the carve (in the galaxy's plane, which edge-on is that band) leaves them on a thinned bar. `tests/unit/bar-lane-view.test.ts` checks both.

Measured on headless CPU renders (the page's `barEnds` galaxy, seeds 3, 7, 11 at 25° and 60°): mean ink in a 5 × 5 px window along the lane over the mean of two flanks, 0.12–0.2 of the bar's length each side (inner, 225 of 255 ink, and outer, about 155): at 25° 0.61, 0.60, 0.48; at 60° 0.71, 0.85, 0.63; the same measure was 1.04 for seed 7 at 25° before. Star density in the lane band over the flanks (`bar-lane-carve.test.ts`, per unit width): below 0.5.

## Not done

The target of 0.6 is met at 25° for seeds 7 and 11 and at 0.61 for seed 3, but not at 60°: the lane is foreshortened by the inclination to about half its width there, while a star's dot is as wide as before, so the slit is a few pixels wide however wide the carve. A wider carve thins the flanks as much. A reddened flank on the colour plate is not done.
