// The full-resolution column and light (dust-volume-fine.wgsl), for the
// passes that otherwise upsample the march's half-resolution planes.
@group(1) @binding(0) var t_fine: texture_2d<f32>;       // tau, sqrt(light * gain)
@group(1) @binding(1) var t_fine_light: texture_2d<f32>; // compact complexes * gain / 64
@group(1) @binding(2) var<uniform> u_fine: vec4f;        // x = 1: use them, y = 1 / gain
fn dv_fine(px: vec2u) -> vec4f {
  let t = textureLoad(t_fine, px, 0);
  return vec4f(t.x, (t.yzw * t.yzw + 64.0 * textureLoad(t_fine_light, px, 0).xyz) * u_fine.y);
}
