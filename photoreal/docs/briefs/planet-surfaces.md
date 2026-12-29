# planet-surfaces: land, ice, lava and oceans

Read `COMMON.md`. The renderer has no hard surfaces today, so say exactly what smallest addition lets a solid body share the one octree, the one march and the same light, shadows and camera. Compare ray-marched height or distance fields, mesh or patch LOD, and hybrids by quality, cost, memory and portability, then recommend one.

Cover:
- **Terrain:** craters by age and gravity, plates, mountains, volcanoes, rifts, rivers and erosion without simulation, dunes, canyons, ice shells with cracks, lava worlds, small irregular bodies. Relief limits from gravity and strength. Detail from planet scale to centimetres, keyed by cell.
- **Materials:** measured reflectance spectra for rock, regolith, soil, ice, snow, sand, vegetation; opposition surge; roughness that stays right when filtered with distance.
- **Oceans:** wave spectra by wind and gravity, whitecaps, glint filtered with distance, water colour and depth, shorelines, sea ice, other liquids such as methane and lava.
- **Night side and heat:** thermal glow, lava, city-free night light, moonlight, planetshine, and thermal infrared.
- **Light:** sun and sky light on terrain, long shadows, terminator, joining to the atmosphere job.
- **Climate map:** temperature and moisture setting ice, seas, deserts and colour, consistent with clouds.
- **Precision:** walking on a surface inside a galaxy, using the nested frames.

Reference implementation: one planet generator (Earth-like, Mars-like, Moon-like, icy moon, lava world, ocean world), drawn from globe to near ground, plus an ocean with filtered glint. Check crater counts, height statistics, slope statistics and albedos against real bodies.
