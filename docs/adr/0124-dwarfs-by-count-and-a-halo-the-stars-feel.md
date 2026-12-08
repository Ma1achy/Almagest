# 0124. Dwarfs by count, and a halo the stars feel

Status: Proposed

## Context

ADR 0116 weighted tidal dwarfs to the tail tips by a per-star probability, so a tail had one to three only on average. ADR 0119 made the live halo answer the pass, but the test stars (the thousands that are drawn) still felt a rigid halo riding the core, and the halo's 140 or so independent particles made the second pass scatter from seed to seed.

## Decision

All behind `orbitAuto` (0 in the core), with no new flag.

- **Dwarfs by count.** `dwarfIds` (src/model/merger.ts) names eight seed stars per disc galaxy: the outermost star within 0.39 rad of eight aims in the disc plane (the direction of the other galaxy, the opposite one, a quarter turn each way, then the eighths between), out past 0.6 of the disc's extent. They go to both kernels in the `MView` uniform (`dw0`…`dw15`, `0xffffffff` for none). A star is a dwarf when it is a seed that is in a tail and fewer than three seeds before it (in the order the model names them) are in the tail too, so a tail has at most three. The kernels look the earlier seeds' positions up in the stars' current positions, which both already hold; only the eight seeds do the lookup. The random 0.2 and the tip weighting of ADR 0116 are gone under `orbitAuto`.
- **A halo the stars feel.** The live system's track records, at each kick, the share of each galaxy's halo particles still within the disc extent of its core, relative to the start (`LiveSystem.haloBound`). It rides in the w of the core table entry that the kernels already read, and scales the pull of the rigid halo of the test stars in `accel` (merger.wgsl and kernels/merger.ts). It is 1 everywhere without the live halo, so goldens and the flag-0 output do not move.
- **A quieter halo.** The halo particles come in antipodal pairs with radii stratified over the pairs, so each starts with no net momentum or dipole and M(<r) has none of the Poisson noise of independent draws.
- **The rotation curve** of the live system was measured, not changed: from two disc scale lengths out the mean tracer speed stays within 10% of its peak (1.07 → 1.00 for a 1:1 galaxy, 0.82 → 0.76 for a 1:2), tests/unit/live-curve.test.ts.

## Measured

- Dwarfs per tail (the stars past 1.15 core radii of a disc galaxy, six presets, three seeds, three moments, 68 tails of 100 stars or more, run through the CPU kernel): 0 in 0, 1 in 7, 2 in 12, 3 in 49. With three seeds per galaxy (the first version) a tail had none in 18% of 56. The tails of 100 stars or fewer, such as a large host's in a minor merger, are not counted and can still have none (tests/unit/dwarfs-tail.test.ts).
- What the test stars' rigid halo leaves out (tests/unit/halo-pull.test.ts): on the live tracers after a pass the halo's particles pull differently from the share-scaled rigid halo by 5–9% of the tracer's total acceleration (against 6–20% for a rigid halo that never answers). That is the error of carrying the strength and not the offset or the shape; it is under the 12% the test gates, and carrying the offset would need a second core-table vec4 per galaxy and per snapshot in both engines for a gain inside the particle noise (about 100 halo particles).
- A satellite's halo (tests/unit/halo-sat.test.ts): after a first pass the share of a satellite's halo still within its disc extent rises with the pericentre (0.44 to 1.00 for a mass ratio of 0.1 over pericentres 0.5, 1.5 and 2.7 of the host's units), is above 0.85 when the tidal radius (pericentre × (q/3)^(1/3)) is at least 0.9 of the satellite's extent, and above 0.8 for distant passes. A deep plunge strips about half of it, as in the standard picture of a subhalo losing its outer halo at the first pericentre and most of it over several; the 3–10% above is after the repeated passes of a sinking minor merger, not the first. The share is not floored.
- Seed-to-seed scatter of the Mice's core separation (ten particle seeds, the same galaxies and orbit): standard deviation 0.22 → 0.07 at a quarter of the way, 0.20 → 0.17 halfway, and 0.73 → 0.80 and 0.59 → 0.41 on the second pass, which stays chaotic.
- The halo share: a minor merger's satellite keeps 3–10% of the halo inside its disc after the first pass, a 1:1 galaxy 55–90%.

## Not done

The test stars feel the halo's strength, not its particles: the halo's offset from its core and its shape are not carried (the error is measured above). The halo starts spherical and unrotated.
