# 111. A bound merger, a flat rotation curve and warm discs

Date: 2026-12-08

## Status

Proposed.

## Context

An audit of the mergers against real encounters found:

- The default encounter is parabolic with no friction (`mEcc` 1, `mFriction` 0), so the pair flies past after one pericentre and never returns. Real encounters are bound and merge in 0.5–3 Gyr, after a second pass.
- The friction (`0.35 · mFriction · e^(−d/1.5)` on the relative velocity) does not depend on the satellite's mass, so a 1:7 minor merger sinks as fast as a 1:1. Chandrasekhar's drag goes as the satellite's mass, so a minor merger sinks several times more slowly.
- The test stars' circular speed (a point mass plus the halo of ADR 0096, which claims a flat curve) falls 42% from its peak to three units: a point mass's `M/r` dominates, and the halo adds a constant on top of it.
- The stars start on exactly circular orbits with no dispersion (Q = 0); real discs have σ_R of 0.2–0.3 of the circular speed.

## Decision

With `orbitAuto` ("Bound orbit with mass-aware friction", 0 in the core, 1 on the page):

- The encounter starts at 0.85 of the parabolic speed (`ORBIT_BOUND`), times `mEcc`, so it is bound and returns.
- The friction is at least 0.3 (`ORBIT_FRICTION`) and scales as `q (1 + q) / 0.96` with the mass ratio (`frictionOf`): 2.1 for q = 1, 0.17 for q = 0.14.
- The test stars' galaxies have a spread baryonic mass (a Plummer softening of 0.55 √M instead of 0.22) and a stronger halo (0.6, `MERGER_HALO_FLAT`), so the circular speed is flat within 10% from 0.64 to 3 units. The cores' track keeps its point masses.
- Disc stars get a velocity scatter of 0.2 of the circular speed radially and 0.14 tangentially (`MERGER_WARM`; the tangential is 0.7 of the radial, as epicyclic motion has it). The `MGal` uniform gains a `w` vec4 for it (`warm`), in both engines.

The flag is in the merger's cache key.

## Consequences

- The core is v21's: every field is 0 or absent without the flag.
- With the flag the Mice's separation at the end of a 12-unit horizon is under half of v21's (`tests/unit/orbit-auto.test.ts`).
- With `nbody` the live tracers use the flat halo but keep the core softening of v21; their rotation curve is not re-tuned.
- Not done: Chandrasekhar's dependence on speed and the halo's extent in the friction (only the mass dependence is); tidal dwarfs in 1–3 per tail at the tips (the sprite kernels decide each star independently, so a per-tail count needs a global ranking in both engines); a live halo for the live N-body's cores.
- The live N-body now has an energy test (`tests/unit/live-nbody.test.ts`): without halos or friction the total energy of a pair drifts under 2% through a pericentre.
