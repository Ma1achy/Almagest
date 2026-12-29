# compact-objects: neutron stars, pulsars, magnetars, black holes

Read `COMMON.md`, then `../objects/black-holes.md` and `../objects/lensing.md` (much is done; extend it, do not repeat it), then `photoreal/src/photometric/physics/lensing/`.

Cover:
- **Neutron stars:** cooling surface and spectrum, hot polar caps, atmosphere, light bending at the surface (more than half the star visible), gravitational redshift, spin.
- **Pulsars and magnetars:** dipole field, beams by band, pulse profiles, slowing down, millisecond pulsars, bursts, bow shocks. Show them at true speed without flicker faults: say how exposure averages a 30 ms period.
- **Stellar black holes:** X-ray binaries, companion star and stream, thin, slim and hot discs, states, jets. Isolated black holes seen only by lensing.
- **Supermassive black holes:** Sgr A* and M87-like discs, quasars, tori, broad and narrow line regions, jets from horizon to lobes, how the active galaxy's light ties to the existing galaxy model.
- **Primordial black holes:** hypothetical; Hawking temperature, luminosity and spectrum against mass, allowed mass windows, what a camera could see. Label it as hypothetical everywhere.
- **White dwarf binaries:** cataclysmic variables, novae.
- **Mergers:** kilonovae, tidal disruption, gamma-ray bursts, as functions of time.
- **Counts and placement** for each from the galaxy's star formation history.
- **Curved rays in the engine:** exactly how a bent ray enters the one march and the distant sky, how many steps, when the bending can be dropped, and how several lenses combine.

Reference implementation: Schwarzschild and Kerr rays with a thin disc including Doppler and redshift; a neutron star with hot spots and bending; a pulse profile. Test photon ring, shadow size, innermost orbit and deflection against exact values.
