# 0124. Dwarfs by count, and a halo the stars feel

Status: Proposed

## Context

ADR 0116 weighted tidal dwarfs to the tail tips by a per-star probability, so a tail had one to three only on average. ADR 0119 made the live halo answer the pass, but the test stars (the thousands that are drawn) still felt a rigid halo riding the core, and the halo's 140 or so independent particles made the second pass scatter from seed to seed.

## Decision

All behind `orbitAuto` (0 in the core), with no new flag.

- **Dwarfs by count.** `dwarfIds` (src/model/merger.ts) names three stars per disc galaxy: the outermost star within 0.6 rad of three aims in the disc plane (the direction of the other galaxy, the opposite one, and a quarter turn), out past 0.6 of the disc's extent. They go to both kernels in the `MView` uniform (`dw0`…`dw5`, `0xffffffff` for none). A star is a dwarf when it is one of them and is in a tail, so a tail has at most three. The random 0.2 and the tip weighting of ADR 0116 are gone under `orbitAuto`.
- **A halo the stars feel.** The live system's track records, at each kick, the share of each galaxy's halo particles still within the disc extent of its core, relative to the start (`LiveSystem.haloBound`). It rides in the w of the core table entry that the kernels already read, and scales the pull of the rigid halo of the test stars in `accel` (merger.wgsl and kernels/merger.ts). It is 1 everywhere without the live halo, so goldens and the flag-0 output do not move.
- **A quieter halo.** The halo particles come in antipodal pairs with radii stratified over the pairs, so each starts with no net momentum or dipole and M(<r) has none of the Poisson noise of independent draws.
- **The rotation curve** of the live system was measured, not changed: from two disc scale lengths out the mean tracer speed stays within 10% of its peak (1.07 → 1.00 for a 1:1 galaxy, 0.82 → 0.76 for a 1:2), tests/unit/live-curve.test.ts.

## Measured

- Dwarfs per tail (the stars past 1.15 core radii of a galaxy, five presets, three seeds, three moments, 56 tails of 100 stars or more): 0 in 10, 1 in 19, 2 in 18, 3 in 9. Never more than three by construction; a tail with none is 18% of them. The tails of 100 stars or fewer, such as a large host's in a minor merger, usually have none.
- Seed-to-seed scatter of the Mice's core separation (ten particle seeds, the same galaxies and orbit): standard deviation 0.22 → 0.07 at a quarter of the way, 0.20 → 0.17 halfway, and 0.73 → 0.80 and 0.59 → 0.41 on the second pass, which stays chaotic.
- The halo share: a minor merger's satellite keeps 3–10% of the halo inside its disc after the first pass, a 1:1 galaxy 55–90%.

## Not done

The test stars feel the halo's strength, not its particles: the halo's offset from its core (0.3–0.5 of the disc extent, much of it noise at 140 particles) and its shape are not carried. The halo starts spherical and unrotated.
