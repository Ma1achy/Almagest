# 123. Natural shells

Date: 2026-12-08

## Status

Proposed. Amends ADR 0003 and 0009's satellite start, and completes ADR 0112's `dynAuto` for shells.

## Context

A first attempt at a "growing ladder of shells" widened the satellite's start radii and found no ladder: the outer edge stayed near 3.9. Measuring what sets the radii explains it. A star released at its apocentre R makes t/T(R) radial wraps by time t (T the period, about proportional to R here), and the stars of a given R sit at their turning point when that is a half-integer, k + ½. So the shells stand at R_k ∝ 1/(k + ½), 3.86, 3.17, 2.68, 2.32 … at `shellTime` 70: a ladder already, geometric and interleaved between the two sides, whatever the spread. The spread of start radii (the satellite's energies) only sets which rungs are filled, and v21's Gaussian 3 ± 0.5 fills about six, none inside 2.3 and none beyond the 3σ edge near 3.9. Shell contrast, on the other hand, comes from the stars per unit radius, so a wider spread dilutes every rung. The infall axis is also an absolute angle (30°), unrelated to the host, where a radial minor merger's shells lie along the host's major axis.

## Decision

With `dynAuto` ("Natural shells, streams and jets", 0 in the core, 1 on the page):

- The satellite gets an envelope: 30% of its stars (`SHELL_AUTO_ENVELOPE`) start on `3 + 1.5 tanh(g / 1.5)`, a bell of σ 1 held inside 1.5–4.5 (one extra draw per star, index 14 to choose and Gaussian index 12 for the radius), and the rest start as v21's 3 ± 0.5, so the core keeps its crisp shells while the envelope fills rungs beyond v21's edge near 3.5. This is in `init` of `kernels/shells.ts` and `init_shell` of `shells.wgsl`; the velocities are v21's. The flag rides in the `SSim` uniform's old `pad0` word (`spread`; `auto` is reserved in WGSL), so the layout is unchanged.
  Tried and dropped: stars uniform on 1.2–4.5, and a single wide bell (σ 0.65, 0.8). Both fill more rungs on paper but spread the satellite so thinly that each shell loses its contrast, and the rendered shells were worse than v21's.
- The infall axis lies along the host's major axis, with `shellAxis` read as an offset from its default of 30°: in the scene (`shellAuto`) the camera already turns the disc by `pa`, so the axis is `shellAxis − 30`; in v21's flat image, which does not follow `pa`, it is `shellAxis − 30 + pa`. `shellParamsOf` is the one place this is computed, so the arcs, the dots and the rims all agree.
- The model key gains `auto`, so a cached run of v21's start is not reused.

## Consequences

- The core is v21's: with the flag at 0 the parameters, key, start and axis are unchanged (`tests/unit/shells-natural.test.ts`).
- The detection still reports the three biggest drops per side, so the drawn arcs are the outer rungs; the inner rungs are shown by the stars themselves.
- A preset's `shellAxis` (25 on "Shell galaxy") is, under the flag, 5° off the host's major axis.
- GPU against CPU: cases "natural shells" in `tests/gpu/shells.ts`.

## Not done

A ladder much richer than v21's: with 6,000 stars the inner rungs sit on the satellite's own smooth body and stay faint; the measured gain of the envelope is about 25–30% more stars beyond r = 3.5. A richer ladder wants more stars, not a different spread.


Radial dependence of the shells' brightness (the surface density of each shell falls as the wraps pile up), and detection of more than three arcs per side, which would need the arcs buffer widened on both engines.
