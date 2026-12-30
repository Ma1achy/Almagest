# water-ported

The normal picture now draws water from each world's own readings. It has been seen as a pass of its own on the software graphics adapter, not yet in the running app and not on a real chip.

## What works, and how to ask

- **See it:** the normal view (no debug view chosen), over any ground page of a world that has water. Nothing to switch on.
- **Read the numbers behind it:** `water at BODY LAT LON`, `water waves BODY LAT LON`, `water light BODY LAT LON`, `water why BODY LAT LON`. The debug views `view waters/surface`, `depth`, `waves`, `foam`, `ice`, `flow`, `light` are unchanged.

In the picture:

- Waves from the world's wind, fetch and swell. Up to 48 waves a page are drawn pixel by pixel; a wave too fine for a pixel becomes roughness, so near and far are one law.
- Sky mirrored by Fresnel, and the glitter of the true sun.
- Colour from the liquid and what floats in it (absorption and backscatter), with the bed showing through shallows, red lost first.
- Foam and floating ice as covers, from the shares the waters give.
- From under the surface: the bright circle of sky, and total reflection outside it.
- The liquid's own index and optics, so brine and methane go through the same path. This was not looked at.
- The exposure of the ground in the same picture.

## Proof, old against new

`tests/unit/engine/render/waters/surface.test.ts` and `tests/unit/kinds/land/planet/living/sea/reflection.test.ts`.

| What | Old | Difference |
|---|---|---|
| Mirrored share and glitter | Rust core `glint` | share under 1e-5, glitter under 1e-4 |
| Froth and floe covering the water | cloud/ocean-2 `render.rs` `froth`, `floe` | 6e-8 relative |
| Surface from below (window and mirror) | cloud/alien-seas-2, as `living/sea/water.wgsl` has it | 2e-7 relative |
| Wave slope per pixel | processor `evaluate3DLatticeModes` | 1.9e-5, of slopes to 0.17 |

The records are read from the waters face for open sea (wind 10 m/s, 100 m deep), surf (14 m/s, 0.7 m), still water (1 m/s, 4 m) and a view from below.

**Not proven:**

- **Body colour** (open sea, lake, shallows) has no old-against-new number. The old sea solved its light in depth as a table; the new one uses the two-flow reflectance of `makers/land/waters/light/optics.ts`.
- **A river with a fall** is not made. The test's "broken water" is a still record with its foam set by hand.

## Old function and new place

| Old function | New place | Same or changed |
|---|---|---|
| `living/sea/reflection.wgsl` `old_mirror`, `slope_shade` | `engine/render/waters/mirror.wgsl` `water_mirror`, `slope_shade` | same; its frame is now handed in; the old living text imports it |
| ocean-2 `froth` | `surface.wgsl` `water_froth` | same, without the lace's lumps |
| ocean-2 `floe` | `surface.wgsl` `water_floe` | same, without the wetted blue |
| ocean-2 `bed_light` and deep mix | `surface.wgsl` `water_above` | changed: the ground already drawn is the bed, and only the share that comes through is applied |
| alien-seas-2 `deep_face`, `deep_out` | `surface.wgsl` `water_under` | same window law; one normal instead of three facets; depth light by two-flow |
| `wave-modes.ts` `evaluateCornerModes` | `waves.wgsl` `sea_tilt`, with `modesAt` | same adding; the 48 steepest, lattice corners summed once at the page |
| `waters/mesh.ts` shore cutting | `waters/shore-clip.ts` `clipWet` | same; the debug views and the picture share it |

## The live chain

1. `session/waters/plug.ts` gives the world and its picture pass.
2. `engine/render/waters/world.ts` reads each body's waters and light under the ground pages, in the normal view.
3. `engine/render/waters/tile.ts` reads every corner: `makers/land/waters/face.ts`, `sample.ts`, `sea/waves.ts`, `light/incident.ts`, `light/optics.ts`.
4. `engine/render/waters/record.ts` makes the page's wave table and the corner words.
5. `session/plug/worlds.ts` calls `drawPicture`; `engine/render/debug-picture/scene.ts` carries the rows to the page.
6. `engine/render/waters/pass.gpu.ts` draws after the ground: `pass.wgsl`, `waves.wgsl`, `surface.wgsl`, `mirror.wgsl`.

## What is left

- **In the app:** a software session did not finish opening within 180 s, so the whole page was never seen with water. The pictures below are the real pass with real readings, with no ground under them.
- **Rivers:** riffles, falls, spray and the old `living/stream` shaders are not joined.
- **Surf and shore:** no breaker lines, swash or wet sand. Foam is an even cover without the lace pattern (`living/sea/lace.wgsl`), so surf looks like a grey sheet. Wind streaks are not drawn.
- **Far view:** air haze is not laid on water, though the ground has it. Water comes with ground pages only; a world seen as a ball has none from this pass.
- **Under water:** the bed and things seen through water from inside are not dimmed; no shafts or caustics. Where no surface face is met there is no water volume. The waterline across the eye was not looked at.
- **Sky:** the mirrored sky is one even light, not the sky's own picture or the clouds.
- **The composed light screen** (`interstellar/light`) has no water.
- **Shallows** are blended in the screen's encoded colour, which is close but not exact.
- **Waves near the eye** show a regular cross-hatch from twelve directions. Pages may show edges, as each takes its table at its own deepest corner.
- **Shores** follow the 4 by 4 cells of a ground page.
- **Lava** is not made to glow.
- **Cost** was not measured on a chip: each new page reads 26 waters and 25 lights on the worker, and each water pixel adds 48 waves.
- The FFT sea (`kinds/land/planet/sea`, `shaders/sea`) and the living trace are still unread.

## Needs

- **A decision:** `npm run rules` has five new findings, all because `engine/render/waters` is not among the folders the ordinary picture may load shaders from (`tools/checks/architecture/bare-imports.mjs`, where `matter` and `volume` are). I did not change the check. Allow the folder there, or say where the pass should live.
- The rest of `npm run rules`, and three `tsc` errors (`app/main.ts`, two tests), were already so on `pr/bones-2`.
- Tests: `tsc` and `validate:wgsl` were run, and `vitest` over `tests/unit/engine`, `session`, `makers/land/waters`, the living tests and `tools`. The long run hit its 50 minute limit with a few files unreported. Of the failures, one was from this change (`session/plug/checks.test.ts`, which lists the open levels; `waters` added there). The other failing test names also fail on `pr/bones-2`.
- A look on a real graphics chip before any of this joins `main`.
- `src/engine/render/clear` is not on this branch; bending uses `core/physics/light/fresnel.wgsl`, and loss is written as an exponential in `surface.wgsl`.
- `naga` is not installed here, so shaders were run by `wgsl_reflect`, Chrome's compiler and SwiftShader.

## Look at

- Glitter path and wave scale on an open sea, from 6 m and 120 m.
- A beach: the foam's flatness.
- Still water: the sun's reflection.
- From 3 m under, looking up.

## Gone

- `old_mirror` and `slope_shade` left `living/sea/reflection.wgsl` (moved, not copied).
- The shore cutting left `waters/mesh.ts` (moved to `shore-clip.ts`).
