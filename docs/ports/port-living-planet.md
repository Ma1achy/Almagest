
## Before the join (24 December 2026)

1. Every light on ground, water, plants or cloud goes through one call for shadows of things: `fn view_share(p: vec3f, n: vec3f, src: u32) -> f32` (p: metres from the eye on the view axes; n: unit normal on the view axes; src: row in `sources`), a share from 0 to 1 of the source's light that reaches the point past stones, trees, houses. It comes with the spine (`src/engine/light/view.wgsl`). Until then make it a function of your own that returns 1, multiply only the direct light by it, and keep room in the bind group for one depth texture array (three layers) and one uniform buffer.
2. Add direct and sky light together after that call, not before: once they are summed nobody can darken the ground rightly.
3. The rest is what every port is read for: one light, one clock (`universe/clock.ts`), no second store of ground pages, no pass that may run long in one submission, shaders made through `gpu/pipelines.ts`, and with it off no pixel changes.
