# 0116. Friction by speed, and dwarfs at the tips

Status: Proposed

## Context

ADR 0111 made a merger bound and gave the drag a mass dependence, but the drag was still speed-free (v21's `exp(-d/1.5)` on the relative velocity). Chandrasekhar's drag falls as 1/(v² + v0²): a fast pass is barely braked, a slow, sunk satellite a lot. Tidal dwarf galaxies form in the tail tips; v21's clumps, and ADR 0093's 20% dwarf share, lay anywhere along a tail.

## Decision

With `orbitAuto` (no new flag):

- the cores' drag, in `coreTrackOf` and in the live system, is multiplied by `2 v0² / (v² + v0²)` with `v0² = 0.4 (1 + q)` (`FRICTION_V0SQ`), which is 1 at the speed of a circular orbit near 2.5 units and falls as 1/v² above it;
- the live system's baryons are spread as the test stars' are (Plummer scale 0.55 √M), so its rotation curve is flat as well;
- the tail clump's dwarf probability is `0.02 + 0.5 · smoothstep(0, 2.8, d/R − 1.15)` in place of a flat 0.2, so dwarfs gather at the tips. The flag reaches the sprite kernels as `mauto = 2` (1 is `mergeAuto` alone), so the uniform layout does not change.

With the flag at 0 nothing changes.

## Not done

A responsive halo (halo particles that the tides can strip and that take the friction themselves): the halo stays rigid, riding its core, with the reaction on the core.
