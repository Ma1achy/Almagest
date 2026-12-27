// Those that swim in a drop, over its page (kinds/small/cell/swarm.ts): each a piece of light from the pool, laid down where it is now on the sheet and seen as the camera sees the sheet.
struct Eye {
  right: vec4f, down: vec4f, back: vec4f,   // the camera's axes on the sheet's; w: half the picture's width and height at distance one
  at: vec4f,                                // the eye from the middle of the view, in widths of the view
}
struct One { at: vec4f, from_: vec4f, more: vec4f }   // middle and long axis times a texel, in widths of the view; corner and size in the pool; strength
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var<storage, read> all: array<One>;
@group(0) @binding(2) var pool: texture_2d<f32>;
@group(0) @binding(3) var smooth_: sampler;
struct Seen { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) strength: f32 }
@vertex fn swarm_corner(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Seen {
  let g = all[n]; let c = vec2f(f32(i & 1u), f32(i >> 1u)); let q = (c - .5) * g.from_.zw;
  let p = vec3f(g.at.xy + g.at.zw * q.x + vec2f(-g.at.w, g.at.z) * -q.y, 0.) - eye.at.xyz;
  var o: Seen; o.uv = (g.from_.xy + c * g.from_.zw) / vec2f(textureDimensions(pool)); o.strength = g.more.x;
  o.pos = vec4f(dot(eye.right.xyz, p) / eye.right.w, -dot(eye.down.xyz, p) / eye.down.w, 0., -dot(eye.back.xyz, p)); return o;
}
@fragment fn swarm_light(i: Seen) -> @location(0) vec4f { return textureSampleLevel(pool, smooth_, i.uv, 0.) * i.strength; }

@group(1) @binding(0) var sum: texture_2d<f32>;
@group(1) @binding(1) var sheet: texture_storage_2d<rgba8unorm, write>;
// Kept as the square root of how far it fills the dark up, for the faintest to be told apart.
@compute @workgroup_size(8, 8) fn swarm_show(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(sum))) { return; }
  textureStore(sheet, id.xy, vec4f(sqrt(1. - exp(-max(textureLoad(sum, id.xy, 0).rgb, vec3f(0.)))), 1.));
}
