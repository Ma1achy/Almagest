Reference: globe-full, low-orbit, jupiter-full, neptune-full, hot-full, titan, saturn-bands, sunset; falls short in its first pictures, not joined yet; missing: storm spirals, eddies and a spot on the giant, a haze line on the hazy moon, warm light at dusk, and clips of clouds, waves and a landing.

# Living planet in the engine

A planet with sea, weather, air and rivers, or a ball of gas with belts, drawn by the body pass from one record. It joins the fast sea and cloud shaders of `planet/`, which no engine file called before, to the one trace.

**Status: first pass, whole.** Seen only in a software WebGPU browser. No frame time on a graphics card exists. Pictures: branch `cloud/port-living-planet-images`.

## The record

`src/kinds/planet/living/record.ts`, `Planet`: seed, gravity, age, share of sea, warmth, pressure, gases, haze, day, tilt, lean, `giant`. Everything else follows. `fromBody()` reads one from a body of `cloud/port-systems` (`universe/systems/record.ts`) by its fields alone; neither file imports the other. `WORLDS` holds the first four: wet, dry, thick air, ringed giant.

| Follows from the record | File | How |
|---|---|---|
| Slow map: sea share, ranges, warmth, wind, rain, cloud cover, rivers, lakes | `globe.ts` | In the living worker, once, 1.4 s here; the workers of ground and of placing are handed it (`MapNote`). Vapour is carried with the wind for 60 half days; rain after Bretherton 2004; a flood from the sea inward finds every river's way (Barnes 2014) |
| Pages of ground | `relief.ts` | Same sheets, pages and store as the dry world. Valleys, rivers, lakes, beaches, snow line, leaves by warmth and rain |
| Weather map and cloud columns | `weather.ts` | In a worker, a state for every half hour of the clock. A moment is the mix of the two states about it by the clock's share (`kinds/planet/shaders/cloud-blend.wgsl`): nothing of an earlier picture is needed |
| Cloud passes | `clouds.ts` | `planet/cloud-light`, `cloud-march`, `cloud-resolve` |
| Waves | `sea.ts`, `waves.ts` | Spectrum of Elfouhaily 1997 into `planet/sea-fft`, `sea-mips`, `sea-patch` |
| Gas, water, drops by band | `gas.ts` | Tables from UV to radio |
| Warmth of the ground | `heat.ts` | Climate by latitude, a day's swing by weight of air |
| Belts, storms, colours of a giant | `giant.ts`, `giant.wgsl` | Reflectance by wavelength, methane bands |
| Everything on one ray | `world.wgsl`, `shade.wgsl` | Ground, sea, cloud, air, shadow of clouds and rings |

## The switch

- A sphere with `planet` is alive (`Sphere.planet`, `engine/body/scene.ts`). In any star system the ball one is at wakes, if it is a liquid sea, a rock under thick air or a ball of gas (`engine/body/system.ts`, `lives`). Scene list: *Wet world*, *Dry world*, *Thick air*, *Ringed giant* (ids `wet-world` and so on).
- **`Planet.clouds` is the one setting that bounds the cost:** `off`, `cheap`, `usual`, `fine`. `COSTS` in `clouds.ts` names all it changes. `still` marches every ray at once and is for tools only.
- `waves: 'off'` and `rivers: false` switch those parts.

**Without a living planet nothing of it is there:** no shader text, buffer or pass. The living ball is the part `living` of the body trace (`engine/body/parts.ts`, `kinds/planet/living/compose.ts`), at the place `surface`; with rings the shader is `living+rings`. It is made in the background; until then the ball is drawn as without. `tests/unit/body-parts.test.ts` holds the plain trace to its old text, and `tests/unit/living/trace.test.ts` counts the bindings.

## Hooks in shared files

