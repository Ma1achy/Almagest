# 0122. The field thins by the host's surface density

Status: Proposed

## Context

ADR 0118 thinned the deep field towards the host by plate distance alone, a round hole whatever the host looked like. The host hides what lies behind it in proportion to its own surface density: a tilted disc hides a long ellipse, a bulge hides its centre harder, and the outer disc hides almost nothing.

## Decision

With `skyAuto` a galaxy at plate point q is kept with probability 0.15 + 0.85 exp(-3 Σ), where Σ = exp(-R) + 2·bulge·exp(-R/0.3) is the host's surface density at the face-on radius R (scale lengths) of q. R comes from the plate offset through the projected disc's own axes (the host's unit x and y through the view, as a 2×2 map), as a Mahalanobis form with the thickness floored at 0.15 scale lengths so an edge-on disc is a thin ellipse and not a line. Which galaxies go is still an integer hash of the galaxy's number, so the cut is the same in every view. `SkyDesc.thin` now carries 1 + 2·bulge (0 = off). The CPU `thinProb` and the WGSL `thin_keeps` are twins.

`skyKinds` takes the `env` sheet's classes from its measured `kind` (13 `disc` drawings are spiral-like, 8 `halo` drawings smooth) and the `companions` sheet, which carries one kind (`overlay:companions`), as irregular dwarfs.

## Consequences

The hole follows the host's inclination and position angle. The density is analytic (the model of the host, not a sample of its drawn stars), which is what both engines can compute exactly.
