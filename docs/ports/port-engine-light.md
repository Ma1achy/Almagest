# Port: light of the engine

Reference: engine/haze-shadows.png, engine/chosen-place.png, engine/town-at-night.png (branch cloud/light-everywhere-images); not drawn by the engine; missing: every picture on a real card, lamps on living planets, a cloud layer in the slot for veils.

Branch `cloud/port-engine-light`, from `foundation-next` 6296f345. It brings the own work of `cloud/engine-light` e6a4ee21 (what stands after 2952a7db) onto the present engine. The old document of that work was `docs/ports/engine-light.md` there. **All numbers of work are counts, not timings; nothing ran on a graphics card.**

## The settings

All three are off unless set. They are fields of the observation (`ObsState`), are saved with a view, and have no control in the interface, which has its own owner.

| Field | Does | Off |
|---|---|---|
| `hazeShadows` | shadows of land, and of any veil, in the air; the veil's on the ground | the part is not in the trace, its shader is not compiled, no sheet exists |
| `litExposure` | exposure for the lit subject, the sun's glare not metered, sky over land counts a quarter | twelve noughts in the meter's uniform: each block weighs what it did |
| `litFilm` | the film curve in place of the look's, by share | the share is 0 and the new lines of the display are not entered |

**Two of them were one thing.** In the old branch the exposure existed only inside the film. With both on, the old formulas run as they were. Each alone needed a meaning (new here, the nearest that adds no number):

- *Exposure alone:* the look's own curve, with its white laid where the film has its white: 5.5 stops over middle grey, on which the lit subject prints.
- *Film alone:* the film takes the look's own white for its own.

**One test for a scene that fixes its exposure:** the first line of `litUse` in `src/engine/body/develop.ts` looks for `exposed` on the body scene. Then exposure, glare rule, sky rule and film are all nothing. The renderer asks only that function. The field itself comes from another branch and is not declared here. `hazeShadows` is light, not exposure, and stays as set.

## What was moved

| Thing | Old files | How | Proof and tolerance | Still missing | Picture job |
|---|---|---|---|---|---|
| Views from the suns | `engine/body/sunview.ts`, `sunview.wgsl`, `sunview-make.wgsl` | Whole. The host's part is new: a part of the trace (`parts.ts`), work cut into pieces | Old and new sheets asked at the same 7,500 places in the air over the steepest ground, five heights of the sun: **the same counts in every band of distance**. Against a slow walk to the sun they find 98 to 99 % of the shadows and call 1 to 4 % of all places dark that are lit, as before | a sun has no width; 6 km texels far off | 1, 2, 3 |
| Shadows in the haze and on ground | `air.wgsl`, `land.wgsl`, `trace.wgsl` | By hand, as places `haze_sun`, `beam`, `ball_sun` | Light of whole pictures, table below | living planets keep their own march | 1, 2, 3 |
| Exposure | `auto-exposure-hist.wgsl`, `meter-bins.wgsl`, `engine/body/develop.ts` | `lit_key` whole; the rest by hand into the present meter | The offline `lit_key` within .15 stops from bins of a stop and of half a stop (`film-curve.test.ts`, the old test) | not seen in the whole engine | 1 to 5 |
| Film | `engine/camera/graph/film-curve.ts`, `engine/gpu/look.ts`, `look.wgsl`, `look-common.wgsl` | Whole; the joining by hand | Tone to 1e-4 and colour to .02 of the offline film's golden numbers, in the shader (the old test) | grain and halation of the offline film | 1 to 5 |
| Lamps | `engine/body/lamps.ts`, `lamps.wgsl` | Whole; table and head moved into a layer of the shared tables | Shader against every lamp asked one by one: 6 lamps .1 %, 200 lamps 12 % (the old test and bounds). The table by the old numbers to nine digits (`old-light.test.ts`); light of a town at night, table below | nobody gives `Sphere.lamps` yet; living planets | 4 |
| Chooser | `engine/body/arrive.ts`, `arrive-worker.ts`, `ui/engine.ts` | Whole | The old tests, unchanged; two places and the side of a ball by the old numbers to nine digits (`old-light.test.ts`) | no control; not tried on lands with a hand-made place | 5 |

Paths are under `src/photometric` and `src/shaders/photometric`.

### The light against the old branch

