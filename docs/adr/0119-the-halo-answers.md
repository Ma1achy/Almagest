# 0119. The halo answers

Status: Proposed

## Context

ADR 0096 and 0111 give each galaxy a dark halo that is rigid: it rides its core and pulls the tracers, so a pass cannot strip it and it leaves no wake. Dynamical friction, the main way a real merger loses orbital energy, is exactly that wake, and the tails of a real merger are partly halo-fed.

## Decision

With `orbitAuto` and `nbody` the live system (ADR 0099) replaces the rigid halo with `nh` halo particles per galaxy: an isothermal sphere (M(<r) ∝ r, σ² = v²/2 per component) out to twice the disc's extent, total mass v²·R per unit mass, softened at the halo's core radius. They pull and are pulled by everything, by direct summation like the tracers, so a pass strips them and their wake drags the cores. The particle budget is split 65% disc tracers, 35% halo, so the pair cost is unchanged. The cores' track, which both engines read, carries the effect, so no shader changes; with `orbitAuto` at 0, or `nbody` at 0, nothing changes (the particle arrays are v21's, bit for bit).

## Consequences

The test stars' own halo in the kernels (`merger.ts`, `merger.wgsl`) stays rigid and rides the core: it pulls the visible stars as before, while the live one shapes the orbit. A halo with ~35% of ~200 particles is noisy; the orbit differs seed to seed more than a smooth halo would.

## Not done

The stars do not feel the live halo's stripped particles, and the halo is spherical and starts unrotated.
