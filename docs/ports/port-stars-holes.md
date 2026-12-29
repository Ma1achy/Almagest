# port-stars-holes

Stars with a surface, black holes with their discs, bent light, jets of young stars. In work.

## Fixed places in the body trace

`src/photometric/body/parts.ts`. A line `// #place NAME` in `body/trace.wgsl`, `light.wgsl` or `land.wgsl` is a place where an optional part may put lines. Without parts these lines are taken out and the text is, byte for byte, that of before (a test holds its hash). A part gives its id, its functions and bindings, and a few lines for some places. No part may replace any other text.

Order along a ray, for each ball from the nearest on:

| Place | What stands there |
| --- | --- |
| `begin` | once a ray, before the first ball |
| `ball` | what lies in front of the ball: rings; then a black hole with its disc, whole, which ends with `continue` |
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

## Black hole with its disc

`src/photometric/body/hole/` and `src/shaders/photometric/body/hole/`, from `exp/hole-disc` (its tables and Rust core), with the gas of `cloud/disc-volume-4`: 18 long threads wound tight, not the 10 broad ones of the later study. A sphere with `hole { disc, axes }` is a hole; `fedHole()` in `scene.ts` is one alone. Without one nothing is made: no buffer, texture or shader (a test counts them).

- **Numbers** come from the core (`core/`, `hole-disc.wasm`, 116 kB, read when the first hole comes): heat, density and height by radius, and the clocks, from mass, feeding rate, size and seed.
- **Gas** is kept in a store of 512 x 1024 x 32 cells and one coarser level, 42 MB: threads lie .015 to .03 apart in ln r. One of its 32 slices is made anew in each picture; after a jump in time all are.
- **March** (`bent-host.wgsl`) along bent rays, hole without spin, from a table of paths made for the eye's distance in steps of 2 %. Each bit of gas is a black body at its own heat, shifted by its motion and the hole. No tint. The study's orange came from a film that raised the ratios of the channels to the power 1.6. Here the gas is fed at 6e-5 of the Eddington rate, not 1e-4, so it is a tenth cooler, and the Planck law gives white, yellow, orange and brown-red by itself.
- **Falling gas** inside the last stable orbit makes no heat and keeps the correction it had there. The later study gave it that of its own thin column, which made a false white ring round the hole.
- **Layer**: the march writes light, share let through and distance over the part of the picture that can hold gas, a texel a pixel up to 1536 (`MOST`, the one setting that bounds its cost), wider texels beyond. It is made in widths of 512, 1024 and 1536 and only grows. A pass has at most 16384 texels, and `between` is called after each. When nothing moved, nothing is marched.
- **In the picture** it stands at place `ball`, so planets and stars cover it or are covered. Below two pixels it is a point with the disc's far light, by angle.
- **Hooks**: `PartLayer.encode`, `waits`, and `write` that returns true when it must be bound again; `Sphere.hole`; the hole's light in `frame.ts`; a hole does not hide the galaxy behind it (`pass.ts`).

COUNTED at 1600 x 900 with the shader's own text: 1.03 to 1.08 rays a texel, 43 to 53 looks for gas, and where there is gas 38 reads at 30 degrees, 101 at 5 degrees, 30 from above. Steps twice as long read half as much and leave grain. The most: 1536 x 1536 texels, 4 rays each, 600 steps a ray, in 192 passes. Not timed.

`python3 tools/hole/draw.py OUT 1600 30 75 25.6` runs the engine's own layer with a device that only records, then its shaders on the processor: store, march and the read of the layer. `tools/hole/look.ts` draws the same by the core's march, without a store. Set beside the study at 5, 30 and 86 degrees: shadow, dark gap, thin ring, arcs, threads and the bright side agree; the outer rings are dimmer and browner than its film made them, since a black body is not deep red above some 1300 K.

Missing or wrong:
- The shaders have never been compiled on a graphics chip in this form.
- The innermost thin ring is dotted: it is narrower than a texel and gets 4 rays at most. Faint grain is left at a low angle.
- The sky behind stands straight until `BodyPass.sky` is given (below).
- No spin and no charge. Opacity is the same in all bands, so X-ray, ultraviolet and radio pictures are wrong. No jets.
- Wider than 1536 pixels the thin ring at the shadow's edge is soft.
- A new table of paths takes 20 to 25 ms on the page's thread, at each 2 % of distance. The eye must stay outside 3 GM/c^2; nearer, the hole is an even ball.
- Light on planets round a hole comes as from a ball, not from a flat disc.

