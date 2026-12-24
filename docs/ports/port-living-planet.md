# Living planet in the engine

A planet with sea, weather, air and rivers, or a ball of gas with belts, drawn by the body pass from one record. It joins the fast sea and cloud shaders of `planet/`, which no engine file called before, to the one trace.

**Status: first pass, whole.** Seen only in a software WebGPU browser. No frame time on a graphics card exists. Pictures: branch `cloud/port-living-planet-images`.

## The record

`src/photometric/body/living/record.ts`, `Planet`: seed, gravity, age, share of sea, warmth, pressure, gases, haze, day, tilt, lean, `giant`. Everything else follows. `fromBody()` reads one from a body of `cloud/port-systems` (`universe/systems/record.ts`) by its fields alone; neither file imports the other. `WORLDS` holds the first four: wet, dry, thick air, ringed giant.

| Follows from the record | File | How |
|---|---|---|
| Slow map: sea share, ranges, warmth, wind, rain, cloud cover, rivers, lakes | `globe.ts` | On the processor, once, 1.4 s here. Vapour is carried with the wind for 60 half days; rain after Bretherton 2004; a flood from the sea inward finds every river's way (Barnes 2014) |
| Pages of ground | `relief.ts` | Same sheets, pages and store as the dry world. Valleys, rivers, lakes, beaches, snow line, leaves by warmth and rain |
| Weather map and cloud columns | `weather.ts` | In a worker, every half hour of the clock. Shaders only read it |
| Cloud passes | `clouds.ts` | `planet/cloud-light`, `cloud-march`, `cloud-resolve` |
| Waves | `sea.ts`, `waves.ts` | Spectrum of Elfouhaily 1997 into `planet/sea-fft`, `sea-mips`, `sea-patch` |
| Gas, water, drops by band | `gas.ts` | Tables from UV to radio |
| Warmth of the ground | `heat.ts` | Climate by latitude, a day's swing by weight of air |
| Belts, storms, colours of a giant | `giant.ts`, `giant.wgsl` | Reflectance by wavelength, methane bands |
| Everything on one ray | `world.wgsl`, `shade.wgsl` | Ground, sea, cloud, air, shadow of clouds and rings |

## The switch

- A sphere with `planet` is alive (`Sphere.planet`, `body/scene.ts`). Scene list: *Wet world*, *Dry world*, *Thick air*, *Ringed giant* (ids `wet-world` and so on).
- **`Planet.clouds` is the one setting that bounds the cost:** `off`, `cheap`, `usual`, `fine`. `COSTS` in `clouds.ts` names all it changes. `still` marches every ray at once and is for tools only.
- `waves: 'off'` and `rivers: false` switch those parts.

**Off costs nothing.** `node tools/living/same.mjs OTHER_CHECKOUT` draws the built-in system with both checkouts: 365 calls to the device, every shader, buffer, texture and write the same in the same order, and every pixel the same, in visible and in thermal bands. The living trace is another pipeline: the text of `trace.wgsl` with one `if` put in (`compose.ts`).

## Hooks in shared files

| File | Change |
|---|---|
| `body/scene.ts` | `Sphere.planet`, `Sphere.ringed`; height of living ground is 0 until its map is there |
| `body/pass.ts` | Picks the pipeline; third and fourth bind group; 32 strips in place of 8 with a living planet; `compiled(scene)`, `compile(scene)` |
| `body/air.ts` | `airTables(..., longest)` |
| `body/land/relief.ts`, `page.ts` | Hand over to `living/relief.ts`; `listOf()`; wetness and fresh water in the two state channels that were 0 |
| `body/land/store.ts`, `choose.ts` | Two more rows of substances on living ground; its own warmth; no fine pages under deep sea |
| `body/land/spectra.ts` | `leaves`, `snow` |
| `planet/planet.ts`, `planet/sea.ts` | `part`: only the passes used here |
| `renderer.ts` | Two words in `showBodies` |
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

Bindings of the trace, over all groups: 7 storage buffers, 15 textures, 6 uniform buffers, 3 storage textures. **One texture is left of the portable 16.**

