# discs-systems: protoplanetary discs and whole planetary systems

Read `COMMON.md`, then `../objects/star-planet-formation.md`, which holds the rules and a recommended model. Build on it. Jets, globules and evaporating discs in nebulae belong to another job (`cloud/pillars`).

Cover:
- **Discs:** rings, gaps, spirals, arcs, warps, shadows, cavities, edge-on lanes, scattered light, thermal light, line emission, small and large grains, envelopes, young-star outbursts. Discs round binaries; moon-forming discs.
- **Debris discs:** belts, warps, clumps, zodiacal dust.
- **System generator:** from star mass, metallicity, age and seed: planets with masses, radii, densities, compositions, temperatures, orbits, spins, tilts, moons and rings, matching known exoplanet statistics, their correlations and the radius valley, with orbital stability. Our Solar System must be a plausible draw. This record is what the planet jobs will consume, so define its fields, units and seed layout carefully in the document.
- **Time:** the same system at 0.1, 1, 10, 100 and 5,000 million years.
- **Orbits:** positions at any time in closed form, precision near a body, resonances, eclipses and transits.

Reference implementation: the system generator with statistical tests against published occurrence rates, and a disc renderer with scattering and thermal emission, shown face-on, inclined and edge-on in visible, near-infrared and millimetre light.