Heat rows and spots of stars are kept between pictures (`star.ts`): .17 to .04 ms a star on the page's thread. Spots move in steps of a three thousandth of a group's shortest life.

## Opening them

- **A hole is a body of a system's record** (`universe/systems/hole.ts`): `Spec.fed` is its feeding rate as a share of the Eddington limit, first value 6e-5. Size and heat follow from mass and rate. Both can be changed on its page (3 to 1e11 suns, 1e-6 to 1e-2) and are kept in links; more feeding or less mass is hotter and whiter. A changed value makes the disc's tables anew, some 70 ms on the page's thread.
- **Ready scenes** (`src/ui/places.ts`, in the list of scenes): sun-like star; red dwarf with a flare, for which the clock goes to the next strong one and the eye to its side; black hole 5, 30 and 80 degrees above its disc. The hole stands 8 kpc out and 5 kpc above the galaxy's plane. Scenes of gravitational lenses were there already.
- **Flying to a star** of the galaxy ends at the star itself, no longer at one of its worlds; those are in the list. A star is found by a click where at most three are about as bright, or as "Star ahead".

- **Jets of a young star** (`JETS` in `places.ts`): a spiral with 8 of the stored flows, seen from 1.6 pc beside the first. The switch is the slider "Jets of young stars": 0 is none, and nothing is loaded for it.

Hooks: `record.ts` (`Make`, `Body.fed`, `Spec.fed`), `make.ts`, `edit.ts`, `body/system.ts`, `session/star-system.ts`, `ui/engine.ts`, one line in `ui/digicam.ts`.
Missing: a hole has no worlds or stars round it, and the galaxy's own centre has none yet.

## Bent sky

`body/hole/sky.wgsl` and `SkyReader` in `layer.ts`. Off: the march is word for word the one without it. Whoever keeps the galaxy by direction sets `BodyPass.sky`: the text of `far_light(d)`, its five bindings (group 0, 14 to 18), a stamp that changes with what is in it, and `ask` for directions wanted. The march with the sky is made in the background; the one without goes on until then.

- A ray that passes the hole reads the sky in the direction it comes from. The table holds the angle swept; read between its rows is the bend alone, so that a ray far from the hole is straight to a fraction of a pixel.
- One rule for how far out: to the angle where the bend, 4 GM/c^2 over the distance passed at, is under a pixel. Near the hole that is the whole picture, far off a few pixels round it. There it takes the place of what is drawn straight.
- Tests: bend against the weak field's law from .05 to 2 radians, smooth between rows. `draw.py ... 3 net` draws a net of 10 degrees behind the hole: the ring, the mirrored images inside it and straight lines far out are there. The bright stand-in sky is for that check alone: beside this disc the real night sky is all but black.

Missing: single stars are not bent, and where the sky is bent they are hidden with all that is drawn straight; other galaxies behind likewise. The far sky's own text has not been put in yet, nor compared with the march in a ray without bend. Galaxies as lenses keep their own older map. No spin.

## One star as point and disc (law only, not joined)

`src/photometric/physics/single-stars.ts`. A point in the galaxy has the spectrum of a whole population of its age and metals (`stellar-spectra.wgsl`), so its hue jumps where it becomes a disc. The law gives each single star its own mass, temperature and radius from its red light, age and seed, which its record holds already: no new field. `balance` takes the light of the stars shown singly out of the population, band by band, by the sum to be expected.

Tested on six made-up kinds of galaxy (no real one's numbers), eight bands from .36 to 2.2 um: with .2 % and 4 % of the light in single stars, light and colour stay within .6 %, all of it the noise of the drawn stars. The engine shows .1 to 4 %. At 20 % stars would send more infrared than the population has; there `own` draws every star's hue toward the population's, and point and disc no longer agree.

Assumed: ages .1 dex apart, temperatures 3 % apart, one in eight near the top of the main sequence gone red, three in four supergiants blue. The maker of systems does not know blue supergiants yet: it must call this law too when it is joined.

Conditions of the join (agreed with the integrator): (1) when the limit moves at which stars are shown singly, light passes from smooth to single in the same picture, with a test that moves it; (2) the balance uses the light to be expected, never that of the stars drawn just now; (3) where hue is pulled, it is pulled once, in the law, and point and disc read the same value; (4) the two table reads a star are timed first. After the spine's star step, on this branch, with OLD and NEW pictures.
