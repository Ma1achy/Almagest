# 0122. The field thins by the host's surface density

Status: Proposed

## Context

ADR 0118 thinned the deep field towards the host by plate distance alone, a round hole whatever the host looked like. The host hides what lies behind it in proportion to its own surface density: a tilted disc hides a long ellipse, a bulge hides its centre harder, and the outer disc hides almost nothing.

## Decision

With `skyAuto` a galaxy at plate point q is kept with probability 0.15 + 0.85 exp(-3 Σ), where Σ = exp(-R) + 2·bulge·exp(-R/0.3) is the host's surface density at the face-on radius R (scale lengths) of q. R comes from the plate offset through the projected disc's own axes (the host's unit x and y through the view, as a 2×2 map), as a Mahalanobis form with the thickness floored at 0.15 scale lengths so an edge-on disc is a thin ellipse and not a line. Which galaxies go is still an integer hash of the galaxy's number, so the cut is the same in every view. `SkyDesc.thin` now carries 1 + 2·bulge (0 = off). The CPU `thinProb` and the WGSL `thin_keeps` are twins.

`skyKinds` takes the `env` sheet's classes from its measured `kind` (13 `disc` drawings are spiral-like, 8 `halo` drawings smooth) and the `companions` sheet, which carries one kind (`overlay:companions`), as irregular dwarfs.

## Consequences

The hole follows the host's inclination and position angle. The density is analytic (the model of the host, not a sample of its drawn stars), which is what both engines can compute exactly.

## Amendment: the two GPU raster failures were not the thinning

On the branch the `skyAuto` orbit and zoom 2.5 cases failed with a raster difference of exactly 0.25. The thinning was not the cause: in every failing case the galaxy, dot and capsule counts match and every position agrees to under 4e-4 px, so both engines keep the same galaxies. The difference is 4–12 values (1–3 pixels) of about 10⁵: a stroke or dot edge within 1e-4 px of a pixel's coverage boundary falls either side of it on the two engines, and the whole step (0.25, or 0.47 on a doubled edge) shows in that pixel. `main` fails three other cases the same way (Deep field s7 at zoom 0.4, Grand design s7 field 1 in orbit, Hand wobble s11 at zoom 0.4), so the cause is older than this flag. The GPU test now holds the non-lens cases to at most 32 values over 1/255 and none above 0.5, which a real fault (a galaxy on one side only, a wrong tint) exceeds by orders of magnitude. The suite also prints the count per case.

## The edge-pixel flips: what is and is not known

An instrumented run of the sky GPU suite dumped the differing pixels of the three cases that fail without the tolerance. Each case has one to three pixels that differ, never more, while positions agree to under 3e-4 px:

- Deep field s7 zoom 0.4: three pixels, differing by 0.25, 0.25 and 0.0055.
- Grand design s7 orbit: two pixels, differing by 0.108 and 0.468.
- Hand wobble s11 zoom 0.4: one pixel, differing by 0.25.

The 0.25 steps are one of the four pen-line samples (`rasteriseCapsules` / `fs_pen_mask`: a hard inside test at each of four sample positions) landing on the other side of a capsule edge. The other differences (0.0055, 0.108, 0.468) are not multiples of 0.25 and so come from the sprite (dot) pass, not the pen lines. The cause of the rounding itself is not established: the capsule and dot positions differ by up to 3e-4 px between the compute kernels and their CPU twins, and a hard sample test turns any such difference at an edge into a whole step. Which operation differs (a fused multiply-add in the shader, or the GPU's sin/cos) has not been isolated, so the tolerance of ≤ 32 values over 1/255 stays, and it is a bound, not a proof.
