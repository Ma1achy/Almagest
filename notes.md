# Moons and small worlds: pairs

Left: the original. Right: the new engine's own page, drawn by a processor (SwiftShader), one ray in each pixel.

| Pair | State |
|---|---|
| [moon-globe](pairs/moon-globe.jpg) | **Not done.** First picture, drawn at 480x300 and enlarged. Seas and craters stand where the original has them. |

## What is worse, moon-globe
- The ground is cut into flat facets, and the edge of night is a staircase. Cause: each triangle of a page was lit by its one direction. Mended in the code, not yet seen in a picture.
- Brighter than the original (sea 205 against 184 of 255). Cause: another rule of exposure. Mended in the code, not yet seen.
- The soft light and dark of the highlands is missing. Cause: soils were kept in fifteen parts. Mended in the code, not yet seen.
- Craters by the edge of night break into single black and white pixels.
- Half the size asked for (960x540).

## Runs that failed
| Picture | Size | Minutes | Memory | Cause |
|---|---|---|---|---|
| moon-globe | 480x300 | 7 to 11 | 11.7 GB used by the graphics process of 16 GB, then stopped by the system | The software renderer compiled the close materials of the ground for a globe. Mended: ground whose features are smaller than a pixel has programs of its own. Now under 0.6 GB. |
| w-europa-ridges | 480x270 | 30, stopped by hand | 10 GB free | No crash. The light began again with each frame, and a picture waited for all 65 rounds of light. The second is mended, the first not looked at again. |

Times: moon-globe takes about 11 minutes to its first whole light.
