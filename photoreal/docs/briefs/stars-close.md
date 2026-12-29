# stars-close: stars you can fly up to

Read `COMMON.md`. The renderer draws stars only as points today. Find how their spectra are made (`photoreal/src/photometric/`) and join onto that light exactly.

Cover:
- **Surface:** limb darkening by band, granulation and supergranulation scaling with gravity and temperature, spots, faculae, activity cycles, differential rotation, gravity darkening and oblateness of fast rotators.
- **Above the surface:** chromosphere, spicules, prominences, loops, corona, flares, mass ejections, winds, by band.
- **Kinds:** M dwarfs, Sun-like, A to O, Wolf-Rayet, red giants with huge convection cells, supergiants, AGB stars with dust shells, luminous blue variables, white dwarfs, brown dwarfs with clouds, protostars, metal-poor stars.
- **Changing stars:** Cepheids, RR Lyrae, Miras, eclipsing and contact binaries, tidal shape, mass transfer.
- **Systems:** multiplicity, orbits, clusters seen from inside.
- **Exposure:** how a star surface, its corona and the sky behind sit in one physical camera; glare from the existing telescope model.
- **Size change on approach:** point to disc to surface, conserving light at each step, with no pop.
- **Magnetic field:** a cheap procedural field that shapes spots, loops, prominences and the wind together, with zero divergence, evaluated at any time from the seed.

Reference implementation: one star generator taking mass, age, metallicity, rotation and seed, giving surface and corona in several bands, for at least seven kinds of star. Test the integrated light against the point star's spectrum.
