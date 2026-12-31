# Moons and small worlds: pairs

Left: the original. Right: the new engine's own page, drawn by a processor (SwiftShader) at 960x540, one ray in each pixel.
The right pictures were taken when the ground was complete, before the far sky behind it was. The light of volumes (air at the edge of a globe, giants behind a moon) comes only after that sky, so it is missing from them.

| Pair | State |
|---|---|
| [moon-globe](pairs/moon-globe.jpg) | Holds: every sea and crater, the edge of night, lit rims beyond it. |
| [mars-globe](pairs/mars-globe.jpg) | Holds: valleys, craters, dark sand, the soft edge of night. |
| [ice-globe](pairs/ice-globe.jpg) | Holds: colour of ice and stain. |
| [io-day](pairs/io-day.jpg) | Close: frost, sulphur, lava lakes, rings of fallout. |
| [w-europa-ridges](pairs/w-europa-ridges.jpg) | Close: no longer pixelated; ridges, bands, frost and shadows stand where the original has them. |
| [lava-globe](pairs/lava-globe.jpg) | Close in form, not in hue. |
| [rock-globe](pairs/rock-globe.jpg) | **Not done.** The sunlit side matches. |

## What is worse
- All: brighter and with less contrast than the originals. Moon: sea to highland 0.78 against 0.61. At the exposure of the original it was 0.64. The new exposure is one rule for all views, chosen elsewhere. Open question: should a view with an original use the exposure of the original?
- All: edges of globes are stepped, one ray in each pixel. No stars, no air at the edge of Mars, no Jupiter behind Io and Europa: the light of volumes comes after the far sky, see below.
- w-europa-ridges: light in the shadows is patchy, and single black specks stand along the edges of pages. Both mended in the code after this picture. The shadows are more coloured than the original's grey. A small piece of ground at the right was still on its way. The finest frost of the original is missing.
- io-day: the rings of fallout are brown where the original is red, and the frost is a little yellow. Mended in the code, not yet seen.
- ice-globe: the shortest cracks are missing. The original has twice the pixels.
- lava-globe: grey where the original is rosy. The numbers of the rock are the same in both, so this is the curve of the new camera. To be looked at again with the new colour law.
- rock-globe: the far end is lit where it should lie in the shadow of the body.

## Runs that failed
| Picture | Size | Minutes | Memory | Cause |
|---|---|---|---|---|
| moon-globe | 480x300 | 7 to 11 | 11.7 GB of 16 GB, then stopped by the system | The software renderer compiled the close materials of the ground for a globe. Mended: ground whose features are smaller than a pixel has programs of its own. Now under 0.6 GB. |
| io-day | 960x540 | 9, stopped by hand twice | 6 GB | The same, because the first look at Io named the soils of a wet world. Mended. |
| w-europa-ridges | 480x270 | 30, stopped by hand | 6 GB | Close materials for ground a kilometre away, because the place had a law named that is not in. Mended: 960x540 now takes 23 minutes and under 0.6 GB, most of it for 2300 pages of ground. |

A globe takes 3 to 4 minutes to its whole ground. The sky behind it takes 15 to 20 more, and each part of that sky that arrives starts the light of the picture again: the light never got past its first round in a run of 20 minutes. That is in src/engine/render/picture.
