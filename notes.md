# Moons and small worlds: pairs

Left: the original. Right: the new engine's own page, drawn by a processor (SwiftShader) at 960x540, one ray in each pixel.
The right pictures were taken when the ground was complete, before the far sky behind it was. The light of volumes (air at the edge of a globe, giants behind a moon) comes only after that sky, so it is missing from them.

| Pair | State |
|---|---|
| [moon-globe](pairs/moon-globe.jpg) | Holds in shape: every sea and crater, the edge of night, lit rims. |
| [mars-globe](pairs/mars-globe.jpg) | Holds: valleys, craters, dark sand, the soft edge of night. |
| [ice-globe](pairs/ice-globe.jpg) | Close. |
| [lava-globe](pairs/lava-globe.jpg) | Close. |
| [rock-globe](pairs/rock-globe.jpg) | **Not done.** The shape and light of the sunlit side match. |

## What is worse
- All: brighter and with less contrast than the originals. Moon: sea to highland 0.78 against 0.61. At the exposure of the original it was 0.64. The new exposure is one rule for all views, chosen elsewhere. Open question: should a view with an original use the exposure of the original?
- moon: the smallest craters are missing. The original was drawn with twice the pixels. Not yet compared at the same size.
- mars: paler. No veil of air at the edge of the globe (see above).
- ice: the shortest cracks are missing, the brown stain is too pale. The stain is mended in the code (its soil was a quarter clean ice), not yet seen.
- lava: the rock is grey where the original is rosy. Mended in the code (its soil was a fifth grey basalt), not yet seen.
- rock: the far end is lit where it should lie in the shadow of the body. Black specks along one line; mended in the code, not yet seen.
- Edges of globes are stepped: one ray in each pixel.

## Not shown yet
- io-day: the pattern matches, the white frost came out as black lava. Mended in the code, being drawn.
- w-europa-ridges and all views near the ground.

## Runs that failed
| Picture | Size | Minutes | Memory | Cause |
|---|---|---|---|---|
| moon-globe | 480x300 | 7 to 11 | 11.7 GB of 16 GB, then stopped by the system | The software renderer compiled the close materials of the ground for a globe. Mended: ground whose features are smaller than a pixel has programs of its own. Now under 0.6 GB. |
| io-day | 960x540 | 9, stopped by hand twice | 6 GB | The same, because the first look at Io named the soils of a wet world. Mended. |
| w-europa-ridges | 480x270 | 30, stopped by hand | 6 GB | No crash. Not drawn again yet. |

A globe takes 3 to 4 minutes to its whole ground. The sky behind it takes 15 to 20 more, and each part of that sky that arrives starts the light of the picture again: the light never got past its first round in a run of 20 minutes. That is in src/engine/render/picture.
