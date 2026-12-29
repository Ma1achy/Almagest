# planet-atmospheres: air, clouds and weather

Read `COMMON.md`.

Cover:
- **Clear air:** Rayleigh, Mie and ozone-like absorption for any composition, star spectrum, pressure and gravity; multiple scattering; twilight, aerial view, refraction, green flash; the ring of light in transit. Compare known methods (Bruneton and Neyret, Hillaire, and newer) on accuracy, memory and cost, and choose one that fits our march.
- **Clouds:** types and heights, water, ice, ammonia, methane, sulphuric acid, dust, silicate and iron; light transport inside them; shapes from kilometres to metres.
- **Weather:** circulation bands from rotation, heating and size, jet streams, cyclones and hurricanes, fronts, thunderstorms and anvils, lightning, rain, snow, dust storms, fog. It must be a function of place, time and seed, with moving clouds that do not shear apart or loop visibly.
- **Giant planets:** belts, zones, vortices, polar hexagons, hazes, methane colour, hot Jupiters, brown dwarfs, night-side glow.
- **Other air:** Venus, Mars, Titan, thin exospheres, escaping atmospheres.
- **Aurorae and airglow:** from field, star wind and composition, with real lines.
- **Approach:** dot, crescent, globe, from orbit, inside the clouds, from the ground, keeping light conserved.

Reference implementation: a spectral multiple-scattering atmosphere as truth, a cheap version beside it with the error shown, and one generated cloud field for an Earth-like world and one for a gas giant. Check against known sky colours, brightness and albedos.
