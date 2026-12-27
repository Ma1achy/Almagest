// The key of what was heard or measured, and its legend, over the finished picture (engine/camera/senses/pass.gpu.ts). Colour here is a label, not light.
struct Tone { size: vec2f, each_px: f32, laser: f32, legend: vec4f, low: vec4f, middle: vec4f, high: vec4f, weigh: vec3f, span: f32, ramp: array<vec4f, 6> }
@group(0) @binding(0) var<uniform> tone: Tone;
@group(0) @binding(1) var fine: texture_2d<f32>;
@group(0) @binding(2) var wide: texture_2d<f32>;
@group(0) @binding(3) var legend: texture_2d<f32>;

@vertex fn sense_full(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(f32((k << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(k & 2u) * 2.0, 0.0, 1.0);
}
fn smooth_read(t: texture_2d<f32>, u: vec2f) -> vec3f {
  let last = vec2i(textureDimensions(t)) - 1;
  let q = u - 0.5;
  let i = vec2i(floor(q));
  let f = q - floor(q);
  var s = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1u);
    let w = select(1.0 - f, f, o == vec2i(1));
    s += textureLoad(t, clamp(i + o, vec2i(0), last), 0).xyz * (w.x * w.y);
  }
  return s;
}
fn srgb_of(x: vec3f) -> vec3f { let v = saturate(x); return select(1.055 * pow(v, vec3f(1.0 / 2.4)) - 0.055, 12.92 * v, v < vec3f(0.0031308)); }
fn grain(p: vec2f) -> f32 {
  var h = vec2u(p) * vec2u(1597334677u, 3812015801u);
  h = vec2u(h.x ^ h.y) * vec2u(1597334677u, 2798796415u);
  h = h ^ (h >> vec2u(15u));
  return (f32((h.x * 2246822519u) >> 8u) - f32((h.y * 3266489917u) >> 8u)) / (16777216.0 * 255.0);
}
fn keyed(heard: vec3f) -> vec3f {
  let e = heard * tone.weigh;
  let l = e.x + e.y + e.z;
  let y = pow(clamp((4.342944819 * log(max(l, 1e-12)) + tone.span) / tone.span, 0.0, 1.15), 2.2);
  var hue = (tone.low.xyz * e.x + tone.middle.xyz * e.y + tone.high.xyz * e.z) / max(l, 1e-20);
  hue /= max(max(hue.x, max(hue.y, hue.z)), 1e-20);
  let wash = 0.55 * saturate(y - 0.55);
  return srgb_of(y * (hue * (1.0 - wash) + wash));
}
@fragment fn sense_tone(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let u = pos.xy / tone.each_px;
  var rgb = vec3f(0.0);
  if (tone.laser > 0.5) {
    let q = textureLoad(fine, min(vec2i(u), vec2i(textureDimensions(fine)) - 1), 0);
    let x = q.x * 5.0;
    let i = u32(min(floor(x), 4.0));
    rgb = mix(tone.ramp[i].xyz, tone.ramp[i + 1u].xyz, x - f32(i)) * (0.3 + 0.7 * sqrt(q.y)) * q.z;
  } else {
    let near = smooth_read(fine, u);
    rgb = keyed(vec3f(smooth_read(wide, u / 4.0).x, near.yz) / 64.0);
  }
  return vec4f(saturate(rgb + select(0.0, grain(pos.xy), any(rgb > vec3f(0.0)))), 1.0);
}
@fragment fn sense_legend(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy - tone.legend.xy;
  if (any(p < vec2f(0.0)) || any(p >= tone.legend.zw)) { discard; }
  return textureLoad(legend, vec2i(p), 0);
}
