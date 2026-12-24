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

`src/photometric/body/star.ts` and `star.wgsl`, in place `leaving`. A star of a system from a seed gets a `star` look: seed, pull, turning. A sphere without it is an even disc as before (`twoSuns`).

- **Granules** as cells between dark lanes, as wide as the height over which the gas thins (1.34 Mm on the Sun, a tenth of the radius on a giant), moving on three clocks. None above about 8000 K.
- **Spots** in groups with a leader and followers, umbra and penumbra with threads. Their share of the star follows from the time it turns in: .1 % for the Sun, up to 30 %. Groups come and go in windows of the clock; the equator gains on the poles.
- **Faculae** round the groups, bright toward the edge of the disc.
- **Flares**: two ribbons at 9500 K over a large spot, up in a minute and down in some ten. Often on fast red dwarfs, hardly ever on the Sun.
- Every share of light goes through a temperature and the bands in use, so the picture is right in any band the black body law holds for. The quiet surface makes up for what spots hold back; flares come on top.

Cost: one uniform buffer of 4.4 kB, no texture. The two stars that look widest get a surface, from a radius of 6 pixels. A pixel where granules show costs 27 cells and up to 7 noises, and a spot 2 to 3 noises where it is met. At the edge of a disc a pixel is the mean of 8 such reads. COUNTED from the text, not timed.

`python3 tools/stars/draw.py OUT` draws the shader's own text on the processor, one thread.

Laws and where they come from: granule width and spread on the Sun are measured; growth with T / g, the spread on other stars, the law of spots by turning, belts, lives and the rate of flares are assumed, after cloud/stars-look-3, which had most numbers from memory. Limb darkening is the engine's own for a grey atmosphere.

Missing or wrong:
- Never drawn in the engine yet: only by the tool above.
- No molecules: a red dwarf's hue is that of a black body.
- Light of a flare does not reach planets or the star seen as a point. The mean over a disc with many spots differs from the star's light in that moment, as it should, but the light on planets does not follow it.
- Umbrae are flat. The cells of a giant still look somewhat like cracked mud.
- No corona, prominences or spicules yet.
