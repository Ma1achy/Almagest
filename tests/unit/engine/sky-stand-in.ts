/** A sky by direction for tests and for tools/hole/draw.py, with the names and the five bindings of far-sky-light.wgsl: a band of light and dust, clouds in it, and a net of 10 degrees when `fs_view.net` is 1. */
export const skyStandIn = `struct FsView { net: f32, bright: f32, tilt: f32, pad0: f32 }
@group(0) @binding(14) var<uniform> fs_view: FsView;
@group(0) @binding(15) var fs_light: texture_2d_array<f32>;
@group(0) @binding(16) var fs_dist: texture_2d_array<f32>;
@group(0) @binding(17) var<storage, read> fs_map: array<vec2u>;
@group(0) @binding(18) var<storage, read> fs_eye: array<vec4f>;
struct FarLight { light: vec3f, through: vec3f, whole: bool }
fn sky_bump(p: vec3f) -> f32 { return sin(p.x + 1.7 * sin(p.y)) * sin(p.y + 1.3 * sin(p.z)) * sin(p.z + 1.9 * sin(p.x)); }
fn far_light(d: vec3f) -> FarLight {
  let n = normalize(d); let z = n.z + fs_view.tilt * n.x; let clouds = 0.5 * sky_bump(7.0 * n) + 0.3 * sky_bump(19.0 * n) + 0.2 * sky_bump(47.0 * n);
  let band = exp(-abs(z) * 7.0) * (0.35 + exp(2.0 * n.x - 2.0)); let dust = exp(-3.0 * exp(-pow(z / 0.05, 2.0)) * max(0.6 + 1.6 * clouds, 0.0)); var light = fs_view.bright * (band * dust * (1.0 + 0.6 * clouds) * vec3f(1.0, 0.86, 0.72) + 0.02 * vec3f(0.7, 0.8, 1.0));
  if (fs_view.net > 0.5) { let a = vec2f(atan2(n.y, n.x), asin(clamp(n.z, -1.0, 1.0))) * 18.0 / 3.14159265; let g = abs(fract(a + 0.5) - 0.5); light = fs_view.bright * (0.05 + select(0.0, 1.0, min(g.x * sqrt(1.0 - n.z * n.z), g.y) < 0.03)) * vec3f(1.0); }
  return FarLight(light, vec3f(1.0), true);
}
fn far_veil(d: vec3f, far: f32) -> vec3f { return vec3f(1.0); }`;
