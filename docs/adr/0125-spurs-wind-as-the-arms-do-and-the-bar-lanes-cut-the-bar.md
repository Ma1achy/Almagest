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

## Not done

The rendered gap is modest: in headless CPU renders of seeds 3, 7, 11 at 25° and 60° the pixels that changed (460–1150 of about 640k) fall in ink from 0.68 to 0.53 on average, and total ink falls by under 0.2%. The bar's hatches and the bulge's ink around it fill much of the gap back in; a clearly dark lane would need a colour-plate treatment (a reddened, dimmer flank). A bar seen edge-on (above 74°) has no lane hatches but is carved all the same.
