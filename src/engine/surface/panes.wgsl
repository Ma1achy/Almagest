// What the panes of a strip mirror (more.ts, LIGHT_PANES), beside what the water does, in one picture for mirror.wgsl. A pane is marked by the lowest bit of its share.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, white: f32, all: f32 }
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var<storage, read> strip_light: array<u32>;   // three words a pixel for light, sound and sun (light.wgsl), then two for the way it mirrors, then one for its share
@group(0) @binding(2) var water: texture_2d<u32>;                   // one texel where there is none
@group(0) @binding(3) var both: texture_storage_2d<rg32uint, write>;
@group(0) @binding(4) var tint: texture_storage_2d<r32uint, write>;   // the share a thing mirrors, in each band; 0 for water
const PANE_BIT = 0x1000000u;
@compute @workgroup_size(8, 8) fn panes_noted(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, id.y + u32(eye.top));
  if (id.y >= u32(eye.height) || any(vec2f(q) >= eye.size)) { return; }
  let word = id.y * u32(eye.size.x) + id.x;
  let o = 3u * u32(eye.all) + 2u * word;
  let pane = vec2u(strip_light[o], strip_light[o + 1u]);
  textureStore(tint, q, vec4u(select(0u, strip_light[5u * u32(eye.all) + word], pane.x != 0u), 0u, 0u, 0u));
  if (pane.x != 0u) { textureStore(both, q, vec4u(pane.x | PANE_BIT, pane.y, 0u, 0u)); return; }
  var still = vec2u(0u);
  if (all(q < textureDimensions(water))) { still = textureLoad(water, q, 0).xy; }
  textureStore(both, q, vec4u(still.x & ~PANE_BIT, still.y, 0u, 0u));
}
