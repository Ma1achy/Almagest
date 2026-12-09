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

- The lane's flank is reddened on the colour plate: a plain dot that survives within three widths of the gap (0.09 to 0.18 of the bar's length from the lane) takes tint 1 or 2 (dust-reddened or red-orange) whatever its population, in `kernels/stipple.ts` and `stipple.wgsl`. A drawn star or a knot keeps its own ink; tint draws no random number, so flag 0 and the other samples are unchanged. `tests/unit/bar-lane-red.test.ts` checks it (over 0.75 of the plain dots in the shoulder, under 0.25 away from it).
- The plate cull follows the camera: the sampler's gap is carved in the galaxy's plane, so it narrows as cos(incl) in the plate. `cullsUniform` (`ribbons.ts`) grows the lane radius by 4 · (1 − cos(incl)) px at zoom 1 (about 2 px at 60°) and raises the cull's share from 0.7 to 0.95 for a barred galaxy with `barEnds`, below 74° (`barLaneExtra`, `BAR_LANE_P`). It lives in the view-tier uniform, not in `laneR`, because the model tier builds the ribbons at the bucket's inclination, not the camera's: a first attempt in `lanes.ts` had no effect on the page. Nothing changes in the kernels, since both engines read the same uniform.

Measured again, same setup: at 25° 0.62, 0.58, 0.45 (seeds 3, 7, 11); at 60° 0.72, 0.85, 0.60. A larger radius or a wider carve thins the flanks as much as the lane, so the ratio hardly moves.

## Not done

At 60° the lane over flanks ink is 0.60 for seed 11 but 0.72 and 0.85 for seeds 3 and 7, so the target of 0.7 is met for one of three. For seed 7 the ink that fills the slit is mostly line-work (the ring's and the arms' strokes cross the bar there): with `lineWorld` and `lines` off the same measure is 0.77 against 0.89. The carve works in the galaxy's plane, so the bulge's stars above it project into the slit at a tilt however wide the carve is. Removing that needs the line-work culled along the lane in the plate, which is not done.

## Amended: the bar stays dense, the lane is a thin slit

Looking at the page in a real browser showed the carve above hollowed the bar: with a flat core of 0.09 of the bar's length each side, a probability of 0.97, the bulge dropped to |z| < 0.45 and a plate cull 3 px wider, the bar read as a few hatch strokes round an empty ring, not as a dense structure of stars. The bar's density wins over the lane's contrast, so the carve is now a slit:

- Only the bar and the disc (components 2 and 4) are carved, never the bulge or the halo, and only in the plane (|z| < 0.15 of the bar's length), in `kernels/stipple.ts` and `stipple.wgsl`.
- The flat core is 0.015 of the bar's length each side, the Gaussian shoulder 0.008, and the drop probability is at most 0.6, so the slit is about 0.03 of the bar's length wide and never empty.
- The bulge and the halo no longer carry the lane cull flag; the plate cull around the lane points has the disc's own radius (`laneR` back to `3.5 + 3·dustScribble`), its share is 0.6 (`BAR_LANE_P`), and the tilt growth is 2 · (1 − cos(incl)) px (`BAR_LANE_TILT_R`).
- The reddened flank is the stars within 0.1 of the bar's length of the lane (they are seen through its dust), not only the shoulder, which is now too narrow to hold stars.
- A cull of the line-work (ring, arm strokes) along the lane was tried, in the ribbons kernel, and dropped: it moved the 60° ratio by 0.05 at best and is not worth a larger `Rib` uniform.

Measured on the CPU sampler (`tests/unit/bar-density.test.ts`, seeds 3, 7, 11, the bar's footprint over the disc annulus beside it): 15.0, 13.9 and 12.9 times as dense, against 19.2, 19.7 and 19.5 without `barEnds` (the annulus holds more stars with the flag on, which I did not trace), and the bar's own density with the flag is 0.98, 0.97 and 0.98 of its density without it. The lane band holds under 0.55 of the stars it holds without the flag, and the bands beside it over 0.8 (`bar-lane-carve.test.ts`).

Not done: the slit does not read as a gap in the headless render. The bar's ink is saturated, so the rendered ink on the lane over its flanks is 1.0 (0.90–1.05 over seeds 3, 7, 11 at 25° and 60°). A dark, clearly visible lane in a bar this dense needs a drop probability above the 0.6 cap or a treatment on the colour plate.
