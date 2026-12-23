# Planet speed: planets inside a 60 fps frame

23 Dec 2026. Shaders: `photoreal/src/shaders/photometric/planet/`. Host: `photoreal/src/photometric/planet/`. Tests and tools: `photoreal/tools/objects/planet-speed/`. Pictures: branch `cloud/planet-speed-images`.

**Labels.** READ: full text opened. ABSTRACT: search text attributed to the source itself. SECONDHAND: another source quotes it. DERIVED: our arithmetic. PRIOR: from memory. OURS: a choice of our own. COUNTED: counted by the shader while it drew. **Every outside page was refused by this session's network (names did not resolve), so nothing is READ.** Numbers marked PRIOR or SECONDHAND need one look at the source.

**No time in this document was measured on a graphics card.** The software WebGPU driver gives pictures and counts. `timing.html` is there to measure on real hardware.

## 1. How others do it

Times are scaled to about 4 teraflops by the ratio of teraflops alone (PS4 1.84, GTX 1060 4.4, GTX 1080 8.9, PS5 10.3; PRIOR). That ignores memory speed, and the base M3 has only about 100 GB/s (ABSTRACT, Notebookcheck), so read them as **estimates**, and optimistic ones for passes that mostly read textures. 3024 x 1890 has 2.76 times the pixels of 1080p.

| Layer | Source | Method | Reported | At 4 Tflop, estimate | What we take |
|---|---|---|---|---|---|
| Clouds | Schneider 2015, Horizon Zero Dawn | 2D weather, 3D noise, one pixel in 16 a frame with reprojection | under 2 ms on PS4 (ABSTRACT) | 0.9 ms at 1080p, 2.5 ms at our size if not capped | 1 in 16, reprojected |
| | Schneider 2022, Nubis Evolved | 2D data opened into 3D density at draw time | about 2 ms (ABSTRACT) | 5 ms if PS5 | columns, not voxels |
| | Same, slide on steps | parallel base, march work, hidden pixels left out | 60 to 22 to 3.3 to 1.2 ms (ABSTRACT) | - | order of the work: skip first |
| | Schneider 2023, Nubis Cubed | voxel clouds; light summed ahead into a grid, two near samples | time not found | - | **light volume plus a short near march** |
| | takram three-clouds (WebGL) | cascaded star depth maps, reprojection | 92-95 fps at 4K on an M3 Max, 31 without reprojection (SECONDHAND, `planet-clouds.md`) | - | proof that this family runs on Apple hardware |
| | Unreal volumetric clouds | marched layer, one scatter octave advised for games | no time given (ABSTRACT) | - | - |
| | Bauer 2019, Red Dead Redemption 2 | two-layer cloud map, near voxels and far rays, shared shadow map | not found | - | near and far handled by different means |
| Air | Hillaire 2020 | small tables per view, no per-pixel march | iPhone 6s to PC (ABSTRACT); 0.31 ms on GTX 1080 (PRIOR) | 0.7 ms | one table per camera |
| | AtmosphereRenderer (reimplementation) | 64 x 64 sky table | 0.036 ms on GTX 1060 (ABSTRACT) | 0.04 ms | table cost does not follow the picture size |
| Terrain | Benyoub and Dupuy 2024 | bisector tree over a planet, on the GPU | update under 0.2 ms, "console-level" (ABSTRACT) | 0.2-0.5 ms | fallback only |
| | Dick, Krueger, Westermann 2009; 2010 | march height pages with maximum mipmaps; hybrid with triangles 2-4 times faster | about 30 fps at 1080p on 2009 hardware (SECONDHAND) | - | maximum mipmaps; start the ray near the ground |
| | Six Ways to Draw Vangers, 2608.17390 | six WebGPU methods | fitted triangles fastest on every device (ABSTRACT) | - | warning that marching must be started close |
| | Etienne 2023, Call of Duty; Moore 2018, Far Cry 5 | virtual textures; GPU quadtree | times not found | - | bake layers once into pages |
| Sea | Tessendorf family; NVIDIA OceanCS | inverse FFT tiles | three 512 x 512 transforms a frame, bound by texture work (ABSTRACT) | - | tiles with mip levels |
| | web-ocean | six cascades of 256 x 256 in WebGPU (ABSTRACT) | - | - | the size is practical |
| | GodotOceanWaves | cascades renewed at their own rate (ABSTRACT) | - | - | long waves every few frames |
| Plants | Wohllaib 2021, Ghost of Tsushima | blades made and culled in compute | 83,000 blades, 2.5 ms (SECONDHAND; hardware not named there, PS4 PRIOR) | 1.2 ms | blades near, statistics far |
| | Ghost of Yotei, 2025 | compute chain with occlusion | no time (ABSTRACT) | - | - |
| | Nanite foliage | clusters by pixel error | experimental in 5.7; a phone demo rose from 16 to 36 fps when masks and offsets went (ABSTRACT) | - | no alpha masks |
| Whole planet | Michelic et al. 2019 | projected grid, waves, clouds, tables of scattered light | "real time" (ABSTRACT) | - | - |

**What they share.** Nothing is lit by brute force at every sample: light toward the star is summed ahead into a map that does not depend on the camera. Empty space is skipped with coarse maxima. Smooth things (air, cloud interiors) are drawn at a lower rate and moved with the frame; edges are not. Costly surface layers are written into pages once.

## 2. Budget

16.6 ms a frame at 3024 x 1890. The galaxy march and its film already take part of it, and other programs run, so a planet that fills the view gets **8 ms**. Targets, not measurements:

| Layer | Globe | Orbit | High air | Ground | Sea level | Forest | Storm | Giant | Lava | Rings |
|---|---|---|---|---|---|---|---|---|---|---|
| Air table | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 |
| Star depth, a slice a frame | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | - | - |
| Cloud march, 1 pixel in 16 | 0.4 | 1.2 | 2.5 | 2.0 | 1.5 | 1.0 | 3.0 | 2.0 | 0.5 | - |
| Cloud resolve | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | - |
| Solid ray | 0.3 | 0.6 | 0.6 | 1.5 | 0.5 | 1.0 | 0.5 | - | 1.5 | 0.3 |
| Page baking, at most 8 a frame | 0.2 | 0.5 | 0.5 | 1.0 | 0.3 | 0.7 | 0.3 | 0.2 | 1.0 | 0.2 |
| Ground light | 0.8 | 0.9 | 0.6 | 1.2 | 0.3 | 0.7 | 0.6 | - | 1.4 | 0.4 |
| Sea | 0.2 | 0.3 | 0.2 | - | 2.5 | - | 0.8 | - | - | - |
| Plants | - | - | - | 0.3 | - | 2.5 | - | - | - | - |
| Rings, giant's own colour | - | - | - | - | - | - | - | 1.5 | - | 2.0 |
| **Sum** | **3.0** | **4.6** | **5.5** | **7.1** | **6.2** | **7.0** | **6.3** | **4.8** | **5.2** | **3.0** |
| Left for the galaxy, glare and film | 13.6 | 12.0 | 11.1 | 9.5 | 10.4 | 9.6 | 10.3 | 11.8 | 11.4 | 13.6 |

