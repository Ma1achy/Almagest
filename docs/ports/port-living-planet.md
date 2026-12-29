Reference: globe-full, low-orbit, jupiter-full, neptune-full, hot-full, titan, saturn-bands, sunset; falls short in its first pictures, not joined yet; missing: storm spirals, eddies and a spot on the giant, a haze line on the hazy moon, warm light at dusk, and clips of clouds, waves and a landing.


## Before the join (24 December 2026)

1. Every light on ground, water, plants or cloud goes through one call for shadows of things: `fn view_share(p: vec3f, n: vec3f, src: u32) -> f32` (p: metres from the eye on the view axes; n: unit normal on the view axes; src: row in `sources`), a share from 0 to 1 of the source's light that reaches the point past stones, trees, houses. It comes with the spine (`src/engine/light/view.wgsl`). Until then make it a function of your own that returns 1, multiply only the direct light by it, and keep room in the bind group for one depth texture array (three layers) and one uniform buffer.
2. Add direct and sky light together after that call, not before: once they are summed nobody can darken the ground rightly.
3. The rest is what every port is read for: one light, one clock (`universe/clock.ts`), no second store of ground pages, no pass that may run long in one submission, shaders made through `gpu/pipelines.ts`, and with it off no pixel changes.

Read at 15bb01cad (first living trace, cloud passes; not yet seen drawn). Before it joins:

4. One law for rings. `port-systems` is in: `Sphere.ring`, `body/ring.ts`, `ring.wgsl`, whose `light_at` already shades a ball by its rings and draws them. Take out `ringed`, `ring`, `ringer`, `ring_pass`, `ring_depth_at`.
5. Both `livingTrace` and `withRings` put text into `body/trace.wgsl`. They must work together: one test compiles the trace with rings and a living ball in it, in one order that is written down. Better: give the trace fixed places for optional parts, for both.
6. `view_share` goes into `falls()`, on `o.beams[k]` and nowhere else; the sky's light stays.
7. A living planet is a body of a star system. `body/system.ts` makes the spheres from the record (`make: 'sea'`, air, warmth); fill `planet` there from the same record, so that every system has living worlds, and not only the scenes of `living/scenes.ts`.
8. `get pipe()` still makes the pipeline on the spot when nothing is compiled, which freezes the page for seconds. Draw the ball as before until `compiled`.
9. The clouds gather over frames. At rest they must end at one picture that hangs on place and time only, not on the way there or on the number of frames.
10. The tables of water, gas and drops move into the shared substances (`src/engine/matter`) later; add no colour by hand until then.

## Where it meets the sliced air and heat

The planet's air and heat are now computed in slices on `foundation-unify`. The living planet has to use the same steps:

- `longest` belongs in `airSteps` and in `airKey` (`body/air.ts`); `airNow` stays what `airOver` returns.
- `planet` belongs in `heatKey`, and the living heat in `heatOf` (`body/land/store.ts`), so a kept answer is never one of another planet.
- `prepare(scene)` in `body/pass.ts` must also call the living pass's `compile(scene)`, so nothing is compiled in the first picture.
- One mean colour for a whole planet: `LivingPass.mean` and the plain sphere must read the same value, or the planet changes colour where one takes over from the other.

## Shadows of things: the final form

`fn view_share(p: vec3f, n: vec3f, src: u32) -> f32` as in point 1; `p` is in metres. The text comes from `sunViewCode()` in `src/engine/surface/pipes.ts`. The shader that takes it in declares, at bindings of its own:

- `var<uniform> sun_view: SunView;`
- `var sun_depth: texture_depth_2d_array;`
- `var sun_near: sampler_comparison;`

The resources are `SunView.uniform`, `.depth` and `.sampler` (`src/engine/light/sun.ts`). `depth` is another texture after the first shadow: bind again when it changes. Multiply direct light only, never the sky's. Once the ground asks for its share itself, the join stops darkening bare ground (`bare` in `src/engine/surface/host.ts`); both at once would count the shadow twice.

## The store of ground pages

The width of ground texels is being mended on `exp/seamless`, in `ask()` and `follow()` of `src/photometric/body/land/store.ts`. The one line this port changes there, the call of `choose()` with `drowned`, stays free for it. Please leave the rest of those two functions alone.

## Its places in the body trace

`src/photometric/body/parts.ts` lists the fixed places of the trace and the one order of parts. This replaces point 5 above:

- The living ball becomes a part with the id `living`: its line stands at `surface` and ends with `continue`; its functions go into `module`. No text of the trace is replaced any more.
- It keeps bind groups 2 and 3. `BodyPass` has no hook for them yet, nor for its 32 strips: add both in one small block, and say so here.
- `view_share` multiplies the direct light at `beam`, and in its own `falls()` on `o.beams[k]`.
- Rings are a part too (`ringPart`); take out the copy (point 4). With rings and a living ball in one scene the shader is `living+rings`; `tests/unit/body-parts.test.ts` compiles every mix.

## The ground carries the stones it does not show

Nothing may pop. Loose stones are bodies near the eye (`src/kinds/loose-stones`); farther off, or while a patch is not there yet, the ground's own surface must carry them:

- `broken`, 0 to 1, comes from the field `land.matter`, the number the placing reads (`src/engine/fields/near.ts`).
- The share of ground under stones between d/2 and d wide is `share(d, k)` in `src/kinds/loose-stones/index.ts`, with k = 0.02 + 0.18 `broken`, times the setting `amount`, for d = 4, 2, 1, 0.5, 0.25 and 0.125 m.
- For each width whose stones are not drawn as bodies, mix the rock into the ground by that share, colour and roughness: `matter_over(ground, rock, share)`. The bodies sink away between 0.48 and 1 of 450 d; the ground's share comes up over the same stretch.
- Which cells are filled says `carried_there(layer: u32, face: u32, uv: vec2f) -> bool` in `src/engine/light/view.wgsl`: layer 0 is stones of 4 m, each further one half as wide, 5 the last; `face` and `uv` (-1 to 1) of the cube as in `land/cube.ts`. True: the bodies stand there, and the ground carries nothing of that width within their reach. It turns true when a cell is filled; its stones then grow in over 0.8 s, and the ground's share must go down over the same time. False also on another face of the cube than the eye's, and where stones are switched off.
- It lies in the sun view's own uniform, so there is no new binding. That buffer is 976 bytes, and `SunView` has a last member `carried`: a shader that writes the struct by hand needs it too.

The air: `airFor(sphere, bands, ground)` in `body/pass.ts` (from the spine) is the one way to the tables. `airNow` goes in there after `??`.
