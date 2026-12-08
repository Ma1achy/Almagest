# 0125. Spurs wind as the arms do, and the bar's lanes cut the bar

Status: Proposed

## Context

ADR 0121 made the arms leave a bar square to it, with a pitch that grows from a quarter of itself, but the sampler's spurs and the spur ribbons kept v21's constant-pitch log spiral, so a spur sprang from its arm at the wrong angle. ADR 0117's bar dust lanes sat at 0.05–0.12 of the bar length off its axis, inside the bar's dense stars (σ = 0.1 of its length across), and were hatches of ink on ink, lost in the bar.

## Decision

With `barEnds` (barred galaxies only):

- A spur's advance in angle is `barWinding(p_s, ln R/r0) − barWinding(p_s, ln R0/r0)` for its own pitch `p_s`, the closed form the arms use. `barWinding` is shared by the CPU sampler (`kernels/stipple.ts`), `stipple.wgsl` (`bar_winding`) and the ribbons (`barWindingCpu`), so the sampler and the strokes agree. Past the ramp (ln R of 0.5) a spur winds as v21's does.
- The lanes sit at 0.11–0.21 of the bar length off the axis (1–2σ, the bar's edge); their cull points are twice as dense (every 0.015 of the bar) so the cull is a continuous run, while the hatches stay at v21's spacing and are longer (11–20).
- The bar's stars carry the lane cull flag, so the lanes thin the bar there: the dust reads as a gap in the bar's flank. Flag bit and cull are the disc's existing ones.

## Not done

The lanes remain subtle where the bulge's ink saturates the bar's centre; a measured ~300 pixels per render turn lighter on the bar's flanks, none of it clearly a dark lane. A truer treatment (a reddened, dimmer bar flank) would need the colour plate.
