// Colour and legend of the views of the numbers, over the finished frame (engine/gpu/numbers.ts).
struct View {
  size: vec4f,      // picture w, h; pixels a ray is wide; share laid over
  legend: vec4f,    // corner and size
  low: vec4f,       // scale of each channel; w 1: a mix
  span: vec4f,      // 1 / (high - low), of the logarithm unless `linear`
  linear: vec4f,    // 1: linear scale; w how the value follows from the two sums: 0 the first, 1 their ratio, 2 log10 of it, 3 the same + 12
  colours: array<vec4f, 3>,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var sums: texture_2d<f32>;
@group(0) @binding(2) var ramp: texture_2d<f32>;
@group(0) @binding(3) var legend: texture_2d<f32>;

@vertex fn vs_full(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(f32((k << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(k & 2u) * 2.0, 0.0, 1.0);
}
// Four rays round the pixel; 32-bit textures are not filtered by every machine.
fn sums_at(px: vec2f) -> vec3f {
  let n = vec2i(textureDimensions(sums));
  let u = px / view.size.z - 0.5;
  let i = vec2i(floor(u));
  let f = u - floor(u);
  var s = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1u);
    let w = select(1.0 - f, f, o == vec2i(1));
    s += textureLoad(sums, clamp(i + o, vec2i(0), n - 1), 0).xyz * (w.x * w.y);
  }
  return s;
}
fn place(v: f32, c: u32) -> f32 {
  if (view.linear[c] > 0.0) { return (v - view.low[c]) * view.span[c]; }
  return log(max(v, 1e-37) / view.low[c]) * view.span[c];
}
fn grain(p: vec2f) -> f32 {
  var h = vec2u(p) * vec2u(1597334677u, 3812015801u);
  h = vec2u(h.x ^ h.y) * vec2u(1597334677u, 2798796415u);
  h = h ^ (h >> vec2u(15u));
  return (f32((h.x * 2246822519u) >> 8u) - f32((h.y * 3266489917u) >> 8u)) / (16777216.0 * 255.0);
}
@fragment fn fs_numbers(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let s = sums_at(pos.xy);
  var rgb = vec3f(0.0);
  if (view.low.w > 0.0) {
    // Each channel its own light in its own colour; they add as lights do, and a sum over 1 keeps its hue.
    for (var c = 0u; c < 3u; c++) { if (view.colours[c].w > 0.0) { let t = saturate(place(s[c], c)); rgb += view.colours[c].rgb * t * t; } }
    rgb = rgb / max(1.0, max(rgb.x, max(rgb.y, rgb.z)));
    rgb = pow(rgb, vec3f(1.0 / 2.2));
  } else {
    let mean = view.linear.w;
    let under = select(s.x, s.y, mean > 0.0);
    if (under > 0.0) {
      var v = select(s.x, s.x / under, mean > 0.0);
      if (mean > 1.0) { v = log(max(v, 1e-37)) * 0.4342944819 + select(0.0, 12.0, mean > 2.0); }
      let t = saturate(place(v, 0u)) * 1023.0;
      let i = i32(t);
      rgb = mix(textureLoad(ramp, vec2i(i, 0), 0).rgb, textureLoad(ramp, vec2i(min(i + 1, 1023), 0), 0).rgb, t - f32(i));
      // A mean over next to nothing says nothing: it fades where the gas or stars under it do.
      if (mean > 0.0) { rgb *= smoothstep(0.0, 1.0, log(under / view.colours[0].w) * 0.35 + 1.0); }
    }
  }
  return vec4f(saturate(rgb + select(0.0, grain(pos.xy), any(rgb > vec3f(0.0)))), view.size.w);
}
@fragment fn fs_legend(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy - view.legend.xy;
  if (any(p < vec2f(0.0)) || any(p >= view.legend.zw)) { discard; }
  return textureLoad(legend, vec2i(p), 0);
}