| File | Change |
|---|---|
| `engine/body/scene.ts` | `Sphere.planet`; height of living ground is 0 until its map is there |
| `engine/body/parts.ts`, `engine/body/pass.ts` | A part may have bind groups 2 and on (`groups`) and ask for more strips (`cutInto`: 32 in place of 8); `write` also gets the camera and the tables of the air (`AirNow`); `prepare` waits for the living trace |
| `engine/body/system.ts` | `lives()`: `planet`, `land` and `air` of the ball one is at, from its record |
| `engine/body/air.ts` | `longest` in `airSteps`, `airTables` and `channelsOf`; in `airKey` for living planets |
| `kinds/planet/land/relief.ts`, `page.ts` | Hand over to `kinds/planet/living/relief.ts`; `listOf()`; wetness and fresh water in the two state channels that were 0 |
| `kinds/planet/land/store.ts`, `choose.ts` | Two more rows of substances on living ground; its own warmth, by `heatOf` with `planet` in `heatKey`; no fine pages under deep sea |
| `names/place.ts` | A system of the scene list goes by its name; older records keep their bytes |
| `kinds/planet/land/spectra.ts` | `leaves`, `snow` |
| `kinds/planet/planet.ts`, `kinds/planet/sea.ts` | `part`: only the passes used here |
| `ui/engine.ts`, `ui/digicam.ts` | The scene list reads `SYSTEMS` |
| `tools/compile-wgsl.mjs`, `compile-wgsl-known.json` | One more state, over a living sea |

**Places left.** `cloud/whole-weather`: `column()` in `weather.ts` is the one place that says what cloud, rain and wind there are; rain is worked out and not drawn. `cloud/living-coast`: surf and wet sand are three lines in `waves.wgsl` and `relief.ts`.

## Counts at 3024 x 1890, `usual`

COUNTED from the code, not timed.