Body pass alone, 96 x 60, software card, same scene, camera and moment in both; every pixel's three numbers compared. The light is packed in steps of about 1.5 %.

| View | Light, new over old | 99 of 100 numbers within | Largest | What the shadows or lamps do there |
|---|---|---|---|---|
| Evening, valley, sun 4.2 degrees up, away from the sun | .99998 | equal | 4 % | shadows take 3.4 % of all light, a tenth of the numbers lose over 31 % |
| Evening, valley, 20 degrees from the sun | 1.0007 | .7 % | 69 % (single pixels on the rim of a hill) | 1 % of the numbers lose over 66 % |
| Morning, sun 2.4 degrees up, dust x 3 | 1.00002 | .4 % | 24 %, the same | hardly any |
| Before sunrise, sun -.6 degrees | 1.0001 | .6 % | 22 %, the same | hardly any |
| Town of 20,000 at night | 1.00001 | equal | 2 % | 75 pixels lit, up to 19 times the ground beside them |

**These were drawn with one number of today's engine put back.** foundation-next sums the dust's grains over 400 sizes, the old branch over 28, which left rings of false colour in the haze. That mend has nothing to do with this port and stays. With it the morning view is 1.7 % brighter than the old one, with or without shadows; by blocks of the picture 1 % off in the mean and 4 % at most. A view under an even veil (`veil_on`) of depth .8 was compared with today's grains: 1.0006 in all.

To repeat: `node tools/light/alone.mjs OUT tools/light/old.json` draws four of the views and holds them against the old light by blocks, within a tenth. Today's engine passes: 3, .6, 1 and 4 % at most.

## What differs from the old branch, and why

- **Parts, not fixed text.** The trace has since got places for optional parts, and its bindings 19 to 22 were taken. The views from the suns are the part `sunview` (bindings 26 and 27), the lamps the part `towns`.
- **Lamps have no binding.** Two more uniforms would have been 13 of 12. Their table is one layer of `engine/body/tables.ts`, the same texels in the same order, the head behind them. The names in the shader begin with `town`, because `lamp_at` and `lamps_on` now belong to the small lamps of things (`engine/surface/lamps.ts`: glowing plants, windows, some metres off). The two stay two lists: one adds up thousands of street lamps by cells of ground, the other names a few near things.
- **A fault of the old views is mended.** With a budget of two sheets a frame, new pages of ground made the same two sheets be drawn again for ever; the others never came, and work went on at rest. Now each sheet knows which ground it was drawn from, and the oldest come first.
- **Work in pieces.** A sheet is 8 passes of 32 lines, and the frame may be sent after each.
- **The shader of the views is made in the background.** Until then there are no shadows and the picture counts as unfinished.
- **Moonlight came since.** By night a moon may lead the list of lights. The evening's print, the glare and the lamps go by suns only, as before. The views from the suns are for the two strongest lights, moon included.
- **Veils on the ground** go into `beam`. That also dims the even light under a world of melt's rock clouds, which did not exist then. Without a veil nothing changes.
- **Chooser on lands that only a worker can make** (geology cores): the relief comes from pages that are here, not from a second core in the search's worker. On a living planet the worker gets the planet's map, and one stands on the sea, not on its bed.
- **`Engine.go` has no switch.** It chooses the side from which a world is met; the job lists it without one. It changes where flights to lit worlds end.

## How a cloud layer fills the slot

A world with cloud, smoke or rain gives `BodyPass.veil` as text before its first scene. It is one function that takes the place of the line in `sunview-make.wgsl`:

```wgsl
fn veil_on(body: u32, o: vec3f, way: vec3f, w0: f32, w1: f32) -> vec3f
```

- `o + way * w` is a line towards a sun, km from the ball's centre on the view's axes; `w` falls from `w0`, nearer the sun, to `w1`, the ground or the far side.
- It returns the depth of the veil on the line, and the `w` at which it begins and ends. Between them the depth is taken as even: a place inside has the part that lies before it.
- It may use all of the trace's own readers. A layer that needs a texture must bring it into this pass: `SUN_READS` in `sunview.ts` lists what is bound. **Not built:** a hook for such a texture.
- Clouds that move make sheets old. `stale` knows sun, eye and ground only, so a layer that moves must also say so. **Not built.**
- The haze then shows shafts, ground and plain balls the shade, with no other change. The cloud's own march is not touched and should not read this.

