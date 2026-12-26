// A black hole and its disc in the body trace, read from the layer that kinds/black-hole/shaders/bent-host.wgsl made (src/kinds/black-hole/layer.ts).
struct Hole { unit: vec3f, ball: f32, corner: vec2f, texel: f32, km: f32, used: vec2f, ready: f32, pad0: f32 }   // corner: of the layer in the picture, pixels; texel: pixels; km: of GM/c^2
@group(0) @binding(20) var<uniform> hole: Hole;
// light over its unit and share let through as half floats, then its distance
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
struct HoleLook { light: vec3f, through: f32, dist: f32 }
fn hole_look(pixel: vec2u) -> HoleLook {
  let x = (vec2f(pixel) + 0.5 - hole.corner) / hole.texel - 0.5;
  if (any(x < vec2f(-0.5)) || any(x > hole.used - 0.5)) { return HoleLook(vec3f(0.0), 1.0, 0.0); }
  let o = vec2i(floor(x));
  let f = x - floor(x);
  let most = vec2i(hole.used) - 1;
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let i = vec2i(k & 1, k >> 1u);
    let w = select(1.0 - f, f, i == vec2i(1));
    let v = textureLoad(hole_seen, clamp(o + i, vec2i(0), most), 0);
    sum += w.x * w.y * vec4f(unpack2x16float(v.x), unpack2x16float(v.y));
  }
  return HoleLook(sum.rgb * hole.unit, sum.a, bitcast<f32>(textureLoad(hole_seen, clamp(vec2i(round(x)), vec2i(0), most), 0).z) * hole.km);
}