| Pass | Work a frame |
|---|---|
| Cloud march | 89,000 rays (a sixteenth of half the picture's width and height), at most 160 steps near and 48 far |
| Cloud resolve | 1.43 million pixels, some 20 reads |
| Cloud shadow | 6 of 96 slices of 256 x 256, at most 18 columns each |
| Waves | 4 tiles of 128 x 128: two passes, four of means; only below 60 km and when the clock moves |
| Trace, over the plain one | Air: up to 48 steps, 24 without cloud before it. Sea: 10 more for the mirrored sky, 24 reads of slopes, and nearer than 1.5 km a walk of 10 steps |
| Submissions | Trace in 32 strips |

### Textures of the body trace

The portable limit is 16 sampled textures a stage. A star's surface takes none, so each row holds with and without it. COUNTED by `tests/unit/body-budget.test.ts`, which names every texture and fails for a new one.

| Parts | Before | Now |
|---|---|---|
| none | 5 | 5 |
| rings | 6 | 5 |
| hole | 7 | 6 |
| rings, hole | 8 | 6 |
| living | 13 | 11 |
| living, rings | 14 | 11 |
| living, hole | 15 | 12 |
| living, rings, hole | 16 | 12 |

Small tables of parts share one texture with the heat of spheres (`engine/body/tables.ts`): a part names how many layers it takes (`TracePart.tables`) and reads texels by number (`table_texel`). The hole's light and distance lie in one texel. The waves' movement, slopes and spreads lie in one array. With all parts four textures stay free. In reserve: share, state and cover of the ground are alike in size and format and could be one array, which frees two more.

**Shadows of things.** `view_share(p, n, src)` in `world.wgsl` returns 1 until `src/engine/light/view.wgsl` takes its place. It darkens `o.beams[k]` in `falls()` and nothing else; the sky's light is added after.

**A picture at rest** hangs on place and time only: cloud pages and the plane of the waves lie on lattices, and a view that stands is gathered anew in a fixed order. The price: the clouds soften for a quarter of a second when the eye stops.


**Memory** at that size with `usual`, from the sizes in the code: cloud history 34 MB, cloud shadow 25 MB, cloud pages 35 MB (two states and their mix), lumps 8 MB, waves 7 MB, weather map 1 MB: some 110 MB. Ground pages use the store that was there.

## Checks

| Check | Result |
|---|---|
| Slopes of the sea against Cox and Munk 1954 at 5, 9 and 14 m/s | within a third |
| Share of sea against the record | within 4 % of the globe |
| Rivers | none runs up; none stands on a wall |
| Light tables of the clouds | red at the horizon, none below it |
| Column of the wet world's air | clear in the visible, at 2.2 um, 10.8 um and 3 cm; shut at 2.7, 6.3 and 15 um and in the far infrared |
| Pages under a deep sea | a view from 4 m over it: 58 pages, 1,656 before |

`node tools/living/alone.mjs OUT jobs.json` draws the body pass alone in seconds; `tools/living/capture.mjs` the whole engine in minutes.

## The ten points of the review before the join

| | Point | State |
|---|---|---|
| 1 | `view_share`, room for one texture array and one uniform buffer | done, returns 1 |
| 2 | Direct and sky light added after it | done |
| 3 | One light, one clock, one store of pages, no long pass, shaders by `engine/gpu/pipelines.ts`, off changes nothing | done |
| 4 | One law for rings | done: `kinds/ring/ring.ts` alone |
| 5 | Rings and a living ball in one trace | done: both are parts at fixed places |
| 6 | `view_share` in `falls()` on `o.beams[k]` only | done |
| 7 | `planet` filled in `engine/body/system.ts` | done |
| 8 | Nothing made on the spot | done for the living trace |
| 9 | Clouds at rest end at one picture | done: one view from 900 km, reached straight and by two others, is the same in every bit |
| 10 | Substances | later |

## Faults still seen

- **The air is dear.** Up to 58 steps of some 14 reads on every pixel. The fast table of `kinds/planet/shaders/air-view.wgsl` is not joined; it should be, before anyone times this.
- **Clouds:** the sides of a heap are flat where a page's texel ends, and small heaps at the horizon stand in rows. Between two states of the weather the mix is 6 to 8 % off the true one half way (rms of what clouds hide). A running clock mixes states farther apart the faster it goes (`STRIDES`, `strideFor` in `weather.ts`): the half hours up to ten minutes a second, three hours at an hour a second, four days at a day a second. Clouds then fade more than they move; when the clock stops, the half hours take over. The winds of the sea and the weather map are means and do not change with the hour. Only the first sun lights them; others add by a factor.
- **Climate has no seasons:** the tilt turns the light, not the warmth.
- **Thick air** is worked out with one scattering and an even rest, which is too dark and too clear. Pressing of gases on each other is missing, so its heat view beyond 5 um is wrong.
- **Sea:** surf also breaks in sheltered shallows. An eye under water sees nothing right.
- **Rivers** bend, but have no deltas, and their levels step where the coarse map and the fine ground disagree.
- **Close ground** is smooth: no stones, no plants.
- **On arrival** a ball changes from its plain colour to its living one when its shader and its map are there. Until the map is there its heights count as not known: a landing goes down to 30 km and on when the map comes, nobody walks, and no page of ground and no stone is asked for.
- **Typed from memory (PRIOR):** gas bands, water's and sand's and leaves' reflectance, colours of giants. Good to a factor of two in the bands, no better.
- Its own warmth on an airless or thin-aired world (`dry`) is the simple climate, not the heat law of `kinds/planet/land/heat.ts`.

## Clouds do not travel yet

Measured on 24 December 2026 (rms error of what clouds hide, half way between two states, against the true weather of that moment): carrying each state along the drift of its storms before mixing.

| Texel of the page | Mixed where it is | Carried |
|---|---|---|
| 1 km | 8.1 % | 43 % |
| 3 km | 8.6 % | 33 % |
| 6 km | 8.0 % | 24 % |
| 10 km | 6.7 % | 13 % |
| 15 km | 6.4 % | 8.2 % (half the way: 5.1 %) |
| 22 km | 6.2 % | 4.3 % |
| 32 km | 6.5 % | 2.5 % |

Not kept: the middle of the picture has finer pages than 15 km up to some 22,600 km height, and there it is worse. The cause is in `column()`: storms drift 15 to 44 km a step, but the noise that makes single clouds is fixed to the ground, so storms slide over lumps that stand still. To let clouds travel, that noise has to be carried by the wind too, as a function of the clock (for instance two sets carried for a limited time and changed over in turn). Then carrying before the mix is right at every width.

## Next

1. Air from a table; then the first timing on a card.
2. `cloud/whole-weather` into `column()`; rain shafts and wet ground after rain.
3. `cloud/living-coast` into `waves.wgsl`; deltas.
4. Gas, water and sand into the shared substances (`src/engine/matter`).
5. Seasons in `globe.ts`.

## Shadows of things: the final form

`fn view_share(p: vec3f, n: vec3f, src: u32) -> f32` as in point 1; `p` is in metres. The text comes from `sunViewCode()` in `src/engine/surface/pipes.ts`. The shader that takes it in declares, at bindings of its own:

- `var<uniform> sun_view: SunView;`
- `var sun_depth: texture_depth_2d_array;`
- `var sun_near: sampler_comparison;`

The resources are `SunView.uniform`, `.depth` and `.sampler` (`src/engine/light/sun.ts`). `depth` is another texture after the first shadow: bind again when it changes. Multiply direct light only, never the sky's. Once the ground asks for its share itself, the join stops darkening bare ground (`bare` in `src/engine/surface/host.ts`); both at once would count the shadow twice.

## The store of ground pages

The width of ground texels is being mended on `exp/seamless`, in `ask()` and `follow()` of `src/kinds/planet/land/store.ts`. The one line this port changes there, the call of `choose()` with `drowned`, stays free for it. Please leave the rest of those two functions alone.

## The ground carries the stones it does not show

Nothing may pop. Loose stones are bodies near the eye (`src/kinds/loose-stones`); farther off, or while a patch is not there yet, the ground's own surface must carry them:

- `broken`, 0 to 1, comes from the field `land.matter`, the number the placing reads (`src/engine/fields/near.ts`).
- The share of ground under stones between d/2 and d wide is `share(d, k)` in `src/kinds/loose-stones/index.ts`, with k = 0.02 + 0.18 `broken`, times the setting `amount`, for d = 4, 2, 1, 0.5, 0.25 and 0.125 m.
- For each width whose stones are not drawn as bodies, mix the rock into the ground by that share, colour and roughness: `matter_over(ground, rock, share)`. The bodies sink away between 0.48 and 1 of 450 d; the ground's share comes up over the same stretch.
- Which cells are filled says `carried_there(layer: u32, face: u32, uv: vec2f) -> bool` in `src/engine/light/view.wgsl`: layer 0 is stones of 4 m, each further one half as wide, 5 the last; `face` and `uv` (-1 to 1) of the cube as in `core/cube.ts`. True: the bodies stand there, and the ground carries nothing of that width within their reach. It turns true when a cell is filled; its stones then grow in over 0.8 s, and the ground's share must go down over the same time. False also on another face of the cube than the eye's, and where stones are switched off.
- It lies in the sun view's own uniform, so there is no new binding. That buffer is 976 bytes, and `SunView` has a last member `carried`: a shader that writes the struct by hand needs it too.

The air: `airFor(sphere, bands, ground)` in `engine/body/pass.ts` (from the spine) is the one way to the tables. `airNow` goes in there after `??`.

## Scales in thin cloud near the sun (24 December 2026)

Seen at 756 x 472, 12 m over the sea, sun 8 degrees up. A ray through thin cloud uses its 160 fine steps within some 20 km; the rest of its way was crossed in steps of the coarsest page's texel, 32 km, each begun at a place drawn by chance for a block of 4 x 4 rays, so blocks side by side met other cloud. Steps are now those of the page at that place. `tools/living/march.py` runs the march's own text on the processor: `march.py OUT view.json 0 45 80 45` with `{"world":"wet","sun":8,"height":0.012,"pitch":-2,"turn":20,"width":756,"height_px":472}`. The rays of one pixel then differ by 0.01 of their light (median); with the old step, and cloud of one height to its edge, by 0.13. Not seen on a graphics chip yet.