## Memory and work

| Piece | Holds | Does | Longest single piece |
|---|---|---|---|
| Views from the suns | 6 sheets 256 x 256 rgba32float, 6.3 MB; 12 KB of jobs | after a cut 6 sheets in 48 pieces; in flight at most 2 sheets, 16 pieces a frame; at rest none | 8,192 lines of at most 288 steps, a height at two levels a step |
| Haze | - | 4 texture loads a step and sun: 96 a ray for one sun, 192 for two | in the trace's strips |
| Ground with `sunview` | - | 4 loads a sun | in the trace's strips |
| Lamps | a layer of 2701 texels, 43 KB | written each frame while lamps burn; on the ground 4 + 3 + 16 loads; haze the same once a ray | in the trace's strips |
| Meter | 12 numbers more, 2 words of state | two weights a block of 16 pixels; `lit_key` once, two walks over 63 bins | none new |
| Film | 16 numbers more | two powers and one colour matrix a pixel, where the share is above 0 | none new |
| Chooser | in a worker, ended after its answer | 18,432 heights, up to 112 drafts of 1440 rays | no card |

**Given back.** Both layers go when no scene in the picture wants them, or the setting is switched off: `BodyPass.giveBack`, tested with a counting card.

Bindings of the trace with all parts: 13 of 16 textures, 12 of 12 uniform buffers, 7 of 8 storage buffers. **No uniform buffer is left:** the next part must use the shared tables.

## Beside the accepted look

- **Galaxies, nebulae, stars and holes.** Without a lit ball in the picture `litUse` is nothing with all settings on (test: no system, a hole alone, a world as a point). The display's shader without the new block is letter for letter the old one, and the block stands behind one test of the share (test). In the meter a block's weight is the same whole number (test). No image was compared bit for bit: that needs a card or hours in software.
- **The trace without parts** is letter for letter that of foundation-next but for `let` made `var` at two lights and a name for a spare word (test).

## Checks

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `npx vite build` | builds |
| Unit suite, once, with software browsers running beside it | 3935 passed, 3 failed, 4 left out by their own marks. The same three fail on the untouched foundation-next 6296f345: a browser that should not be found (`soft-browser`), and two in `kinds-slow` that take over their 60 s here |
| naga over all texts the engine puts together, every mix of the trace's nine parts and the sun view with and without a veil | none refused |
| `validate:wgsl` | 185 files, none refused |
| `chrome:wgsl` | CHROME |
| `compile:wgsl` | COMPILE |

New tests: `lit-settings.test.ts` (off leaves no trace, the scene that fixes its exposure, each setting alone, pieces and turns of the sheets, what is given back), `old-light.test.ts`. The old tests `film-curve`, `lamps`, `sunview`, `arrive` and `interface/views` came over, changed only where names and bindings did.

## Picture jobs

Each three times: *now* (nothing set), *shadows* (`hazeShadows`), *all* (`hazeShadows`, `litExposure`, `litFilm`). Look `gallery`. The cameras of the old engine pictures were never recorded, so those here are new, chosen to show the same thing; do not lay them over the old ones.

| | Scene | Camera | Old picture |
|---|---|---|---|
| 1 | `two-suns`, world, first sun .9 degrees up, dust x 3 | 1.2 km over the ground, 20 degrees left of the sun, 4 down, 55 degrees high (`haze-*` in `tools/light/jobs.json`) | engine/haze-shadows.png |
| 2 | the same world at 11.6 hours, the steepest slope there is, dust x 3: **the view where the shadows do most** | .3 km up, 60 degrees right of the sun, 2 up (`valley-*`) | none |
| 3 | 2 with the usual dust | the same | none |
| 4 | the same world, sun 8 degrees down, town of 20,000 (`town()` in `tests/light/alone.ts`) | .4 km up, looking east, 8 down (`town-at-night`) | engine/town-at-night.png |
| 5 | the same world, `land()`, then `views()` and `see(best, true)` | what the chooser says | engine/chosen-place.png |
| 6 | `two-suns`, `go('world')` and `go('moon')` | where the flight ends | none |
| 7 | the default galaxy, the default nebula, a star, a black hole | their own | the accepted pictures: *all* must equal *now* bit for bit |
| 8 | a living planet from low orbit and from its ground | their own | those of port-living-planet; exposure and film only, *shadows* must equal *now* |

