// Past the first stars there is no light but the sky's own (cloud/early-universe flight.py, dark_frame). Hydrogen flows past as a labelled view, 26 layers of the field deep, and fades as the glow becomes visible.
struct Dark {
  size: vec2f, tan: f32, gone: f32,   // picture; half its width at distance one; Mpc since the last galaxies
  fog: vec4f,                         // colour of the hydrogen; what makes the sum's spread one
  glow: vec4f,                        // colour of the sky; how much of the ripples it shows
}
@group(0) @binding(0) var<uniform> k: Dark;
@group(0) @binding(1) var field: texture_3d<f32>;
@group(0) @binding(2) var smooth_: sampler;
@vertex fn vs_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2. - 1., 1. - f32(i & 2u) * 2., 0., 1.); }
fn chance(a: u32, b: u32, c: u32) -> f32 { var h = (a * 374761393u) ^ (b * 668265263u) ^ (c * 1274126177u); h = (h ^ (h >> 13u)) * 1274126177u; h = (h ^ (h >> 16u)) * 2246822519u; return (f32((h ^ (h >> 13u)) >> 8u) + .5) / 16777216.; }
// The noise of a long exposure and what is left of its dark: fog is the noise of each band, glow the dark (scenes.py, _deep).
@fragment fn fs_grain(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2u(pos.xy); var n = vec3f(0.); for (var b = 0u; b < 3u; b++) { n[b] = sqrt(-2. * log(chance(p.x, p.y, 2u * b + 1u))) * cos(6.2831853 * chance(p.x, p.y, 2u * b + 2u)); }
  return vec4f(k.fog.rgb * n + k.glow.rgb, 0.);
}
@fragment fn fs_dark(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (2. * pos.xy / k.size - 1.) * vec2f(1., -k.size.y / k.size.x) * k.tan; var sum = 0.;
  for (var s = 0; s < 26; s++) {
    let d = 6. + 74. * pow((f32(s + 1) - fract(k.gone / 6.)) / 26., 1.3);
    // the lattice starts 40 Mpc before the line and 56 beside its middle; across it runs fastest upwards
    let q = vec3f(56. + p.y * d, 56. + p.x * d, k.gone + d) + .5;
    sum += exp(-d * d / 3600.) * min(1., (d - 6.) / 6.) * textureSampleLevel(field, smooth_, q / vec3f(112., 112., 336.), 0.).r;
  }
  sum *= k.fog.w;
  return vec4f(k.fog.rgb * exp(.55 * sum) + k.glow.rgb * (1. + k.glow.w * sum), 0.);
}
