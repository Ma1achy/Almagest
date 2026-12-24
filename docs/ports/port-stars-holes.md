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