For 1 to 5 a fourth and fifth picture help the choice: `litExposure` alone and `litFilm` alone.

The offline stills (1-viaduct, 2-canal, 3-wheel) show things the engine does not have as scenes yet. They are the measure for the light once it does.

## Not ported: what the offline light has and the engine lacks

**From `cloud/light-everywhere` 4d9916c7** (`photoreal/tools/light`):

| Rule | There | In the engine |
|---|---|---|
| Hour | suns at 4, 9, 16 and 27 degrees, rising and setting, and dusk at -4 where a thing has lamps | 5, 11 and 20 degrees; no dusk for lamps |
| Hour, second round | small steps along the sun's path round the best six | turns of 14 and tilts of 5 degrees round the best four, not of the hour |
| Weather | seven named skies (clear, high, haze, mist, broken, storm, after), all tried on the best six | none: the chooser takes the air as a number, .15 or .02 |
| The moment | broken cloud is moved until the sun is on the thing and shade before it (`moment`, `wait_for`) | nothing |
| Lens | 24, 45 and 85 mm tried, distance by lens | the visitor's lens is kept |
| Stand | all round a *thing*, on open ground, foot of the picture by the thing's height | six places on high ground; no thing is known |
| Scores | the thing apart from what is behind it, lit wall against bright air, a sun square on | form, sunlit share, depth, spread, frame, hour only |
| In space | stands round the thing's own upright, suns all round | `beside()` for balls only |
| Exposure | on the thing's sunlit faces; opens up to 1.1 stops where the sun finds little, by day up to .7 more while no white is near; dark shapes on bright air | on the bright end of the picture; evening rule and zone .8 are the same |
| Film for space | latitude 4.3, glare .010, own white | the ground's film for all |
| After the curve | grain, halation, soft focus, fall-off of the lens | not in this film |

*Light through deep cloud.* The offline cloud has skylight from above as .87 / (1 + .11 depth above) and light of the ground from below as .6 / (1 + .11 depth below), beside six orders of sunlight through the cell's own depth. In the engine:

- Ground under a cloud has that law already for the sun's light (`cloud_over`, kinds/planet/living/shaders/shade.wgsl).
- The cloud march has near ones, but adds a floor of .12 to the skylight and takes the depth along the sun's way, not from straight above (`amb`, kinds/planet/shaders/cloud-march.wgsl). So thick floors do not darken as far as offline. That is what the law was brought in for.
- Light of the ground from below is .05 of the sun's there, not the ground's own colour and shade.
- A veil in `veil_on` dims by exp(-depth) alone; light that comes through spread out is missing there.
- Cloud mirrored in water and cloud between a lamp and a place: not looked for here.

**From `cloud/one-light` dc02795e** (a study in Rust, no engine code):

| Its point | In the engine after this port |
|---|---|
| 1. A strong light keeps a view of its own, by direction and distance, at strength 1 | the views from the suns are this for land and one veil a line; a line holds one depth with begin and end, not slices. Lamps have none, so hills and walls throw no shadow from them |
| 2. A cut through the tree of lamps for each box, at most 32 groups, with how much of each gets through | 8 named lamps and an even rest a cell, on the ground only; nothing in between is asked. Its finding that a group must stand at a real lamp's place is not followed: ours stands at the mean |
| 3. Soft light in cells with nine numbers, by gathered rays | nothing: sky from the air's tables, one bounce from the ground round it |
| 4. An answer for each strong light apart, so that dimming is a sum | not needed for direct light; none for soft light |
| 5. Delay of light that travels (echoes) | nothing |
| Moving from strong to weak by weight | sheets for the two strongest lights; the third has no shadow in haze, and the change is a switch |

## Not proven

- The whole engine with any of the three settings was not drawn; only the body pass alone, and the display's and the meter's own functions in an interpreter.
- No timing on a graphics card. `hazeShadows` adds a shader to compile for each set of parts.
- How the film meets the present look between 10 and 60 pixels of a ball's radius was not seen.
- A white balance set by hand (`whiteBalance`) does not reach the film, whose white is daylight.
- `litExposure` alone and `litFilm` alone are new combinations that no old picture shows.
