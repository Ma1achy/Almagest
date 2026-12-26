// Warmth over the finished picture (engine/camera/senses/heat.ts): the light of the spheres and things at 10 um, read back to a temperature and coloured by a key. Follows on packed-light.
struct Heat { size: vec2f, focal: f32, per: f32, low: f32, high: f32, c: f32, at_300: f32, ramp: array<vec4f, 7>, none: vec4f }   // per: 1 over the light of a surface at 300 K; none.w: the least that counts
@group(0) @binding(0) var<uniform> heat: Heat;
@group(0) @binding(1) var light: texture_2d<u32>;   // light through a pixel, as the bodies' passes leave it

@vertex fn heat_full(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(f32((k << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(k & 2u) * 2.0, 0.0, 1.0);
}
fn warmth(e: f32) -> f32 { return heat.c / log(1.0 + heat.at_300 / e) - 273.15; }
fn heat_key(t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0) * 6.0;
  let i = min(u32(x), 5u);
  return mix(heat.ramp[i].xyz, heat.ramp[i + 1u].xyz, x - f32(i));
}
fn heat_at(px: vec2f, word: u32) -> vec3f {
  let ray = vec3f((px - 0.5 * heat.size) / heat.focal, 1.0);
  let len = length(ray);
  // The angle a pixel takes is less towards the corners.
  let e = unpack_light(word).y * heat.focal * heat.focal * len * len * len * heat.per;
  if (e < heat.none.w) { return heat.none.xyz; }
  return heat_key((warmth(e) - heat.low) / (heat.high - heat.low));
}
@fragment fn heat_tone(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let n = vec2f(textureDimensions(light));
  let word = textureLoad(light, vec2i(clamp(pos.xy / heat.size * n, vec2f(0.0), n - 1.0)), 0).x;
  return vec4f(heat_at(pos.xy, word), 1.0);
}
