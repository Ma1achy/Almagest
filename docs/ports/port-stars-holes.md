# port-stars-holes

Stars with a surface, black holes with their discs, bent light, jets of young stars. In work.

## Fixed places in the body trace

`src/photometric/body/parts.ts`. A line `// #place NAME` in `body/trace.wgsl`, `light.wgsl` or `land.wgsl` is a place where an optional part may put lines. Without parts these lines are taken out and the text is, byte for byte, that of before (a test holds its hash). A part gives its id, its functions and bindings, and a few lines for some places. No part may replace any other text.

Order along a ray, for each ball from the nearest on:

| Place | What stands there |
| --- | --- |
| `begin` | once a ray, before the first ball |
| `ball` | what lies in front of the ball: rings |
| `surface` | a ball drawn whole by a part, its clouds and air with it: a living world; ends with `continue` |
| `over` | what lies over a plain ball and past its edge, after the trace's own air: a corona |
| `leaving` | the light of a plain ball's surface: a star's |
| `end` | what lies past the last ball |

And for light: `light_at` (`light.wgsl`) changes a sun's light before anything reads it: the shade of rings. `beam` (`land.wgsl`) dims the direct light on the ground and nothing else: `view_share` goes there. A star's surface takes neither.

Each set of parts is a pipeline of its own, made in the background; until it is there all is drawn without parts. `BodyPass.partsWaited` tells a tool to wait. A new part adds its id to `ORDER` and a line to `PARTS` in `pass.ts`.

Tests: `tests/unit/body-parts.test.ts`; `node tools/kinds/naga.mjs` parses the trace with every mix of rings, a star and a living ball. The living ball there is a stand-in that uses every name the place promises.

While a larger set of parts is being made, the largest ready set that holds nothing unwanted goes on being drawn (`readyFor`): rings do not go away because a star is asked for.

## Star surfaces

`src/photometric/body/star.ts` and `star.wgsl`, in places `leaving` and `over`. A star of a system from a seed gets a `star` look: seed, pull, turning. A sphere without it is an even disc as before (`twoSuns`).

Taken over rule by rule from `cloud/stars-look-3` (`base.h`, `more.h`, `others.h`, `spots.h`, `spots.py`):

- **Cells**: each has its own clock, is born, swells, is squeezed out and replaced; unequal sizes, curved walls. Granules are even bright hills with thin lanes that open and close, brighter rims, some old ones splitting. 1.34 Mm on the Sun, growing with T / g, longer lived where they are wide. None above about 8000 K.
- **Huge cells** of supergiants: a few upwellings with broad soft lanes, smaller ones riding inside, no outlines.
- **Spots** from magnetic poles buried under the surface: strong field is umbra with a darker heart, dots and bridges of light; round it threads combed along the level field; weak field is faculae, bright toward the edge. Pores have no penumbra. Leader, broken follower, tilt, belts, opposite signs across the equator.
- **Colour of cool stars**: the hue of a cooler body, as molecules leave it. All light together stays sigma T^4.

Added here: how many spots a star has follows from the time it turns in (.1 % for the Sun, up to 30 %); groups come and go in windows of the clock; **flares**, two ribbons at 9500 K, often on fast red dwarfs; **corona**, scattered light by Baumbach's law (a millionth of the disc) and thin hot gas by the free-free law, in rays that are noise by direction, not field lines.

Cost, COUNTED from the text, not timed: one uniform buffer of 7.7 kB, no texture. The two stars that look widest, from 6 pixels radius. A pixel reads up to 192 poles; where granules show 27 cells and about 13 noises; where threads show two combings of at most 29 noises each; round the disc up to 8 radii 3 noises. At the edge of a disc a pixel is the mean of 8 reads.

`python3 tools/stars/draw.py OUT` draws the shader's own text on the processor, one thread, developed with the study's film (`tools/stars/develop.py`, its file unchanged); `compare.py` sets the study's pictures beside them.

Limb darkening is the engine's own for a grey atmosphere, linear, deeper in blue. Numbers: granules of the Sun are measured; the rest is assumed or from memory, as the study says.

Missing or wrong:
- Never drawn in the engine yet. Whether the camera's glare reaches a star of the body layer has not been looked at.
- No prominences, spicules, loops: the study lays them down as thousands of threads, which needs a pass of their own. An H-alpha picture is therefore wrong.
- Supergiants have a sharp edge; the study marches a deep soft one. No molecules' lines, only their hue.
- The same star has a black body's hue as a point in the galaxy, so its colour changes a little where the point becomes a disc.
- Light of flares and the loss by spots do not reach planets.
